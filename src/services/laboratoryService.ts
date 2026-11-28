/**
 * Yuma — Laboratory Service (Sprint 3 & Sprint 4 — S4-Y01 / S4-Y02)
 *
 * Mengelola koleksi Cloud Firestore `laboratories` sebagai sumber acuan:
 * - Lokasi fisik, koordinat GPS, dan radius presensi (kompatibel penuh dengan Sprint 3)
 * - Identitas cakupan mata kuliah (`courseId`), kode lab stabil (`laboratoryCode`),
 *   serta kebijakan presensi (`gracePeriodMinutes` & `fineAmount`) khusus role `aslab`
 * - Penghapusan aman (arsip `active: false` bila direferensikan jadwal; hard delete hanya bila belum pernah dipakai)
 * - Commit batch idempotent untuk Bulk Insert Master Laboratorium (`S4-Y02`)
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import {
  getFirestoreDb,
  getSafeAuthUid,
  getSafeFirestoreDb,
} from '@/services/firebaseClient';
import { parseFirestoreTimestampToString } from '@/services/attendanceService';
import type { PracticumSchedule } from '@/services/practicumScheduleService';
import type {
  Laboratory,
  LaboratoryInput,
  LaboratoryRemovalResult,
  LaboratoryScopeFilterOptions,
  LaboratorySprint4CreateInput,
  LaboratorySprint4UpdateInput,
} from '@/types/laboratory';
import type {
  BulkCommitItemOutcome,
  BulkImportDraftRow,
  LaboratoryBulkRow,
  ValidatedLaboratoryBulkPayload,
} from '@/types/bulkImport';
import type { UserRole } from '@/data/users';
import {
  buildDeterministicLaboratoryId,
  isSameLaboratoryBulkPayload,
  normalizeLaboratoryCode,
} from '@/services/bulkImportCore';
import {
  decideLaboratoryRemovalStrategy,
  filterLaboratoriesByScope,
  validateSprint4LaboratoryCreateInput,
  validateSprint4LaboratoryUpdateInput,
} from '@/services/laboratoryPolicyCore';

export * from '@/services/laboratoryPolicyCore';

const LABORATORIES_COLLECTION = 'laboratories';
const SCHEDULES_COLLECTION = 'schedules';
const USERS_COLLECTION = 'users';

export const MIN_LABORATORY_RADIUS_METERS = 5;
export const MAX_LABORATORY_RADIUS_METERS = 5000;
export const DEFAULT_LABORATORY_RADIUS_METERS = 50;

export interface LaboratoryCallerContext {
  uid?: string;
  role?: UserRole | 'aslab';
  courseIds?: readonly string[];
}

/**
 * Menormalkan nama laboratorium / ruangan untuk pencocokan fallback yang tahan perbedaan kapitalisasi/spasi.
 */
export function normalizeLaboratoryName(name: string): string {
  return String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Parsing input koordinat (mendukung pemisah desimal titik atau koma tunggal).
 */
export function parseCoordinateInput(raw: string | number): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }

  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  const normalized = trimmed.replace(',', '.');
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parsing input radius dalam meter.
 */
export function parseRadiusInput(raw: string | number): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }

  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Memvalidasi input data laboratorium dasar Sprint 3 sebelum disimpan ke Firestore.
 */
export function validateLaboratoryInput(input: LaboratoryInput): string | null {
  const name = String(input.name ?? '').trim();
  const building = String(input.building ?? '').trim();
  const floorRaw = input.floor;

  if (!name) return 'Nama laboratorium wajib diisi.';
  if (name.length < 2) return 'Nama laboratorium minimal 2 karakter.';
  if (name.length > 100) return 'Nama laboratorium maksimal 100 karakter.';

  if (!building) return 'Nama gedung wajib diisi.';
  if (building.length > 100) return 'Nama gedung maksimal 100 karakter.';

  if (typeof floorRaw === 'number') {
    if (!Number.isFinite(floorRaw)) return 'Lantai tidak valid.';
  } else {
    const floorText = String(floorRaw ?? '').trim();
    if (!floorText) return 'Lantai wajib diisi.';
    if (floorText.length > 50) return 'Lantai maksimal 50 karakter.';
  }

  if (
    typeof input.latitude !== 'number' ||
    !Number.isFinite(input.latitude) ||
    input.latitude < -90 ||
    input.latitude > 90
  ) {
    return 'Latitude harus berupa angka valid antara -90 sampai 90.';
  }

  if (
    typeof input.longitude !== 'number' ||
    !Number.isFinite(input.longitude) ||
    input.longitude < -180 ||
    input.longitude > 180
  ) {
    return 'Longitude harus berupa angka valid antara -180 sampai 180.';
  }

  if (
    typeof input.radius !== 'number' ||
    !Number.isFinite(input.radius) ||
    input.radius < MIN_LABORATORY_RADIUS_METERS ||
    input.radius > MAX_LABORATORY_RADIUS_METERS
  ) {
    return `Radius presensi harus antara ${MIN_LABORATORY_RADIUS_METERS} hingga ${MAX_LABORATORY_RADIUS_METERS} meter.`;
  }

  return null;
}

/**
 * Pemetaan dokumen mentah Firestore menjadi model `Laboratory` (kompatibel Sprint 3 & Sprint 4).
 */
export function mapLaboratory(
  docId: string,
  raw: Record<string, unknown>,
): Laboratory {
  const createdParsed = parseFirestoreTimestampToString(raw.createdAt);
  const updatedParsed = parseFirestoreTimestampToString(raw.updatedAt);

  const courseId =
    typeof raw.courseId === 'string' && raw.courseId.trim()
      ? raw.courseId.trim()
      : undefined;
  const laboratoryCode =
    typeof raw.laboratoryCode === 'string' && raw.laboratoryCode.trim()
      ? normalizeLaboratoryCode(raw.laboratoryCode)
      : undefined;
  const gracePeriodMinutes =
    typeof raw.gracePeriodMinutes === 'number' &&
    Number.isFinite(raw.gracePeriodMinutes)
      ? raw.gracePeriodMinutes
      : undefined;
  const fineAmount =
    typeof raw.fineAmount === 'number' && Number.isFinite(raw.fineAmount)
      ? raw.fineAmount
      : undefined;
  const updatedBy =
    typeof raw.updatedBy === 'string' && raw.updatedBy.trim()
      ? raw.updatedBy.trim()
      : undefined;

  return {
    id: docId,
    name: String(raw.name ?? ''),
    building: String(raw.building ?? ''),
    floor:
      typeof raw.floor === 'number'
        ? String(raw.floor)
        : String(raw.floor ?? ''),
    latitude: Number(raw.latitude ?? 0),
    longitude: Number(raw.longitude ?? 0),
    radius: Number(raw.radius ?? DEFAULT_LABORATORY_RADIUS_METERS),
    createdAt: `${createdParsed.dateStr} • ${createdParsed.timeStr}`,
    updatedAt: `${updatedParsed.dateStr} • ${updatedParsed.timeStr}`,
    rawCreatedAt: (raw.createdAt as Laboratory['rawCreatedAt']) ?? null,
    rawUpdatedAt: (raw.updatedAt as Laboratory['rawUpdatedAt']) ?? null,
    courseId,
    laboratoryCode,
    gracePeriodMinutes,
    fineAmount,
    active: raw.active !== false,
    updatedBy,
  };
}

function normalizeFloorForStorage(floor: string | number): string | number {
  if (typeof floor === 'number') {
    return floor;
  }
  return String(floor).trim();
}

/** Guard legacy Sprint 3 untuk layar existing sebelum `AslabStack` diaktifkan. */
async function ensureAssistantAccess(
  callerContext?: LaboratoryCallerContext,
): Promise<string> {
  const uid = getSafeAuthUid() || callerContext?.uid?.trim() || '';
  if (!uid) {
    throw new Error(
      'Autentikasi diperlukan. Silakan login terlebih dahulu.',
    );
  }

  if (
    callerContext?.role &&
    callerContext.role !== 'assistant' &&
    callerContext.role !== 'aslab'
  ) {
    throw new Error(
      'Akses ditolak: Pengelolaan data laboratorium tidak diizinkan untuk peran ini.',
    );
  }

  const db = getFirestoreDb();
  const userSnap = await getDoc(doc(db, USERS_COLLECTION, uid));
  if (userSnap.exists()) {
    const userData = userSnap.data() as Record<string, unknown>;
    if (userData?.role !== 'assistant' && userData?.role !== 'aslab') {
      throw new Error(
        'Akses ditolak: Pengelolaan data laboratorium hanya diizinkan untuk pengelola laboratorium.',
      );
    }
  } else if (
    callerContext?.role !== 'assistant' &&
    callerContext?.role !== 'aslab'
  ) {
    throw new Error(
      'Akses ditolak: Profil pengelola tidak ditemukan di Firestore.',
    );
  }

  return uid;
}

/**
 * Guard ketat Sprint 4 (`S4-Y01`):
 * Memastikan pemanggil terautentikasi sebagai `aslab` dan memiliki kewenangan atas `courseId` target
 * berdasarkan field tepercaya `users/{uid}.courseIds` di Firestore.
 */
export async function ensureAslabCourseAccess(
  courseId: string,
  callerContext?: LaboratoryCallerContext,
): Promise<string> {
  const cleanCourseId = String(courseId ?? '').trim();
  if (!cleanCourseId) {
    throw new Error('Mata kuliah (courseId) wajib ditentukan.');
  }

  const uid = getSafeAuthUid() || callerContext?.uid?.trim() || '';
  if (!uid) {
    throw new Error(
      'Autentikasi diperlukan. Silakan login sebagai Aslab terlebih dahulu.',
    );
  }

  if (callerContext?.role && String(callerContext.role) !== 'aslab') {
    throw new Error(
      'Akses ditolak: Operasi master laboratorium dan kebijakan presensi hanya diizinkan untuk role Aslab.',
    );
  }

  const db = getFirestoreDb();
  const userSnap = await getDoc(doc(db, USERS_COLLECTION, uid));
  if (!userSnap.exists()) {
    throw new Error(
      'Akses ditolak: Profil pengguna Aslab tidak ditemukan di Firestore.',
    );
  }

  const userData = userSnap.data() as Record<string, unknown>;
  if (String(userData?.role ?? '') !== 'aslab') {
    throw new Error(
      'Akses ditolak: Akun Anda tidak memiliki role Aslab.',
    );
  }

  const assignedCourses = Array.isArray(userData?.courseIds)
    ? userData.courseIds.map((item) => String(item ?? '').trim())
    : [];

  if (!assignedCourses.includes(cleanCourseId)) {
    throw new Error(
      `Akses ditolak: Anda tidak memiliki kewenangan mengelola laboratorium pada mata kuliah "${cleanCourseId}".`,
    );
  }

  return uid;
}

/**
 * Memeriksa apakah suatu jadwal praktikum merujuk ke laboratorium tertentu.
 */
export function scheduleMatchesLaboratory(
  schedule: Pick<PracticumSchedule, 'room' | 'laboratoryId'>,
  laboratory: Pick<Laboratory, 'id' | 'name'>,
): boolean {
  if (schedule.laboratoryId && schedule.laboratoryId === laboratory.id) {
    return true;
  }
  const normalizedRoom = normalizeLaboratoryName(schedule.room);
  const normalizedLab = normalizeLaboratoryName(laboratory.name);
  return Boolean(normalizedRoom) && normalizedRoom === normalizedLab;
}

/**
 * Mencari daftar jadwal yang merujuk ke laboratorium tertentu (untuk validasi & peringatan modal hapus/arsip).
 */
export function findSchedulesReferencingLaboratory(
  laboratory: Pick<Laboratory, 'id' | 'name'>,
  schedules: Pick<
    PracticumSchedule,
    'id' | 'courseName' | 'className' | 'room' | 'laboratoryId' | 'status'
  >[],
): {
  openSchedules: Pick<
    PracticumSchedule,
    'id' | 'courseName' | 'className' | 'room' | 'laboratoryId' | 'status'
  >[];
  otherSchedules: Pick<
    PracticumSchedule,
    'id' | 'courseName' | 'className' | 'room' | 'laboratoryId' | 'status'
  >[];
} {
  const matched = schedules.filter((schedule) =>
    scheduleMatchesLaboratory(schedule, laboratory),
  );
  return {
    openSchedules: matched.filter((schedule) => schedule.status === 'DIBUKA'),
    otherSchedules: matched.filter((schedule) => schedule.status !== 'DIBUKA'),
  };
}

/**
 * Menentukan laboratorium yang sesuai untuk sebuah jadwal:
 * 1. Prioritaskan kecocokan eksplisit `schedule.laboratoryId === lab.id` (tetap mengenali lab arsip untuk histori sesi lama!)
 * 2. Fallback ke pencocokan nama ruangan `schedule.room` (memprioritaskan lab aktif)
 */
export function resolveLaboratoryForSchedule(
  schedule: Pick<PracticumSchedule, 'room' | 'laboratoryId'>,
  laboratories: Laboratory[],
): Laboratory | undefined {
  if (schedule.laboratoryId) {
    const byId = laboratories.find((lab) => lab.id === schedule.laboratoryId);
    if (byId) return byId;
  }

  const normalizedRoom = normalizeLaboratoryName(schedule.room);
  if (!normalizedRoom) return undefined;

  const activeMatch = laboratories.find(
    (lab) =>
      lab.active !== false &&
      normalizeLaboratoryName(lab.name) === normalizedRoom,
  );
  if (activeMatch) return activeMatch;

  return laboratories.find(
    (lab) => normalizeLaboratoryName(lab.name) === normalizedRoom,
  );
}

/**
 * Berlangganan daftar laboratorium dari Cloud Firestore secara real-time.
 */
export function subscribeToLaboratories(
  onData: (laboratories: Laboratory[]) => void,
  onError: (message: string) => void,
): () => void {
  const db = getSafeFirestoreDb();
  if (!db) {
    onData([]);
    onError('Cloud Firestore belum siap. Gunakan Development Build Android/iOS.');
    return () => undefined;
  }

  const labsRef = collection(db, LABORATORIES_COLLECTION);

  return onSnapshot(
    labsRef,
    (snapshot) => {
      const list = snapshot.docs
        .map((docSnap) =>
          mapLaboratory(docSnap.id, docSnap.data() as Record<string, unknown>),
        )
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));
      onData(list);
    },
    (error) => {
      onError(error.message || 'Gagal memuat data laboratorium dari Firestore.');
    },
  );
}

/**
 * Berlangganan daftar laboratorium yang sudah disaring berdasarkan scope Aslab (`courseId` / `courseIds`)
 * dan status aktif/arsip (`S4-Y01`).
 */
export function subscribeToScopedLaboratories(
  scopeOptions: LaboratoryScopeFilterOptions,
  onData: (laboratories: Laboratory[]) => void,
  onError: (message: string) => void,
): () => void {
  return subscribeToLaboratories(
    (allLabs) => {
      onData(filterLaboratoriesByScope(allLabs, scopeOptions));
    },
    onError,
  );
}

/**
 * Mengambil seluruh daftar laboratorium satu kali (untuk validasi presensi atau lookup cepat).
 */
export async function getLaboratories(
  scopeOptions?: LaboratoryScopeFilterOptions,
): Promise<Laboratory[]> {
  const db = getFirestoreDb();
  const snapshot = await getDocs(collection(db, LABORATORIES_COLLECTION));
  const allLabs = snapshot.docs
    .map((docSnap) =>
      mapLaboratory(docSnap.id, docSnap.data() as Record<string, unknown>),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));

  return scopeOptions ? filterLaboratoriesByScope(allLabs, scopeOptions) : allLabs;
}

/**
 * Mengambil satu dokumen laboratorium berdasarkan ID.
 */
export async function getLaboratoryById(
  laboratoryId: string,
): Promise<Laboratory | null> {
  if (!laboratoryId?.trim()) return null;
  const db = getFirestoreDb();
  const snapshot = await getDoc(
    doc(db, LABORATORIES_COLLECTION, laboratoryId.trim()),
  );
  if (!snapshot.exists()) return null;
  return mapLaboratory(
    snapshot.id,
    snapshot.data() as Record<string, unknown>,
  );
}

// ============================================================================
// Operasi CRUD Ter-Scope Aslab & Bulk Commit (Sprint 4 — S4-Y01 & S4-Y02)
// ============================================================================

/**
 * Membuat satu Master Laboratorium baru beserta kebijakan presensinya pada cakupan mata kuliah Aslab (`S4-Y01`).
 * Menggunakan ID deterministik `${courseId}_${laboratoryCode}` dan menolak duplikasi kode pada mata kuliah yang sama.
 */
export async function createScopedLaboratory(
  input: LaboratorySprint4CreateInput,
  callerContext?: LaboratoryCallerContext,
): Promise<string> {
  const validationError = validateSprint4LaboratoryCreateInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const courseId = input.courseId.trim();
  const laboratoryCode = normalizeLaboratoryCode(input.laboratoryCode);
  const uid = await ensureAslabCourseAccess(courseId, callerContext);

  const db = getFirestoreDb();
  const deterministicId = buildDeterministicLaboratoryId(courseId, laboratoryCode);

  // Periksa seluruh laboratorium pada mata kuliah ini (mencakup dokumen deterministik maupun dokumen legacy hasil migrasi)
  const existingCourseLabsSnap = await getDocs(
    query(
      collection(db, LABORATORIES_COLLECTION),
      where('courseId', '==', courseId),
    ),
  );

  const duplicateDoc = existingCourseLabsSnap.docs.find((docSnap) => {
    if (docSnap.id === deterministicId) return true;
    const raw = docSnap.data() as Record<string, unknown>;
    return normalizeLaboratoryCode(String(raw.laboratoryCode ?? '')) === laboratoryCode;
  });

  if (duplicateDoc) {
    throw new Error(
      `Kode laboratorium "${laboratoryCode}" sudah terdaftar pada mata kuliah "${courseId}". Gunakan menu Ubah Laboratorium.`,
    );
  }

  const targetRef = doc(db, LABORATORIES_COLLECTION, deterministicId);
  await setDoc(targetRef, {
    id: deterministicId,
    courseId,
    laboratoryCode,
    name: input.name.trim(),
    building: input.building.trim(),
    floor: normalizeFloorForStorage(input.floor),
    latitude: input.latitude,
    longitude: input.longitude,
    radius: input.radius,
    gracePeriodMinutes: input.gracePeriodMinutes,
    fineAmount: input.fineAmount,
    active: true,
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return deterministicId;
}

/**
 * Memperbarui data lokasi, radius, toleransi keterlambatan, atau nominal denda laboratorium (`S4-Y01`).
 * Perubahan hanya berlaku pada sesi berikutnya yang belum dibuka (sesi aktif/selesai memakai snapshot Hana).
 */
export async function updateScopedLaboratory(
  laboratoryId: string,
  input: LaboratorySprint4UpdateInput,
  callerContext?: LaboratoryCallerContext,
): Promise<void> {
  const cleanId = String(laboratoryId ?? '').trim();
  if (!cleanId) {
    throw new Error('ID laboratorium tidak tersedia.');
  }

  const validationError = validateSprint4LaboratoryUpdateInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const db = getFirestoreDb();
  const labRef = doc(db, LABORATORIES_COLLECTION, cleanId);
  const labSnap = await getDoc(labRef);
  if (!labSnap.exists()) {
    throw new Error('Data laboratorium tidak ditemukan.');
  }

  const existing = mapLaboratory(
    labSnap.id,
    labSnap.data() as Record<string, unknown>,
  );

  if (!existing.courseId) {
    throw new Error(
      'Laboratorium ini merupakan data lama (belum memiliki courseId). Jalankan migrasi admin sebelum mengubahnya.',
    );
  }

  const uid = await ensureAslabCourseAccess(existing.courseId, callerContext);

  await updateDoc(labRef, {
    name: input.name.trim(),
    building: input.building.trim(),
    floor: normalizeFloorForStorage(input.floor),
    latitude: input.latitude,
    longitude: input.longitude,
    radius: input.radius,
    gracePeriodMinutes: input.gracePeriodMinutes,
    fineAmount: input.fineAmount,
    ...(input.active !== undefined ? { active: input.active } : {}),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Menghapus laboratorium secara aman (`S4-Y01` & Keputusan 3.7):
 * - Ditolak bila sedang dipakai sesi `DIBUKA`.
 * - Diarsipkan (`active: false`) bila pernah direferensikan jadwal mana pun agar histori & peta lama tetap utuh.
 * - Hard delete (`deleteDoc`) hanya dijalankan bila belum pernah direferensikan oleh jadwal sama sekali.
 */
export async function removeOrArchiveScopedLaboratory(
  laboratoryId: string,
  callerContext?: LaboratoryCallerContext,
): Promise<LaboratoryRemovalResult> {
  const cleanId = String(laboratoryId ?? '').trim();
  if (!cleanId) {
    throw new Error('ID laboratorium tidak tersedia.');
  }

  const db = getFirestoreDb();
  const labRef = doc(db, LABORATORIES_COLLECTION, cleanId);
  const labSnap = await getDoc(labRef);
  if (!labSnap.exists()) {
    throw new Error('Data laboratorium tidak ditemukan.');
  }

  const lab = mapLaboratory(
    labSnap.id,
    labSnap.data() as Record<string, unknown>,
  );

  if (!lab.courseId) {
    throw new Error(
      'Laboratorium legacy belum memiliki courseId. Jalankan migrasi admin terlebih dahulu.',
    );
  }

  const uid = await ensureAslabCourseAccess(lab.courseId, callerContext);

  // Gabungkan jadwal yang memiliki `courseId` sama maupun jadwal yang merujuk `laboratoryId` secara langsung
  const [byCourseSnap, byLabIdSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, SCHEDULES_COLLECTION),
        where('courseId', '==', lab.courseId),
      ),
    ),
    getDocs(
      query(
        collection(db, SCHEDULES_COLLECTION),
        where('laboratoryId', '==', cleanId),
      ),
    ),
  ]);

  const scheduleMap = new Map<
    string,
    Pick<
      PracticumSchedule,
      'id' | 'courseName' | 'className' | 'room' | 'laboratoryId' | 'status'
    >
  >();

  for (const snap of [byCourseSnap, byLabIdSnap]) {
    for (const docSnap of snap.docs) {
      if (scheduleMap.has(docSnap.id)) continue;
      const raw = docSnap.data() as Record<string, unknown>;
      scheduleMap.set(docSnap.id, {
        id: docSnap.id,
        courseName: String(raw.courseName ?? ''),
        className: String(raw.className ?? ''),
        room: String(raw.room ?? ''),
        laboratoryId:
          typeof raw.laboratoryId === 'string' ? raw.laboratoryId : null,
        status: (raw.status as PracticumSchedule['status']) ?? 'BELUM_DIBUKA',
      });
    }
  }

  const usage = findSchedulesReferencingLaboratory(
    lab,
    Array.from(scheduleMap.values()),
  );
  const decision = decideLaboratoryRemovalStrategy(lab.name, usage);

  if (decision.action === 'reject_open_session') {
    throw new Error(decision.reason);
  }

  if (decision.action === 'archive') {
    await updateDoc(labRef, {
      active: false,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    return {
      mode: 'archived',
      laboratoryId: cleanId,
      referencedSchedulesCount: decision.referencedCount,
    };
  }

  await deleteDoc(labRef);
  return {
    mode: 'deleted',
    laboratoryId: cleanId,
    referencedSchedulesCount: 0,
  };
}

/**
 * Mengaktifkan kembali laboratorium yang sebelumnya diarsipkan (`active: true`).
 */
export async function restoreArchivedLaboratory(
  laboratoryId: string,
  callerContext?: LaboratoryCallerContext,
): Promise<void> {
  const cleanId = String(laboratoryId ?? '').trim();
  if (!cleanId) {
    throw new Error('ID laboratorium tidak tersedia.');
  }

  const db = getFirestoreDb();
  const labRef = doc(db, LABORATORIES_COLLECTION, cleanId);
  const labSnap = await getDoc(labRef);
  if (!labSnap.exists()) {
    throw new Error('Data laboratorium tidak ditemukan.');
  }

  const existing = mapLaboratory(
    labSnap.id,
    labSnap.data() as Record<string, unknown>,
  );

  if (!existing.courseId) {
    throw new Error('Laboratorium legacy belum memiliki courseId.');
  }

  const uid = await ensureAslabCourseAccess(existing.courseId, callerContext);

  await updateDoc(labRef, {
    active: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Adapter commit batch untuk `LaboratoryImportScreen` (`S4-Y02`):
 * - Memverifikasi otorisasi Aslab atas `courseId`
 * - Mengecek dokumen existing pada mata kuliah tersebut:
 *   - Jika kode sudah ada dan seluruh field identik (`isSameLaboratoryBulkPayload`), baris dianggap sukses (*idempotent retry*)
 *   - Jika kode sudah ada dengan nilai berbeda, baris ditandai gagal (*create-only*)
 * - Menulis seluruh baris baru yang valid memakai `writeBatch` dengan ID deterministik `${courseId}_${laboratoryCode}`
 */
export async function commitLaboratoryBulkImport(
  courseId: string,
  payloads: readonly ValidatedLaboratoryBulkPayload[],
  draftRows: readonly BulkImportDraftRow<LaboratoryBulkRow>[],
  callerContext?: LaboratoryCallerContext,
): Promise<BulkCommitItemOutcome[]> {
  const cleanCourseId = String(courseId ?? '').trim();
  const uid = await ensureAslabCourseAccess(cleanCourseId, callerContext);

  if (payloads.length === 0 || draftRows.length === 0) {
    return [];
  }

  const db = getFirestoreDb();
  const existingSnap = await getDocs(
    query(
      collection(db, LABORATORIES_COLLECTION),
      where('courseId', '==', cleanCourseId),
    ),
  );

  const existingByCode = new Map<
    string,
    Laboratory & { id: string }
  >();
  for (const docSnap of existingSnap.docs) {
    const mapped = mapLaboratory(
      docSnap.id,
      docSnap.data() as Record<string, unknown>,
    );
    if (mapped.laboratoryCode) {
      existingByCode.set(normalizeLaboratoryCode(mapped.laboratoryCode), mapped);
    }
  }

  const outcomes: BulkCommitItemOutcome[] = [];
  const pendingWrites: {
    localId: string;
    payload: ValidatedLaboratoryBulkPayload;
  }[] = [];
  const seenCodesInBatch = new Set<string>();

  payloads.forEach((payload, index) => {
    const matchingDraft = draftRows[index];
    const localId = matchingDraft?.localId ?? `row-${index}`;

    const validationErr = validateSprint4LaboratoryCreateInput({
      courseId: cleanCourseId,
      laboratoryCode: payload.laboratoryCode,
      name: payload.name,
      building: payload.building,
      floor: payload.floor,
      latitude: payload.latitude,
      longitude: payload.longitude,
      radius: payload.radius,
      gracePeriodMinutes: payload.gracePeriodMinutes,
      fineAmount: payload.fineAmount,
    });

    if (validationErr) {
      outcomes.push({
        localId,
        success: false,
        message: validationErr,
      });
      return;
    }

    const code = normalizeLaboratoryCode(payload.laboratoryCode);
    if (seenCodesInBatch.has(code)) {
      outcomes.push({
        localId,
        success: false,
        message: `Kode "${code}" duplikat pada batch pengiriman yang sama.`,
      });
      return;
    }
    seenCodesInBatch.add(code);

    const existingDoc = existingByCode.get(code);
    if (existingDoc) {
      if (isSameLaboratoryBulkPayload(existingDoc, payload)) {
        outcomes.push({
          localId,
          success: true,
          documentId: existingDoc.id,
          message: 'Data identik sudah tersimpan sebelumnya (retry aman).',
        });
      } else {
        outcomes.push({
          localId,
          success: false,
          message: `Kode "${code}" sudah terdaftar pada mata kuliah ini. Gunakan form Ubah Lab.`,
        });
      }
      return;
    }

    pendingWrites.push({ localId, payload });
  });

  if (pendingWrites.length === 0) {
    return outcomes;
  }

  try {
    const batch = writeBatch(db);
    for (const item of pendingWrites) {
      const docRef = doc(
        db,
        LABORATORIES_COLLECTION,
        item.payload.deterministicId,
      );
      batch.set(docRef, {
        id: item.payload.deterministicId,
        courseId: cleanCourseId,
        laboratoryCode: item.payload.laboratoryCode,
        name: item.payload.name,
        building: item.payload.building,
        floor: normalizeFloorForStorage(item.payload.floor),
        latitude: item.payload.latitude,
        longitude: item.payload.longitude,
        radius: item.payload.radius,
        gracePeriodMinutes: item.payload.gracePeriodMinutes,
        fineAmount: item.payload.fineAmount,
        active: true,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    for (const item of pendingWrites) {
      outcomes.push({
        localId: item.localId,
        success: true,
        documentId: item.payload.deterministicId,
        message: `Tersimpan (${item.payload.deterministicId}).`,
      });
    }
  } catch (error) {
    const errMsg =
      error instanceof Error
        ? error.message
        : 'Gagal menulis batch laboratorium ke Firestore.';
    for (const item of pendingWrites) {
      outcomes.push({
        localId: item.localId,
        success: false,
        message: errMsg,
      });
    }
  }

  return outcomes;
}

// ============================================================================
// Fungsi Legacy Sprint 3 (Dipertahankan untuk Kompatibilitas Mundur)
// ============================================================================

/**
 * Menambahkan data laboratorium dengan skema Sprint 3 (kompatibilitas layar existing).
 */
export async function createLaboratory(
  input: LaboratoryInput,
  callerContext?: LaboratoryCallerContext,
): Promise<string> {
  const validationError = validateLaboratoryInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  await ensureAssistantAccess(callerContext);

  const db = getFirestoreDb();
  const newDocRef = doc(collection(db, LABORATORIES_COLLECTION));

  await setDoc(newDocRef, {
    id: newDocRef.id,
    name: input.name.trim(),
    building: input.building.trim(),
    floor: normalizeFloorForStorage(input.floor),
    latitude: input.latitude,
    longitude: input.longitude,
    radius: input.radius,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return newDocRef.id;
}

/**
 * Memperbarui data lokasi, koordinat, atau radius laboratorium dengan skema Sprint 3 (kompatibilitas layar existing).
 */
export async function updateLaboratory(
  laboratoryId: string,
  input: LaboratoryInput,
  callerContext?: LaboratoryCallerContext,
): Promise<void> {
  if (!laboratoryId?.trim()) {
    throw new Error('ID laboratorium tidak tersedia.');
  }

  const validationError = validateLaboratoryInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  await ensureAssistantAccess(callerContext);

  const db = getFirestoreDb();
  await updateDoc(doc(db, LABORATORIES_COLLECTION, laboratoryId.trim()), {
    name: input.name.trim(),
    building: input.building.trim(),
    floor: normalizeFloorForStorage(input.floor),
    latitude: input.latitude,
    longitude: input.longitude,
    radius: input.radius,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Menghapus laboratorium dengan skema Sprint 3 (kompatibilitas layar existing).
 */
export async function deleteLaboratory(
  laboratoryId: string,
  callerContext?: LaboratoryCallerContext,
): Promise<void> {
  const cleanId = laboratoryId?.trim();
  if (!cleanId) {
    throw new Error('ID laboratorium tidak tersedia.');
  }

  const assistantUid = await ensureAssistantAccess(callerContext);
  const db = getFirestoreDb();

  const labRef = doc(db, LABORATORIES_COLLECTION, cleanId);
  const labSnap = await getDoc(labRef);
  if (!labSnap.exists()) {
    throw new Error('Data laboratorium tidak ditemukan.');
  }

  const lab = mapLaboratory(
    labSnap.id,
    labSnap.data() as Record<string, unknown>,
  );

  const assistantSchedulesQuery = query(
    collection(db, SCHEDULES_COLLECTION),
    where('assistantId', '==', assistantUid),
  );
  const schedulesSnap = await getDocs(assistantSchedulesQuery);
  const assistantSchedules = schedulesSnap.docs.map((docSnap) => {
    const raw = docSnap.data() as Record<string, unknown>;
    return {
      id: docSnap.id,
      courseName: String(raw.courseName ?? ''),
      className: String(raw.className ?? ''),
      room: String(raw.room ?? ''),
      laboratoryId:
        typeof raw.laboratoryId === 'string' ? raw.laboratoryId : null,
      status: (raw.status as PracticumSchedule['status']) ?? 'BELUM_DIBUKA',
    };
  });

  const { openSchedules } = findSchedulesReferencingLaboratory(
    lab,
    assistantSchedules,
  );
  if (openSchedules.length > 0) {
    throw new Error(
      `Laboratorium "${lab.name}" tidak dapat dihapus karena sedang digunakan oleh sesi berstatus DIBUKA. Tutup sesi terlebih dahulu.`,
    );
  }

  await deleteDoc(labRef);
}
