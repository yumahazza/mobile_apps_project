
/**
 * Birela — Firestore schedule and participant service.
 * Shared contract:
 * schedules/{scheduleId}
 *   courseName, className, classId, room, laboratoryId, courseId, date, time, startAt, status,
 *   assistantId, assistantName, enrolledStudents[], totalStudents,
 *   createdAt, updatedAt
 *
 * The authenticated Firebase UID (not a dummy/demo ID) is the identity.
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';

import {
  getFirestoreDb,
  getSafeFirestoreDb,
} from '@/services/firebaseClient';

import type { SessionStatus } from '@/data/schedules';
import type { LaboratoryPolicySnapshot } from '@/types/laboratory';
import { computeWeeklySessionDates } from '@/utils/scheduleDateUtils';

const SCHEDULES_COLLECTION = 'schedules';
const USERS_COLLECTION = 'users';
const LABORATORIES_COLLECTION = 'laboratories';
const COURSES_COLLECTION = 'courses';
const CLASSES_COLLECTION = 'classes';

/**
 * Resolve course scope from the selected laboratory.
 * This keeps schedules linked to the Aslab course scope without trusting
 * a courseId supplied independently by the form.
 */
async function resolveScheduleCourseId(
  db: ReturnType<typeof getFirestoreDb>,
  laboratoryId: string | null,
  selectedCourseId: string,
): Promise<string> {
  if (!laboratoryId) throw new Error('Laboratorium wajib dipilih.');

  const laboratorySnap = await getDoc(
    doc(db, LABORATORIES_COLLECTION, laboratoryId),
  );

  if (!laboratorySnap.exists()) {
    throw new Error('Laboratorium yang dipilih tidak ditemukan.');
  }

  const raw = laboratorySnap.data() as Record<string, unknown>;
  const courseId =
    typeof raw.courseId === 'string' ? raw.courseId.trim() : '';

  if (!courseId || courseId !== selectedCourseId.trim()) {
    throw new Error('Mata praktikum tidak sesuai dengan laboratorium yang dipilih.');
  }

  const courseSnap = await getDoc(doc(db, COURSES_COLLECTION, courseId));
  if (!courseSnap.exists() || courseSnap.data()?.active === false) {
    throw new Error('Master mata praktikum tidak ditemukan atau sedang nonaktif.');
  }
  return courseId;
}

async function resolveScheduleClass(
  db: ReturnType<typeof getFirestoreDb>,
  classId: string,
  courseId: string,
): Promise<{ id: string; name: string }> {
  const cleanClassId = String(classId ?? '').trim();
  if (!cleanClassId) throw new Error('Kelas wajib dipilih dari master kelas.');
  const classSnap = await getDoc(doc(db, CLASSES_COLLECTION, cleanClassId));
  if (!classSnap.exists()) throw new Error('Master kelas yang dipilih tidak ditemukan.');
  const data = classSnap.data() as Record<string, unknown>;
  if (data.active === false || String(data.courseId ?? '') !== courseId) {
    throw new Error('Kelas tidak aktif atau tidak sesuai dengan mata praktikum yang dipilih.');
  }
  return { id: classSnap.id, name: String(data.name ?? '').trim() };
}

/**
 * Membuat waktu mulai praktikum dalam zona waktu WIB (UTC+7),
 * selaras dengan validasi server (attendanceHandlers.js) dan sessionControlService.ts.
 * Format tanggal: YYYY-MM-DD
 * Format waktu: HH:mm - HH:mm
 */
function buildScheduleStartAt(date: string, time: string): Date {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)/.exec(time.trim());

  if (!dateMatch || !timeMatch) {
    throw new Error('Waktu mulai jadwal tidak valid.');
  }

  const startAt = new Date(
    `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${timeMatch[1]}:${timeMatch[2]}:00+07:00`,
  );

  if (Number.isNaN(startAt.getTime())) {
    throw new Error('Waktu mulai jadwal tidak valid.');
  }

  return startAt;
}

export interface PracticumSchedule {
  id: string;
  courseName: string;
  className: string;
  classId: string;
  room: string;
  laboratoryId?: string | null;
  courseId?: string | null;
  date: string;
  time: string;
  startAt?: unknown;
  policySnapshot?: LaboratoryPolicySnapshot | null;
  status: SessionStatus;
  assistantId: string;
  assistantName: string;
  enrolledStudents: string[];
  totalStudents: number;
  seriesId?: string | null;
  sessionNumber?: number | null;
  totalSessions?: number | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScheduleInput {
  courseId: string;
  courseName: string;
  className: string;
  classId: string;
  room: string;
  laboratoryId?: string | null;
  date: string;
  time: string;
  enrolledStudents: string[];
}

export interface StudentOption {
  uid: string;
  name: string;
  nim: string;
  email: string;
}

export type ScheduleRole = 'assistant' | 'student';

/**
 * Mapping Firestore document to PracticumSchedule.
 */
function mapSchedule(
  id: string,
  raw: Record<string, unknown>,
): PracticumSchedule {
  const rawLabId =
    typeof raw.laboratoryId === 'string'
      ? raw.laboratoryId.trim()
      : '';

  const rawSeriesId =
    typeof raw.seriesId === 'string'
      ? raw.seriesId.trim()
      : '';

  const rawSessionNumber = Number(raw.sessionNumber);
  const rawTotalSessions = Number(raw.totalSessions);

  return {
    id,
    courseName: String(raw.courseName ?? ''),
    className: String(raw.className ?? ''),
    classId: typeof raw.classId === 'string' ? raw.classId : '',
    room: String(raw.room ?? ''),
    laboratoryId: rawLabId || null,
    courseId:
      typeof raw.courseId === 'string' && raw.courseId.trim()
        ? raw.courseId.trim()
        : null,
    date: String(raw.date ?? ''),
    time: String(raw.time ?? ''),
    startAt: raw.startAt ?? null,
    policySnapshot:
      raw.policySnapshot && typeof raw.policySnapshot === 'object'
        ? (raw.policySnapshot as LaboratoryPolicySnapshot)
        : null,
    status: (raw.status as SessionStatus) ?? 'BELUM_DIBUKA',
    assistantId: String(raw.assistantId ?? ''),
    assistantName: String(raw.assistantName ?? ''),

    enrolledStudents: Array.isArray(raw.enrolledStudents)
      ? raw.enrolledStudents.filter(
          (uid): uid is string => typeof uid === 'string',
        )
      : [],

    totalStudents: Number(raw.totalStudents ?? 0),

    seriesId: rawSeriesId || null,

    sessionNumber:
      Number.isInteger(rawSessionNumber) && rawSessionNumber > 0
        ? rawSessionNumber
        : null,

    totalSessions:
      Number.isInteger(rawTotalSessions) && rawTotalSessions > 0
        ? rawTotalSessions
        : null,

    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

/**
 * Validate schedule input.
 */
export function validateScheduleInput(
  input: ScheduleInput,
): string | null {
  const trimmedDate = input.date.trim();
  const trimmedTime = input.time.trim();

  if (!input.laboratoryId?.trim()) {
    return 'Laboratorium wajib dipilih agar jadwal terhubung dengan kebijakan presensi dan denda.';
  }

  const required: [string, string][] = [
    ['Mata praktikum', input.courseId],
    ['Nama mata praktikum', input.courseName],
    ['Master kelas', input.classId],
    ['Nama kelas', input.className],
    ['Ruangan', input.room],
    ['Tanggal', trimmedDate],
    ['Waktu', trimmedTime],
  ];

  const missing = required.find(([, value]) => !value.trim());

  if (missing) {
    return `${missing[0]} wajib diisi.`;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
    return 'Tanggal harus menggunakan format YYYY-MM-DD.';
  }

  const [year, month, day] = trimmedDate.split('-').map(Number);

  const parsedDate = new Date(Date.UTC(year, month - 1, day));

  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() + 1 !== month ||
    parsedDate.getUTCDate() !== day
  ) {
    return 'Tanggal tidak valid.';
  }

  const timeMatch = trimmedTime.match(
    /^([01]\d|2[0-3]):([0-5]\d)\s*-\s*([01]\d|2[0-3]):([0-5]\d)$/,
  );

  if (!timeMatch) {
    return 'Waktu harus berformat HH:mm - HH:mm.';
  }

  const start =
    Number(timeMatch[1]) * 60 + Number(timeMatch[2]);

  const end =
    Number(timeMatch[3]) * 60 + Number(timeMatch[4]);

  if (end <= start) {
    return 'Waktu selesai harus lebih besar dari waktu mulai.';
  }

  return null;
}

/**
 * Real-time subscription:
 * - assistant: schedules assigned to authenticated assistant UID
 * - student: schedules containing authenticated UID
 */
export function subscribeToPracticumSchedules(
  uid: string,
  role: ScheduleRole,
  onData: (schedules: PracticumSchedule[]) => void,
  onError: (message: string) => void,
): () => void {
  if (!uid) {
    onData([]);
    onError('UID pengguna belum tersedia. Silakan login kembali.');
    return () => undefined;
  }

  const db = getSafeFirestoreDb();

  if (!db) {
    onData([]);
    onError(
      'Cloud Firestore belum siap. Gunakan Development Build Android/iOS.',
    );
    return () => undefined;
  }

  const base = collection(db, SCHEDULES_COLLECTION);

  const schedulesQuery =
    role === 'assistant'
      ? query(base, where('assistantId', '==', uid))
      : query(base, where('enrolledStudents', 'array-contains', uid));

  return onSnapshot(
    schedulesQuery,
    snapshot => {
      const schedules = snapshot.docs
        .map(snapshotDoc =>
          mapSchedule(
            snapshotDoc.id,
            snapshotDoc.data() as Record<string, unknown>,
          ),
        )
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            a.time.localeCompare(b.time),
        );

      onData(schedules);
    },
    error =>
      onError(
        error.message ||
          'Gagal menyinkronkan jadwal dari Firestore.',
      ),
  );
}

export const MAX_PRACTICUM_SESSIONS = 24;

export interface CreateScheduleSeriesResult {
  createdIds: string[];
  dates: string[];
  seriesId: string;
}

/**
 * Create weekly practicum schedule series.
 */
export async function createPracticumScheduleSeries(
  input: ScheduleInput,
  assistant: { uid: string; name: string },
  sessionCount: number = 1,
): Promise<CreateScheduleSeriesResult> {
  const validationError = validateScheduleInput(input);

  if (validationError) {
    throw new Error(validationError);
  }

  if (!assistant.uid) {
    throw new Error('UID asisten tidak tersedia.');
  }

  const normalizedCount = Math.floor(sessionCount);

  if (
    !Number.isFinite(normalizedCount) ||
    normalizedCount < 1 ||
    normalizedCount > MAX_PRACTICUM_SESSIONS
  ) {
    throw new Error(
      `Jumlah sesi praktikum harus antara 1 hingga ${MAX_PRACTICUM_SESSIONS}.`,
    );
  }

  const dates = computeWeeklySessionDates(
    input.date.trim(),
    normalizedCount,
  );

  if (dates.length !== normalizedCount) {
    throw new Error('Tanggal mulai praktikum tidak valid.');
  }

  const db = getFirestoreDb();

  const enrolledStudents = [...new Set(input.enrolledStudents)];
  const laboratoryId = input.laboratoryId?.trim() || null;
  const courseId = await resolveScheduleCourseId(db, laboratoryId, input.courseId);
  const selectedClass = await resolveScheduleClass(db, input.classId, courseId);

  const seriesId = `series_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const schedulesCollection = collection(
    db,
    SCHEDULES_COLLECTION,
  );

  const batch = writeBatch(db);
  const createdIds: string[] = [];

  dates.forEach((sessionDate, index) => {
    const newDocRef = doc(schedulesCollection);

    createdIds.push(newDocRef.id);

    batch.set(newDocRef, {
      courseName: input.courseName.trim(),
      className: selectedClass.name,
      classId: selectedClass.id,
      room: input.room.trim(),
      laboratoryId,
      courseId,

      date: sessionDate,
      time: input.time.trim(),

      // Official practicum start time
      startAt: buildScheduleStartAt(
        sessionDate,
        input.time,
      ),

      status: 'BELUM_DIBUKA',

      assistantId: assistant.uid,
      assistantName:
        assistant.name.trim() || 'Asisten Praktikum',

      enrolledStudents,
      totalStudents: enrolledStudents.length,

      seriesId,
      sessionNumber: index + 1,
      totalSessions: normalizedCount,

      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  await batch.commit();

  return {
    createdIds,
    dates,
    seriesId,
  };
}

/**
 * Create a single practicum schedule.
 */
export async function createPracticumSchedule(
  input: ScheduleInput,
  assistant: { uid: string; name: string },
): Promise<string> {
  const validationError = validateScheduleInput(input);

  if (validationError) {
    throw new Error(validationError);
  }

  if (!assistant.uid) {
    throw new Error('UID asisten tidak tersedia.');
  }

  const db = getFirestoreDb();

  const enrolledStudents = [...new Set(input.enrolledStudents)];
  const laboratoryId = input.laboratoryId?.trim() || null;
  const courseId = await resolveScheduleCourseId(db, laboratoryId, input.courseId);
  const selectedClass = await resolveScheduleClass(db, input.classId, courseId);

  const created = await addDoc(
    collection(db, SCHEDULES_COLLECTION),
    {
      courseName: input.courseName.trim(),
      className: selectedClass.name,
      classId: selectedClass.id,
      room: input.room.trim(),
      laboratoryId,
      courseId,

      date: input.date.trim(),
      time: input.time.trim(),

      startAt: buildScheduleStartAt(
        input.date,
        input.time,
      ),

      status: 'BELUM_DIBUKA',

      assistantId: assistant.uid,
      assistantName:
        assistant.name.trim() || 'Asisten Praktikum',

      enrolledStudents,
      totalStudents: enrolledStudents.length,

      seriesId: null,
      sessionNumber: 1,
      totalSessions: 1,

      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  );

  return created.id;
}

/**
 * Update existing practicum schedule.
 */
export async function updatePracticumSchedule(
  scheduleId: string,
  input: ScheduleInput,
): Promise<void> {
  const validationError = validateScheduleInput(input);

  if (validationError) {
    throw new Error(validationError);
  }

  if (!scheduleId) {
    throw new Error('ID jadwal tidak tersedia.');
  }

  const db = getFirestoreDb();

  const enrolledStudents = [...new Set(input.enrolledStudents)];
  const laboratoryId = input.laboratoryId?.trim() || null;
  const courseId = await resolveScheduleCourseId(db, laboratoryId, input.courseId);
  const selectedClass = await resolveScheduleClass(db, input.classId, courseId);

  await updateDoc(
    doc(db, SCHEDULES_COLLECTION, scheduleId),
    {
      courseName: input.courseName.trim(),
      className: selectedClass.name,
      classId: selectedClass.id,
      room: input.room.trim(),
      laboratoryId,
      courseId,

      date: input.date.trim(),
      time: input.time.trim(),

      startAt: buildScheduleStartAt(
        input.date,
        input.time,
      ),

      enrolledStudents,
      totalStudents: enrolledStudents.length,

      updatedAt: serverTimestamp(),
    },
  );
}

/**
 * Delete practicum schedule.
 */
export async function deletePracticumSchedule(
  scheduleId: string,
): Promise<void> {
  if (!scheduleId) {
    throw new Error('ID jadwal tidak tersedia.');
  }

  await deleteDoc(
    doc(getFirestoreDb(), SCHEDULES_COLLECTION, scheduleId),
  );
}

/**
 * Legacy helper dinonaktifkan pada Sprint 4 karena perubahan status sesi wajib
 * melalui transaksi snapshot kebijakan (`openPracticumSession` / `closePracticumSession`).
 */
export async function updatePracticumSessionStatus(
  _scheduleId: string,
  _status: SessionStatus,
): Promise<void> {
  throw new Error(
    'Perubahan status sesi harus melalui openPracticumSession atau closePracticumSession.',
  );
}

/**
 * Get student directory.
 */
export async function getStudentDirectory(): Promise<
  StudentOption[]
> {
  const studentsQuery = query(
    collection(getFirestoreDb(), USERS_COLLECTION),
    where('role', '==', 'student'),
  );

  const snapshot = await getDocs(studentsQuery);

  return snapshot.docs.map(item => {
    const raw = item.data() as Record<string, unknown>;

    return {
      uid: item.id,
      name: String(raw.name ?? raw.displayName ?? 'Mahasiswa'),
      nim: String(raw.nim ?? ''),
      email: String(raw.email ?? ''),
    };
  });
}

/**
 * Replace participant roster atomically.
 */
export async function updatePracticumParticipants(
  scheduleId: string,
  studentUids: string[],
): Promise<void> {
  if (!scheduleId) {
    throw new Error('ID jadwal tidak tersedia.');
  }

  const enrolledStudents = [
    ...new Set(studentUids.filter(Boolean)),
  ];

  await updateDoc(
    doc(getFirestoreDb(), SCHEDULES_COLLECTION, scheduleId),
    {
      enrolledStudents,
      totalStudents: enrolledStudents.length,
      updatedAt: serverTimestamp(),
    },
  );
}
