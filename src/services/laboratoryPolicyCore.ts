/**
 * Yuma — Pure Policy, Validation, Archive Strategy & Scope Filter untuk Master Lab (Sprint 4 — S4-Y01)
 *
 * Modul ini 100% bebas dependensi `react-native`, Firebase SDK, maupun runtime import relatif `.ts`,
 * sehingga dapat dijalankan langsung di:
 * - `src/services/laboratoryService.ts` & `src/hooks/useLaboratories.ts` (Android/iOS/Web)
 * - `scripts/test-sprint4-labs.js` (pengujian unit otomatis di Node.js v24 tanpa flag tambahan)
 * - Modul pembukaan sesi milik Hana (`S4-H03` — validasi kesiapan policy & pembuatan snapshot)
 */
import type {
  Laboratory,
  LaboratoryPolicySnapshot,
  LaboratoryScopeFilterOptions,
  LaboratorySprint4CreateInput,
  LaboratorySprint4UpdateInput,
} from '../types/laboratory';

export const LAB_CODE_MIN_LENGTH = 2;
export const LAB_CODE_MAX_LENGTH = 20;
export const LAB_CODE_PATTERN = /^(?=.*[A-Z0-9])[A-Z0-9-]{2,20}$/;

export const MIN_LAB_RADIUS_METERS = 5;
export const MAX_LAB_RADIUS_METERS = 5000;

export const MIN_LAB_GRACE_MINUTES = 0;
export const MAX_LAB_GRACE_MINUTES = 180;

export const MIN_LAB_FINE_AMOUNT_IDR = 10_000;
export const MAX_LAB_FINE_AMOUNT_IDR = 50_000;

/** Nilai awal saran pada form UI baru (bukan nilai fallback otomatis untuk data legacy). */
export const DEFAULT_SUGGESTED_GRACE_MINUTES = 10;
export const DEFAULT_SUGGESTED_FINE_AMOUNT_IDR = 15_000;

/**
 * Normalisasi kode laboratorium: trim spasi dan ubah huruf menjadi kapital.
 */
export function normalizeLaboratoryCode(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase();
}

function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  const grouped = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}Rp${grouped}`;
}

function parseStrictInt(raw: string | number): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) ? raw : null;
  }
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || !/^[+-]?\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/**
 * Parsing input toleransi keterlambatan (`gracePeriodMinutes`) sebagai bilangan bulat.
 */
export function parseGracePeriodInput(raw: string | number): number | null {
  return parseStrictInt(raw);
}

/**
 * Parsing input nominal denda (`fineAmount`) dalam Rupiah bulat.
 */
export function parseFineAmountInput(raw: string | number): number | null {
  return parseStrictInt(raw);
}

/**
 * Mengecek apakah objek laboratorium berstatus aktif (`active !== false`).
 */
export function isLaboratoryActive(
  lab: Pick<Laboratory, 'active'> | null | undefined,
): boolean {
  if (!lab) return false;
  return lab.active !== false;
}

/**
 * Mengecek apakah laboratorium berasal dari Sprint 3 dan belum dimigrasikan ke skema Sprint 4.
 */
export function isLegacyUnmigratedLaboratory(
  lab: Pick<
    Laboratory,
    'courseId' | 'laboratoryCode' | 'gracePeriodMinutes' | 'fineAmount'
  >,
): boolean {
  const courseId = String(lab.courseId ?? '').trim();
  const code = normalizeLaboratoryCode(String(lab.laboratoryCode ?? ''));
  return (
    !courseId ||
    !code ||
    typeof lab.gracePeriodMinutes !== 'number' ||
    typeof lab.fineAmount !== 'number'
  );
}

/**
 * Validasi bersama untuk field fisik & kebijakan presensi (`name`, `building`, `floor`,
 * `latitude`, `longitude`, `radius`, `gracePeriodMinutes`, `fineAmount`).
 */
export function validateSprint4LaboratoryUpdateInput(
  input: LaboratorySprint4UpdateInput,
): string | null {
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
    return 'Latitude harus berupa angka desimal valid antara -90 s.d. 90.';
  }

  if (
    typeof input.longitude !== 'number' ||
    !Number.isFinite(input.longitude) ||
    input.longitude < -180 ||
    input.longitude > 180
  ) {
    return 'Longitude harus berupa angka desimal valid antara -180 s.d. 180.';
  }

  if (
    typeof input.radius !== 'number' ||
    !Number.isFinite(input.radius) ||
    input.radius < MIN_LAB_RADIUS_METERS ||
    input.radius > MAX_LAB_RADIUS_METERS
  ) {
    return `Radius presensi harus antara ${MIN_LAB_RADIUS_METERS} s.d. ${MAX_LAB_RADIUS_METERS} meter.`;
  }

  if (
    typeof input.gracePeriodMinutes !== 'number' ||
    !Number.isInteger(input.gracePeriodMinutes) ||
    input.gracePeriodMinutes < MIN_LAB_GRACE_MINUTES ||
    input.gracePeriodMinutes > MAX_LAB_GRACE_MINUTES
  ) {
    return `Toleransi keterlambatan harus bilangan bulat ${MIN_LAB_GRACE_MINUTES}–${MAX_LAB_GRACE_MINUTES} menit.`;
  }

  if (
    typeof input.fineAmount !== 'number' ||
    !Number.isInteger(input.fineAmount) ||
    input.fineAmount < MIN_LAB_FINE_AMOUNT_IDR ||
    input.fineAmount > MAX_LAB_FINE_AMOUNT_IDR
  ) {
    return `Nominal denda tetap harus bilangan bulat ${formatRupiah(MIN_LAB_FINE_AMOUNT_IDR)} – ${formatRupiah(MAX_LAB_FINE_AMOUNT_IDR)}.`;
  }

  if (input.active !== undefined && typeof input.active !== 'boolean') {
    return 'Status aktif laboratorium harus bertipe boolean.';
  }

  return null;
}

/**
 * Validasi penuh untuk pembuatan Master Laboratorium baru di Sprint 4
 * (termasuk `courseId` dan `laboratoryCode`).
 */
export function validateSprint4LaboratoryCreateInput(
  input: LaboratorySprint4CreateInput,
): string | null {
  const courseId = String(input.courseId ?? '').trim();
  if (!courseId) {
    return 'Mata kuliah (courseId) wajib dipilih.';
  }
  if (courseId.length > 80 || /[\/\s]/.test(courseId)) {
    return 'Identitas courseId tidak valid (tidak boleh mengandung spasi atau garis miring).';
  }

  const code = normalizeLaboratoryCode(input.laboratoryCode);
  if (!code) {
    return 'Kode laboratorium wajib diisi.';
  }
  if (
    code.length < LAB_CODE_MIN_LENGTH ||
    code.length > LAB_CODE_MAX_LENGTH ||
    !LAB_CODE_PATTERN.test(code)
  ) {
    return 'Kode laboratorium harus 2–20 karakter berupa huruf kapital A–Z, angka 0–9, atau tanda hubung (-).';
  }

  return validateSprint4LaboratoryUpdateInput(input);
}

/**
 * Memeriksa apakah sebuah dokumen laboratorium layak digunakan untuk membuka sesi praktikum baru
 * sesuai ketentuan Bagian 6.6 dokumen Sprint 4:
 * "Lab tanpa policy yang valid tidak boleh dipakai untuk membuka sesi baru sampai diperbaiki."
 */
export function hasValidAttendancePolicy(
  lab:
    | Pick<
        Laboratory,
        | 'courseId'
        | 'laboratoryCode'
        | 'name'
        | 'building'
        | 'floor'
        | 'latitude'
        | 'longitude'
        | 'radius'
        | 'gracePeriodMinutes'
        | 'fineAmount'
        | 'active'
      >
    | null
    | undefined,
): boolean {
  if (!lab || !isLaboratoryActive(lab)) return false;

  const courseId = String(lab.courseId ?? '').trim();
  const laboratoryCode = normalizeLaboratoryCode(
    String(lab.laboratoryCode ?? ''),
  );
  if (
    !courseId ||
    !laboratoryCode ||
    typeof lab.gracePeriodMinutes !== 'number' ||
    typeof lab.fineAmount !== 'number'
  ) {
    return false;
  }

  return (
    validateSprint4LaboratoryCreateInput({
      courseId,
      laboratoryCode,
      name: lab.name,
      building: lab.building,
      floor: lab.floor,
      latitude: lab.latitude,
      longitude: lab.longitude,
      radius: lab.radius,
      gracePeriodMinutes: lab.gracePeriodMinutes,
      fineAmount: lab.fineAmount,
    }) === null
  );
}

/**
 * Membentuk objek `policySnapshot` bersih dari master laboratorium untuk disimpan pada sesi
 * ketika Asprak menekan "Buka Sesi" (`S4-H03`). Mengembalikan `null` jika policy belum lengkap/tidak aktif.
 */
export function buildSessionPolicySnapshot(
  lab: Laboratory | null | undefined,
): LaboratoryPolicySnapshot | null {
  if (!lab || !hasValidAttendancePolicy(lab)) {
    return null;
  }

  return {
    laboratoryId: lab.id,
    courseId: String(lab.courseId).trim(),
    laboratoryCode: normalizeLaboratoryCode(String(lab.laboratoryCode)),
    name: lab.name.trim(),
    radius: lab.radius,
    gracePeriodMinutes: lab.gracePeriodMinutes as number,
    fineAmount: lab.fineAmount as number,
    latitude: lab.latitude,
    longitude: lab.longitude,
  };
}

export type LaboratoryRemovalDecision =
  | {
      action: 'reject_open_session';
      reason: string;
    }
  | {
      action: 'archive';
      referencedCount: number;
    }
  | {
      action: 'hard_delete';
      referencedCount: 0;
    };

/**
 * Menentukan strategi penghapusan laboratorium yang aman (Keputusan 3.7):
 * - Bila masih ada sesi `DIBUKA` -> tolak
 * - Bila pernah direferensikan jadwal mana pun (`otherSchedules.length > 0`) -> arsipkan (`active: false`)
 * - Bila belum pernah direferensikan sama sekali -> izinkan hard delete (`deleteDoc`)
 */
export function decideLaboratoryRemovalStrategy(
  labName: string,
  usage: {
    openSchedules: readonly { courseName?: string; className?: string }[];
    otherSchedules: readonly unknown[];
  },
): LaboratoryRemovalDecision {
  if (usage.openSchedules.length > 0) {
    const firstOpen = usage.openSchedules[0];
    const contextLabel =
      firstOpen?.courseName && firstOpen?.className
        ? ` (${firstOpen.courseName} · ${firstOpen.className})`
        : '';
    return {
      action: 'reject_open_session',
      reason: `Laboratorium "${labName}" tidak dapat dihapus atau diarsipkan karena sedang digunakan oleh sesi berstatus DIBUKA${contextLabel}. Tutup sesi terlebih dahulu.`,
    };
  }

  if (usage.otherSchedules.length > 0) {
    return {
      action: 'archive',
      referencedCount: usage.otherSchedules.length,
    };
  }

  return {
    action: 'hard_delete',
    referencedCount: 0,
  };
}

/**
 * Menyaring daftar laboratorium sesuai cakupan mata kuliah Aslab, status arsip, dan status migrasi legacy.
 * - Jika `courseId` atau `courseIds` disuplai (mode Aslab), laboratorium legacy tanpa `courseId`
 *   otomatis disembunyikan kecuali `includeUnmigratedLegacy: true`.
 * - Secara default laboratorium arsip (`active === false`) disembunyikan kecuali `includeArchived: true`.
 */
export function filterLaboratoriesByScope(
  laboratories: readonly Laboratory[],
  options?: LaboratoryScopeFilterOptions,
): Laboratory[] {
  if (!options) {
    return [...laboratories];
  }

  const includeArchived = options.includeArchived === true;
  const hasScopeFilter =
    options.courseId !== undefined || options.courseIds !== undefined;
  const includeLegacy = options.includeUnmigratedLegacy === true;

  const allowedCourses = new Set<string>();
  if (options.courseId !== undefined) {
    const trimmed = options.courseId.trim();
    if (trimmed) allowedCourses.add(trimmed);
  }
  if (options.courseIds !== undefined) {
    for (const c of options.courseIds) {
      const trimmed = String(c ?? '').trim();
      if (trimmed) allowedCourses.add(trimmed);
    }
  }

  return laboratories.filter((lab) => {
    if (!includeArchived && !isLaboratoryActive(lab)) {
      return false;
    }

    if (!hasScopeFilter) {
      return true;
    }

    const labCourseId = String(lab.courseId ?? '').trim();
    if (!labCourseId) {
      return includeLegacy;
    }

    return allowedCourses.has(labCourseId);
  });
}
