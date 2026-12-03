/**
 * ============================================================================
 * [ALUR NOTIFIKASI 4/6 — Aturan Trigger, Validasi Penerima, & Routing Navigasi]
 * ============================================================================
 * File ini berisi fungsi murni (pure functions) untuk 3 hal utama:
 * 1. Mengevaluasi 3 kondisi pemicu notifikasi praktikum (Sprint 3):
 *    - Trigger 1 (`evaluateSessionOpenedTrigger`)  : Sesi dibuka (status -> 'DIBUKA')
 *    - Trigger 2 (`evaluateScheduleUpdatedTrigger`): Detail jadwal / daftar peserta berubah
 *    - Trigger 3 (`evaluateLeaveDecisionTrigger`)  : Keputusan izin ('MENUNGGU' -> 'DITERIMA' | 'DITOLAK')
 * 2. Validasi keamanan & kebersihan penerima:
 *    - `isValidNotificationType`         : Validasi tipe notifikasi resmi
 *    - `dedupeRecipientUids`             : Hapus UID duplikat & cegah self-notification ke asisten
 *    - `isNotificationForUser`           : Cegah notifikasi akun A bocor ke akun B di HP yang sama
 *    - `createNotificationDeduplicator`  : Cegah banner ganda akibat retry pengiriman (at-least-once)
 * 3. Menentukan layar tujuan saat notifikasi diketuk (`resolveNotificationNavigation`).
 *
 * -> Eksekusi server-side dari aturan ini: buka `functions/index.js` & `functions/notificationTriggers.js` (Alur 5/6).
 */

import type { UserRole } from '@/data/users';
import type {
  NotificationNavigationTarget,
  NotificationTargetScreen,
  NotificationType,
  PushNotificationPayload,
} from '@/types/notification';

export const VALID_NOTIFICATION_TYPES: readonly NotificationType[] = [
  'SESSION_OPENED',
  'SCHEDULE_UPDATED',
  'LEAVE_APPROVED',
  'LEAVE_REJECTED',
  'FINE_CREATED',
  'PAYMENT_SUCCESS',
  'PAYMENT_FAILED',
  'PAYMENT_ACTION_REQUIRED',
] as const;

export interface ScheduleSnapshotData {
  courseName?: string;
  className?: string;
  room?: string;
  laboratoryId?: string | null;
  date?: string;
  time?: string;
  status?: string;
  assistantId?: string;
  enrolledStudents?: unknown;
}

export interface LeaveRequestSnapshotData {
  scheduleId?: string;
  courseName?: string;
  className?: string;
  studentId?: string;
  studentName?: string;
  status?: string;
  reviewedBy?: string | null;
}

export interface NotificationTriggerDispatch {
  type: NotificationType;
  title: string;
  body: string;
  relatedId: string;
  scheduleId: string;
  recipients: string[];
  changedFields?: string[];
}

/**
 * [VALIDASI 1 — Tipe Notifikasi Resmi]
 * Memastikan string `type` hanya berasal dari daftar konstanta resmi yang dikenali aplikasi.
 */
export function isValidNotificationType(value: unknown): value is NotificationType {
  return (
    typeof value === 'string' &&
    (VALID_NOTIFICATION_TYPES as readonly string[]).includes(value)
  );
}

/**
 * [VALIDASI 2 — Sanitasi Penerima & Pencegahan Self-Notification]
 * Membersihkan daftar UID penerima:
 * 1. Hanya menerima string non-kosong.
 * 2. Menghapus duplikat memakai struktur `Set`.
 * 3. Mengecualikan `excludeUid` (mis. `assistantId`) agar asisten tidak mengirimi notifikasi ke dirinya sendiri.
 */
export function dedupeRecipientUids(
  rawUids: unknown,
  excludeUid?: string | null,
): string[] {
  if (!Array.isArray(rawUids)) {
    return [];
  }

  const excluded = typeof excludeUid === 'string' ? excludeUid.trim() : '';
  const unique = new Set<string>();

  for (const item of rawUids) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (excluded && trimmed === excluded) continue;
    unique.add(trimmed);
  }

  return Array.from(unique);
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function areStringArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, idx) => value === sortedB[idx]);
}

/**
 * [TRIGGER 1 — Pembukaan Sesi Praktikum (`SESSION_OPENED`)]
 * - Hubungan antar-modul: Terpicu saat Asisten menekan "Buka Sesi" pada `SessionControlScreen` / `AssistantHomeScreen`.
 * - Validasi transisi: Hanya jalan jika `nextStatus === 'DIBUKA'` DAN sebelumnya `prevStatus !== 'DIBUKA'`.
 * - Target penerima: Seluruh praktikan terdaftar di `enrolledStudents` (tanpa asisten pengampu).
 */
export function evaluateSessionOpenedTrigger(
  before: ScheduleSnapshotData | null | undefined,
  after: ScheduleSnapshotData | null | undefined,
  scheduleId: string,
): NotificationTriggerDispatch | null {
  if (!after || !scheduleId.trim()) {
    return null;
  }

  const prevStatus = normalizeText(before?.status);
  const nextStatus = normalizeText(after.status);

  if (nextStatus !== 'DIBUKA' || prevStatus === 'DIBUKA') {
    return null;
  }

  const recipients = dedupeRecipientUids(after.enrolledStudents, after.assistantId);
  if (recipients.length === 0) {
    return null;
  }

  const courseName = normalizeText(after.courseName) || 'Praktikum';
  const className = normalizeText(after.className);
  const room = normalizeText(after.room);
  const classSuffix = className ? ` (${className})` : '';
  const roomSuffix = room ? ` di ${room}` : '';

  return {
    type: 'SESSION_OPENED',
    title: `Sesi Presensi Dibuka: ${courseName}`,
    body: `Sesi ${courseName}${classSuffix}${roomSuffix} telah dibuka. Segera lakukan presensi.`,
    relatedId: scheduleId,
    scheduleId,
    recipients,
  };
}

const SCHEDULE_DETAIL_FIELDS: {
  key: keyof Pick<
    ScheduleSnapshotData,
    'courseName' | 'className' | 'room' | 'laboratoryId' | 'date' | 'time'
  >;
  label: string;
}[] = [
  { key: 'courseName', label: 'mata praktikum' },
  { key: 'className', label: 'kelas' },
  { key: 'room', label: 'ruangan' },
  { key: 'laboratoryId', label: 'laboratorium' },
  { key: 'date', label: 'tanggal' },
  { key: 'time', label: 'waktu' },
];

/**
 * [TRIGGER 2 — Perubahan Jadwal Praktikum (`SCHEDULE_UPDATED`)]
 * - Hubungan antar-modul: Terpicu saat Asisten mengedit jadwal atau menambah peserta di `ScheduleScreen`.
 * - Validasi: Hanya membandingkan 6 field detail jadwal & peserta (perubahan status sesi diabaikan agar tidak dobel dengan Trigger 1).
 * - Logika target: Jika HANYA peserta baru yang ditambahkan (`onlyEnrolledChanged`), kirim khusus ke mahasiswa baru saja.
 *   Jika jam/tanggal/ruangan berubah, kirim ke seluruh praktikan terdaftar.
 */
export function evaluateScheduleUpdatedTrigger(
  before: ScheduleSnapshotData | null | undefined,
  after: ScheduleSnapshotData | null | undefined,
  scheduleId: string,
): NotificationTriggerDispatch | null {
  if (!before || !after || !scheduleId.trim()) {
    return null;
  }

  const changedFields: string[] = [];
  const changedLabels: string[] = [];

  for (const field of SCHEDULE_DETAIL_FIELDS) {
    const prevVal = normalizeText(before[field.key]);
    const nextVal = normalizeText(after[field.key]);
    if (prevVal !== nextVal) {
      changedFields.push(field.key);
      changedLabels.push(field.label);
    }
  }

  const prevEnrolled = dedupeRecipientUids(before.enrolledStudents, before.assistantId);
  const nextEnrolled = dedupeRecipientUids(after.enrolledStudents, after.assistantId);
  const enrolledChanged = !areStringArraysEqual(prevEnrolled, nextEnrolled);

  if (enrolledChanged) {
    changedFields.push('enrolledStudents');
  }

  if (changedFields.length === 0) {
    return null;
  }

  // Jika hanya daftar peserta yang berubah, kirim ke praktikan yang baru ditambahkan.
  // Jika detail jadwal (tanggal/waktu/ruangan/dll.) berubah, kirim ke seluruh praktikan terdaftar.
  const onlyEnrolledChanged =
    enrolledChanged && changedFields.length === 1;
  const recipients = onlyEnrolledChanged
    ? nextEnrolled.filter((uid) => !prevEnrolled.includes(uid))
    : nextEnrolled;

  if (recipients.length === 0) {
    return null;
  }

  const courseName = normalizeText(after.courseName) || 'Praktikum';
  const className = normalizeText(after.className);
  const date = normalizeText(after.date);
  const time = normalizeText(after.time);
  const room = normalizeText(after.room);
  const classSuffix = className ? ` (${className})` : '';

  const scheduleSummaryParts = [date, time, room].filter(Boolean);
  const scheduleSummary =
    scheduleSummaryParts.length > 0 ? ` (${scheduleSummaryParts.join(' · ')})` : '';

  const body = onlyEnrolledChanged
    ? `Anda terdaftar pada jadwal ${courseName}${classSuffix}${scheduleSummary}.`
    : `Perubahan ${changedLabels.join(', ')} pada ${courseName}${classSuffix}${scheduleSummary}.`;

  return {
    type: 'SCHEDULE_UPDATED',
    title: `Perubahan Jadwal: ${courseName}`,
    body,
    relatedId: scheduleId,
    scheduleId,
    recipients,
    changedFields,
  };
}

/**
 * [TRIGGER 3 — Keputusan Pengajuan Izin (`LEAVE_APPROVED` / `LEAVE_REJECTED`)]
 * - Hubungan antar-modul: Terpicu saat Asisten menekan Terima/Tolak pada `LeaveApprovalScreen` (Sprint 2).
 * - Validasi transisi: Wajib dari status awal `'MENUNGGU'` menuju `'DITERIMA'` atau `'DITOLAK'` (keputusan 1 kali).
 * - Target penerima: Privat HANYA 1 mahasiswa pemilik pengajuan (`[studentId]`), bukan seluruh kelas.
 */
export function evaluateLeaveDecisionTrigger(
  before: LeaveRequestSnapshotData | null | undefined,
  after: LeaveRequestSnapshotData | null | undefined,
  leaveId: string,
): NotificationTriggerDispatch | null {
  if (!before || !after || !leaveId.trim()) {
    return null;
  }

  const prevStatus = normalizeText(before.status);
  const nextStatus = normalizeText(after.status);

  if (prevStatus !== 'MENUNGGU') {
    return null;
  }

  if (nextStatus !== 'DITERIMA' && nextStatus !== 'DITOLAK') {
    return null;
  }

  const studentId = normalizeText(after.studentId);
  if (!studentId) {
    return null;
  }

  const scheduleId = normalizeText(after.scheduleId) || leaveId;
  const courseName = normalizeText(after.courseName) || 'Praktikum';
  const className = normalizeText(after.className);
  const classSuffix = className ? ` (${className})` : '';
  const isApproved = nextStatus === 'DITERIMA';

  return {
    type: isApproved ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
    title: isApproved ? 'Pengajuan Izin Diterima' : 'Pengajuan Izin Ditolak',
    body: isApproved
      ? `Pengajuan izin Anda untuk ${courseName}${classSuffix} telah DITERIMA oleh asisten.`
      : `Pengajuan izin Anda untuk ${courseName}${classSuffix} DITOLAK oleh asisten.`,
    relatedId: scheduleId,
    scheduleId,
    recipients: [studentId],
  };
}

/**
 * Memverifikasi apakah payload push notification ditujukan untuk pengguna yang sedang aktif.
 * Mencegah notifikasi milik akun lain (pada perangkat yang sama) tampil ke pengguna yang tidak berhak.
 */
export function isNotificationForUser(
  payload: Pick<PushNotificationPayload, 'recipientUid'>,
  activeUid: string | null | undefined,
): boolean {
  const normalizedActive = normalizeText(activeUid);
  if (!normalizedActive) {
    return false;
  }

  const targetUid = normalizeText(payload.recipientUid);
  if (!targetUid) {
    // Jika payload FCM manual (mis. dari Firebase Console test) tidak menyertakan recipientUid,
    // izinkan tampil selama pengguna sedang login.
    return true;
  }

  return targetUid === normalizedActive;
}

/**
 * Menghasilkan kunci deterministik untuk deduplikasi push notification di sisi client (`S4-F04`),
 * karena pengiriman FCM eksternal bersifat at-least-once (bukan exactly-once).
 */
export function getNotificationDedupeKey(
  payload: Pick<
    PushNotificationPayload,
    'id' | 'eventKey' | 'type' | 'relatedId' | 'fineId' | 'paymentId'
  >,
): string {
  const eventKey = normalizeText(payload.eventKey);
  if (eventKey) return `evt:${eventKey}`;

  const id = normalizeText(payload.id);
  if (id) return `id:${id}`;

  return [
    payload.type,
    normalizeText(payload.relatedId),
    normalizeText(payload.fineId),
    normalizeText(payload.paymentId),
  ].join(':');
}

export function createNotificationDeduplicator(maxEntries = 100): {
  shouldProcess: (
    payload: Pick<
      PushNotificationPayload,
      'id' | 'eventKey' | 'type' | 'relatedId' | 'fineId' | 'paymentId'
    >,
  ) => boolean;
  clear: () => void;
} {
  const seenKeys = new Set<string>();

  return {
    shouldProcess(payload) {
      const key = getNotificationDedupeKey(payload);
      if (!key) return true;
      if (seenKeys.has(key)) return false;

      if (seenKeys.size >= maxEntries) {
        const oldestKey = seenKeys.values().next().value;
        if (oldestKey !== undefined) {
          seenKeys.delete(oldestKey);
        }
      }

      seenKeys.add(key);
      return true;
    },
    clear() {
      seenKeys.clear();
    },
  };
}

export interface NotificationNavigationOptions {
  /**
   * Daftar nama layar tambahan yang sudah didaftarkan pada navigator aktif
   * (mis. `['FineList', 'FineDetail', 'PaymentHistory']` setelah route Yuma/Hana terpasang).
   * Mencegah layar kosong bila salah satu route sedang dalam tahap integrasi paralel.
   */
  availableScreens?: readonly NotificationTargetScreen[];
}

/**
 * [DEEP LINKING SERAGAM — Tujuan Navigasi Saat Notifikasi Diketuk]
 * Semua pintu masuk (Foreground, Background, Killed, maupun klik kartu di NotificationScreen)
 * diarahkan ke fungsi ini agar menghasilkan target layar yang konsisten:
 * - `LEAVE_APPROVED` / `LEAVE_REJECTED` (role student) -> layar `'LeaveRequest'`
 * - `SESSION_OPENED` / `SCHEDULE_UPDATED`              -> layar `'SessionDetail'`
 * - Fallback aman                                      -> layar `'Notifications'`
 */
export function resolveNotificationNavigation(
  payload: Pick<
    PushNotificationPayload,
    'type' | 'relatedId' | 'scheduleId' | 'fineId' | 'paymentId'
  >,
  activeRole: UserRole | 'aslab',
  options?: NotificationNavigationOptions,
): NotificationNavigationTarget {
  const fineId = normalizeText(payload.fineId);
  const paymentId = normalizeText(payload.paymentId);
  const scheduleId = normalizeText(payload.scheduleId);
  const relatedId = normalizeText(payload.relatedId);
  const targetScheduleId =
    scheduleId ||
    (payload.type === 'FINE_CREATED' ||
    payload.type === 'PAYMENT_SUCCESS' ||
    payload.type === 'PAYMENT_FAILED' ||
    payload.type === 'PAYMENT_ACTION_REQUIRED'
      ? ''
      : relatedId);
  const effectiveFineId =
    fineId ||
    (payload.type === 'FINE_CREATED' ||
    payload.type === 'PAYMENT_SUCCESS' ||
    payload.type === 'PAYMENT_FAILED' ||
    payload.type === 'PAYMENT_ACTION_REQUIRED'
      ? relatedId
      : '');

  const available = options?.availableScreens ?? [];
  const hasScreen = (name: NotificationTargetScreen) => available.includes(name);

  if (
    (payload.type === 'FINE_CREATED' || payload.type === 'PAYMENT_ACTION_REQUIRED') &&
    activeRole === 'student'
  ) {
    const params = {
      ...(targetScheduleId ? { scheduleId: targetScheduleId } : {}),
      ...(effectiveFineId ? { fineId: effectiveFineId } : {}),
      ...(paymentId ? { paymentId } : {}),
    };

    if (effectiveFineId && hasScreen('FineDetail')) {
      return { screen: 'FineDetail', params };
    }
    if (hasScreen('FineList')) {
      return { screen: 'FineList', params };
    }
    if (targetScheduleId) {
      return { screen: 'SessionDetail', params };
    }
    return { screen: 'Notifications', params };
  }

  if (
    (payload.type === 'PAYMENT_SUCCESS' || payload.type === 'PAYMENT_FAILED') &&
    activeRole === 'student'
  ) {
    const params = {
      ...(targetScheduleId ? { scheduleId: targetScheduleId } : {}),
      ...(effectiveFineId ? { fineId: effectiveFineId } : {}),
      ...(paymentId ? { paymentId } : {}),
    };

    if (hasScreen('PaymentHistory')) {
      return { screen: 'PaymentHistory', params };
    }
    if (effectiveFineId && hasScreen('FineDetail')) {
      return { screen: 'FineDetail', params };
    }
    if (hasScreen('FineList')) {
      return { screen: 'FineList', params };
    }
    if (targetScheduleId) {
      return { screen: 'SessionDetail', params };
    }
    return { screen: 'Notifications', params };
  }

  if (
    (payload.type === 'LEAVE_APPROVED' || payload.type === 'LEAVE_REJECTED') &&
    activeRole === 'student' &&
    targetScheduleId
  ) {
    return {
      screen: 'LeaveRequest',
      params: { scheduleId: targetScheduleId },
    };
  }

  if (
    (payload.type === 'SESSION_OPENED' || payload.type === 'SCHEDULE_UPDATED') &&
    targetScheduleId
  ) {
    return {
      screen: 'SessionDetail',
      params: { scheduleId: targetScheduleId },
    };
  }

  return { screen: 'Notifications' };
}
