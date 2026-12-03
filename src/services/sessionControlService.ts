
/**
 * Lintang â€” Session Control Service
 * Sprint 4: Snapshot kebijakan presensi global dan lokasi laboratorium saat sesi dibuka.
 *
 * Transisi:
 * BELUM_DIBUKA -> DIBUKA -> SELESAI
 *
 * Saat sesi dibuka:
 * 1. Validasi identitas asisten.
 * 2. Validasi status sesi.
 * 3. Ambil konfigurasi laboratorium.
 * 4. Simpan snapshot kebijakan ke dokumen schedules.
 * 5. Simpan startAt untuk validasi keterlambatan presensi.
 *
 * Perubahan master laboratorium hanya berlaku untuk sesi berikutnya.
 */

import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from '@react-native-firebase/firestore';

import {
  getFirestoreDb,
  getSafeAuthUid,
  getSafeFirestoreDb,
} from '@/services/firebaseClient';

import type { SessionStatus } from '@/data/schedules';
import type { PracticumSchedule } from '@/services/practicumScheduleService';
import type { LaboratoryPolicySnapshot } from '@/types/laboratory';
import { resolveSessionAssistantUid } from '@/services/sessionControlCore';

const SCHEDULES_COLLECTION = 'schedules';
const LABORATORIES_COLLECTION = 'laboratories';
const APP_SETTINGS_COLLECTION = 'app_settings';
const ATTENDANCE_POLICY_DOC_ID = 'attendance_policy';

const MAX_GRACE_PERIOD = 180;
const MIN_FINE_AMOUNT = 1;
const MIN_RADIUS_METERS = 5;
const MAX_RADIUS_METERS = 5_000;

export interface SessionControlResult {
  success: boolean;
  message: string;
  previousStatus?: SessionStatus;
  newStatus?: SessionStatus;
}

export function getActiveAuthUid(): string | null {
  return getSafeAuthUid();
}

/**
 * Mengambil waktu mulai jadwal.
 * Prioritas:
 * 1. schedule.startAt yang sudah tersedia.
 * 2. Gabungan schedule.date dan schedule.time.
 *
 * Jadwal proyek UNDIP menggunakan zona waktu WIB (UTC+7).
 */
function resolveScheduleStartAt(
  scheduleData: Record<string, unknown>,
): unknown | null {
  const existingStartAt = scheduleData.startAt;

  if (
    existingStartAt instanceof Date &&
    Number.isFinite(existingStartAt.getTime())
  ) {
    return existingStartAt;
  }

  if (
    typeof existingStartAt === 'string' &&
    Number.isFinite(Date.parse(existingStartAt))
  ) {
    return new Date(existingStartAt);
  }

  if (
    existingStartAt &&
    typeof existingStartAt === 'object' &&
    typeof (existingStartAt as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return existingStartAt;
  }

  const date = String(scheduleData.date ?? '').trim();
  const time = String(scheduleData.time ?? '').trim();

  const dateMatch = date.match(/^\d{4}-\d{2}-\d{2}$/);
  const timeMatch = time.match(/^(\d{1,2}):(\d{2})\s*-/);

  if (!dateMatch || !timeMatch) {
    return null;
  }

  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);

  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  const hourText = String(hours).padStart(2, '0');
  const minuteText = String(minutes).padStart(2, '0');

  const startAt = new Date(
    `${date}T${hourText}:${minuteText}:00+07:00`,
  );

  if (!Number.isFinite(startAt.getTime())) {
    return null;
  }

  return startAt;
}

export async function openPracticumSession(
  scheduleId: string,
  callerAssistantUid?: string,
): Promise<SessionControlResult> {
  return changePracticumSessionStatus(
    scheduleId,
    'DIBUKA',
    callerAssistantUid,
  );
}

export async function closePracticumSession(
  scheduleId: string,
  callerAssistantUid?: string,
): Promise<SessionControlResult> {
  return changePracticumSessionStatus(
    scheduleId,
    'SELESAI',
    callerAssistantUid,
  );
}

export async function changePracticumSessionStatus(
  scheduleId: string,
  targetStatus: 'DIBUKA' | 'SELESAI',
  callerAssistantUid?: string,
): Promise<SessionControlResult> {
  if (!scheduleId?.trim()) {
    throw new Error('ID jadwal praktikum tidak valid.');
  }

  // Caller UID hanya parameter kompatibilitas; tidak pernah menjadi sumber
  // identitas. Identitas tepercaya wajib berasal dari Firebase Auth aktif.
  const authUid = getActiveAuthUid();
  const effectiveUid = resolveSessionAssistantUid(
    authUid,
    callerAssistantUid,
  );

  const db = getFirestoreDb();

  const scheduleRef = doc(
    db,
    SCHEDULES_COLLECTION,
    scheduleId,
  );

  return runTransaction(db, async (transaction) => {
    // 1. Ambil dokumen jadwal
    const scheduleSnap = await transaction.get(scheduleRef);

    if (!scheduleSnap.exists()) {
      throw new Error(
        'Dokumen jadwal praktikum tidak ditemukan.',
      );
    }

    const scheduleData =
      scheduleSnap.data() as Record<string, unknown>;

    const currentStatus =
      (scheduleData.status as SessionStatus) ??
      'BELUM_DIBUKA';

    const assignedAssistantId = String(
      scheduleData.assistantId ?? '',
    );

    // 2. Validasi asisten: jadwal tanpa pemilik harus ditolak (fail-closed).
    if (!assignedAssistantId) {
      throw new Error(
        'Jadwal belum memiliki asisten penanggung jawab.',
      );
    }

    if (assignedAssistantId !== effectiveUid) {
      throw new Error(
        'Akses ditolak: Anda bukan asisten penanggung jawab sesi ini.',
      );
    }

    // 3. Validasi transisi status
    if (targetStatus === 'DIBUKA') {
      if (currentStatus === 'SELESAI') {
        throw new Error(
          'Sesi yang telah selesai tidak dapat dibuka kembali.',
        );
      }

      if (currentStatus === 'DIBUKA') {
        throw new Error(
          'Sesi praktikum sudah dibuka.',
        );
      }
    }

    if (targetStatus === 'SELESAI') {
      if (currentStatus === 'BELUM_DIBUKA') {
        throw new Error(
          'Sesi yang belum dibuka tidak dapat langsung diselesaikan.',
        );
      }

      if (currentStatus === 'SELESAI') {
        throw new Error(
          'Sesi praktikum sudah selesai.',
        );
      }
    }

    // 4. Snapshot kebijakan laboratorium saat sesi dibuka
    let policySnapshot: LaboratoryPolicySnapshot | null = null;

    if (targetStatus === 'DIBUKA') {
      const laboratoryId = String(
        scheduleData.laboratoryId ?? '',
      ).trim();

      if (!laboratoryId) {
        throw new Error(
          'Jadwal belum terhubung dengan laboratorium. Hubungkan laboratorium terlebih dahulu.',
        );
      }

      const laboratoryRef = doc(
        db,
        LABORATORIES_COLLECTION,
        laboratoryId,
      );

      // Semua pembacaan transaksi dilakukan sebelum penulisan.
      const laboratorySnap = await transaction.get(
        laboratoryRef,
      );

      if (!laboratorySnap.exists()) {
        throw new Error(
          'Data laboratorium tidak ditemukan.',
        );
      }

      const laboratoryData =
        laboratorySnap.data() as Record<string, unknown>;

      const attendancePolicyRef = doc(
        db,
        APP_SETTINGS_COLLECTION,
        ATTENDANCE_POLICY_DOC_ID,
      );
      const attendancePolicySnap = await transaction.get(attendancePolicyRef);
      const attendancePolicyData = attendancePolicySnap.exists()
        ? attendancePolicySnap.data() as Record<string, unknown>
        : {};

      if (laboratoryData.active === false) {
        throw new Error(
          'Laboratorium sudah diarsipkan dan tidak dapat digunakan untuk sesi baru.',
        );
      }

      const courseId = String(
        laboratoryData.courseId ?? '',
      ).trim();

      const laboratoryCode = String(
        laboratoryData.laboratoryCode ?? '',
      ).trim();

      const name = String(
        laboratoryData.name ?? '',
      ).trim();

      const radius = Number(laboratoryData.radius);

      const gracePeriodMinutes = Number(
        attendancePolicyData.globalGracePeriodMinutes,
      );

      const fineAmount = Number(
        attendancePolicyData.globalFineAmountIdr,
      );

      const latitude = Number(
        laboratoryData.latitude,
      );

      const longitude = Number(
        laboratoryData.longitude,
      );

      // Validasi konfigurasi laboratorium.
      if (
        !courseId ||
        !laboratoryCode ||
        !name ||
        !Number.isFinite(radius) ||
        !Number.isFinite(gracePeriodMinutes) ||
        !Number.isFinite(fineAmount) ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        radius < MIN_RADIUS_METERS ||
        radius > MAX_RADIUS_METERS ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180 ||
        gracePeriodMinutes < 0 ||
        gracePeriodMinutes > MAX_GRACE_PERIOD ||
        fineAmount < MIN_FINE_AMOUNT ||
        !Number.isSafeInteger(gracePeriodMinutes) ||
        !Number.isSafeInteger(fineAmount)
      ) {
        throw new Error(
          `Konfigurasi sesi tidak valid. Aslab harus menyimpan grace period global (0–${MAX_GRACE_PERIOD} menit) dan denda global berupa bilangan bulat positif terlebih dahulu.`,
        );
      }

      // Jadwal baru wajib terhubung ke master kelas yang berada pada course yang sama.
      const classId = String(scheduleData.classId ?? '').trim();
      if (!classId) {
        throw new Error('Jadwal belum terhubung ke master kelas. Perbarui jadwal melalui pilihan kelas resmi.');
      }
      const classRef = doc(db, 'classes', classId);
      const classSnap = await transaction.get(classRef);
      if (!classSnap.exists() || classSnap.data()?.courseId !== courseId) {
        throw new Error('Master kelas tidak ditemukan atau tidak sesuai dengan mata praktikum laboratorium.');
      }

      // Jika jadwal memiliki courseId, pastikan cocok dengan lab.
      const scheduleCourseId = String(
        scheduleData.courseId ?? '',
      ).trim();

      if (
        scheduleCourseId &&
        scheduleCourseId !== courseId
      ) {
        throw new Error(
          'Mata kuliah pada jadwal tidak sesuai dengan laboratorium.',
        );
      }

      // Ambil waktu mulai sesi untuk perhitungan keterlambatan.
      const startAt = resolveScheduleStartAt(scheduleData);

      if (!startAt) {
        throw new Error(
          'Waktu mulai praktikum tidak valid. Periksa tanggal dan waktu jadwal.',
        );
      }

      policySnapshot = {
        laboratoryId,
        courseId,
        laboratoryCode,
        name,
        radius,
        gracePeriodMinutes,
        fineAmount,
        latitude,
        longitude,
        startAt,
      } as LaboratoryPolicySnapshot;
    }

    // 5. Simpan perubahan secara atomik
    const updateData: Record<string, unknown> = {
      status: targetStatus,
      updatedAt: serverTimestamp(),
    };

    if (targetStatus === 'DIBUKA' && policySnapshot) {
      // Persist the resolved startAt as a Firestore Timestamp so the
      // immutable snapshot and the schedule share the same trusted value.
      updateData.startAt = policySnapshot.startAt;
      updateData.policySnapshot = policySnapshot;
      updateData.openedAt = serverTimestamp();
    }

    if (targetStatus === 'SELESAI') {
      updateData.closedAt = serverTimestamp();
    }

    transaction.update(scheduleRef, updateData);

    return {
      success: true,
      message:
        targetStatus === 'DIBUKA'
          ? 'Sesi berhasil dibuka. Snapshot grace period global, denda global, lokasi laboratorium, dan waktu mulai telah disimpan.'
          : 'Sesi berhasil diselesaikan. Presensi telah dinonaktifkan.',
      previousStatus: currentStatus,
      newStatus: targetStatus,
    };
  });
}

/**
 * Berlangganan dokumen jadwal tunggal secara real-time.
 */
export function subscribeToSingleSchedule(
  scheduleId: string,
  onData: (schedule: PracticumSchedule | null) => void,
  onError: (message: string) => void,
): () => void {
  if (!scheduleId?.trim()) {
    onData(null);
    return () => undefined;
  }

  const db = getSafeFirestoreDb();

  if (!db) {
    onData(null);
    onError(
      'Cloud Firestore belum siap. Gunakan Development Build Android/iOS.',
    );
    return () => undefined;
  }

  const scheduleRef = doc(
    db,
    SCHEDULES_COLLECTION,
    scheduleId,
  );

  return onSnapshot(
    scheduleRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }

      const raw =
        snapshot.data() as Record<string, unknown>;
      
      onData({
        id: snapshot.id,
        courseName: String(raw.courseName ?? ''),
        className: String(raw.className ?? ''),
        classId:
          typeof raw.classId === 'string'
            ? raw.classId
            : '',
        room: String(raw.room ?? ''),
        laboratoryId:
          typeof raw.laboratoryId === 'string'
            ? raw.laboratoryId
            : null,
        courseId:
          typeof raw.courseId === 'string'
            ? raw.courseId
            : null,
        date: String(raw.date ?? ''),
        time: String(raw.time ?? ''),
        startAt: raw.startAt ?? null,
        policySnapshot:
          raw.policySnapshot && typeof raw.policySnapshot === 'object'
            ? (raw.policySnapshot as LaboratoryPolicySnapshot)
            : null,
        status:
          (raw.status as SessionStatus) ??
          'BELUM_DIBUKA',
        assistantId: String(raw.assistantId ?? ''),
        assistantName: String(raw.assistantName ?? ''),
        enrolledStudents: Array.isArray(raw.enrolledStudents)
          ? raw.enrolledStudents.filter(
              (uid): uid is string =>
                typeof uid === 'string',
            )
          : [],
        totalStudents: Number(raw.totalStudents ?? 0),
        seriesId:
          typeof raw.seriesId === 'string'
            ? raw.seriesId
            : null,
        sessionNumber:
          typeof raw.sessionNumber === 'number'
            ? raw.sessionNumber
            : null,
        totalSessions:
          typeof raw.totalSessions === 'number'
            ? raw.totalSessions
            : null,
        createdAt: raw.createdAt,
        updatedAt: raw.updatedAt,
      });

    },
    (error) => {
      onError(
        error.message ||
          'Gagal memuat dokumen sesi secara real-time.',
      );
    },
  );
}

export default {
  getActiveAuthUid,
  openPracticumSession,
  closePracticumSession,
  changePracticumSessionStatus,
  subscribeToSingleSchedule,
};
