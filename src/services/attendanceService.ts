
/**
 * Lintang — Attendance Service
 * Sprint 4: Backend Attendance API Integration
 *
 * Presensi:
 * - Backend Firebase Cloud Functions attendanceApi.
 * - Firebase ID Token authentication.
 * - Validasi GPS dilakukan ulang oleh server.
 * - UID mahasiswa diambil dari Firebase Auth.
 * - Pencegahan presensi ganda melalui Firestore Transaction backend.
 * - Keterlambatan dan pembuatan denda ditangani backend.
 *
 * Real-time:
 * - Rekap presensi sesi.
 * - Status presensi mahasiswa.
 * - Riwayat presensi mahasiswa.
 */

import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Timestamp,
} from '@react-native-firebase/firestore';

import {
  getSafeFirebaseAuth,
  getSafeFirestoreDb,
} from '@/services/firebaseClient';
import { ATTENDANCE_API_URL as PRODUCTION_ATTENDANCE_API_URL } from '@/services/firebaseEndpoints';

import type {
  AttendanceLocationValidation,
  AttendanceRecordItem,
  AttendanceStats,
} from '@/types/attendance';

const ATTENDANCES_COLLECTION = 'attendances';

const ATTENDANCE_API_URL = PRODUCTION_ATTENDANCE_API_URL;

export interface SubmitAttendanceInput {
  scheduleId: string;
  studentId: string;
  studentName: string;
  nim?: string;
  locationValidation?: AttendanceLocationValidation;
}

export interface SubmitAttendanceResponse {
  success: boolean;
  message: string;
  timestamp: string;
  attendanceId: string;
  punctuality?: 'LATE' | 'ON_TIME';
  fineCreated?: boolean;
  fineAmount?: number;
}

interface AttendanceApiResponse {
  success?: boolean;
  code?: string;
  message?: string;
  timestamp?: string;
  punctuality?: 'LATE' | 'ON_TIME';
  fineCreated?: boolean;
  fineAmount?: number;
}

/**
 * Format tanggal Indonesia: "16 Nov 2026"
 */
export function formatIndonesianDate(
  d: Date = new Date(),
): string {
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];

  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Format jam Indonesia: "10:15:30 WIB"
 */
export function formatIndonesianTime(
  d: Date = new Date(),
): string {
  const formatter = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  return `${formatter.format(d)} WIB`;
}

/**
 * Konversi Firestore Timestamp atau ISO string
 * ke string format waktu Indonesia.
 */
export function parseFirestoreTimestampToString(
  rawTs: unknown,
  fallbackDate?: string,
): { timeStr: string; dateStr: string } {
  let dateObj: Date | null = null;

  if (
    rawTs &&
    typeof (rawTs as Timestamp).toDate === 'function'
  ) {
    dateObj = (rawTs as Timestamp).toDate();
  } else if (rawTs instanceof Date) {
    dateObj = rawTs;
  } else if (typeof rawTs === 'string') {
    const parsed = new Date(rawTs);

    if (Number.isFinite(parsed.getTime())) {
      dateObj = parsed;
    }
  }

  if (dateObj && Number.isFinite(dateObj.getTime())) {
    return {
      timeStr: formatIndonesianTime(dateObj),
      dateStr: formatIndonesianDate(dateObj),
    };
  }

  return {
    timeStr: '-',
    dateStr: fallbackDate || '-',
  };
}

/**
 * Memeriksa apakah studentId merupakan ID dummy yang dilarang.
 */
export function isDummyStudentId(id?: string): boolean {
  if (!id) return true;

  return /^(stu-\d+|ast-\d+|demo-|dummy-)/i.test(
    id.trim(),
  );
}

/**
 * SUBMIT PRESENSI PRAKTIKAN
 *
 * Proses:
 * 1. Validasi jadwal.
 * 2. Validasi Firebase Authentication.
 * 3. Ambil Firebase ID Token.
 * 4. Validasi koordinat GPS.
 * 5. Kirim permintaan ke backend attendanceApi.
 * 6. Terima hasil presensi dan informasi denda.
 *
 * Identitas mahasiswa tidak dipercaya dari client.
 * Backend mengambil UID dan profil mahasiswa sendiri.
 */
export async function submitPracticumAttendance(
  input: SubmitAttendanceInput,
): Promise<SubmitAttendanceResponse> {
  const {
    scheduleId,
    locationValidation,
  } = input;

  if (!scheduleId?.trim()) {
    throw new Error('ID jadwal praktikum tidak valid.');
  }

  if (!ATTENDANCE_API_URL) {
    throw new Error(
      'API Attendance belum dikonfigurasi. Periksa EXPO_PUBLIC_ATTENDANCE_API_URL.',
    );
  }

  // 1. Firebase Authentication
  const auth = getSafeFirebaseAuth();
  const user = auth?.currentUser;

  if (!user) {
    throw new Error(
      'Autentikasi diperlukan. Silakan login kembali.',
    );
  }

  const effectiveStudentId = user.uid;

  if (isDummyStudentId(effectiveStudentId)) {
    throw new Error(
      'UID Firebase tidak valid untuk melakukan presensi.',
    );
  }

  // 2. Validasi lokasi
  if (!locationValidation) {
    throw new Error(
      'Lokasi perangkat diperlukan untuk melakukan presensi.',
    );
  }

  if (!locationValidation.isWithinRadius) {
    throw new Error(
      'Presensi ditolak: Posisi perangkat berada di luar radius laboratorium.',
    );
  }

  const latitude = Number(locationValidation.latitude);
  const longitude = Number(locationValidation.longitude);
  const accuracy = Number(locationValidation.accuracy);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(accuracy) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    accuracy <= 0
  ) {
    throw new Error(
      'Koordinat atau akurasi GPS tidak valid.',
    );
  }

  // 3. Ambil Firebase ID Token
  const token = await user.getIdToken();

  if (!token) {
    throw new Error(
      'Firebase ID Token tidak tersedia. Silakan login kembali.',
    );
  }

  // 4. Kirim ke backend
  const response = await fetch(ATTENDANCE_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      scheduleId,
      locationValidation: {
        latitude,
        longitude,
        accuracy,
      },
    }),
  });

  // 5. Baca respons server
  const body = await response
    .json()
    .catch(() => null) as AttendanceApiResponse | null;

  if (!response.ok || !body?.success) {
    throw new Error(
      body?.message ||
      `Presensi gagal diproses oleh server (${response.status}).`,
    );
  }

  // 6. Bentuk respons untuk frontend
  const serverTimestamp =
    body.timestamp &&
    Number.isFinite(Date.parse(body.timestamp))
      ? new Date(body.timestamp)
      : new Date();

  return {
    success: true,
    message:
      body.message || 'Presensi berhasil dicatat.',
    timestamp: formatIndonesianTime(serverTimestamp),
    attendanceId: `${scheduleId}_${effectiveStudentId}`,
    punctuality: body.punctuality,
    fineCreated: body.fineCreated ?? false,
    fineAmount: body.fineAmount ?? 0,
  };
}

/**
 * Berlangganan daftar presensi real-time untuk satu sesi.
 * Digunakan asisten praktikum.
 */
export function subscribeToScheduleAttendances(
  scheduleId: string,
  onData: (attendances: AttendanceRecordItem[]) => void,
  onError: (message: string) => void,
): () => void {
  if (!scheduleId?.trim()) {
    onData([]);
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

  const attendancesQuery = query(
    collection(db, ATTENDANCES_COLLECTION),
    where('scheduleId', '==', scheduleId),
  );

  return onSnapshot(
    attendancesQuery,
    snapshot => {
      const records: AttendanceRecordItem[] =
        snapshot.docs.map(itemDoc => {
          const raw = itemDoc.data() as Record<string, unknown>;

          const { timeStr, dateStr } =
            parseFirestoreTimestampToString(
              raw.timestamp,
              String(raw.date ?? ''),
            );

          return {
            id: itemDoc.id,
            scheduleId: String(raw.scheduleId ?? ''),
            studentId: String(raw.studentId ?? ''),
            studentName: String(raw.studentName ?? 'Mahasiswa'),
            nim: String(raw.nim ?? '-'),
            timestamp: timeStr,
            date: dateStr,
            status:
              (raw.status as 'Hadir' | 'Izin' | 'Alfa') ||
              'Hadir',
            rawTimestamp: (raw.timestamp as Timestamp) || null,
          };
        });

      // Urutkan berdasarkan waktu kehadiran terbaru.
      records.sort((a, b) => {
        const timeA = a.rawTimestamp?.toMillis?.() ?? 0;
        const timeB = b.rawTimestamp?.toMillis?.() ?? 0;

        return timeB - timeA;
      });

      onData(records);
    },
    error => {
      onError(
        error.message ||
        'Gagal memuat rekap presensi dari Firestore.',
      );
    },
  );
}

/**
 * Berlangganan status presensi satu praktikan
 * pada satu sesi tertentu.
 */
export function subscribeToStudentAttendanceForSchedule(
  scheduleId: string,
  studentId: string,
  onData: (attendance: AttendanceRecordItem | null) => void,
  onError: (message: string) => void,
): () => void {
  if (!scheduleId?.trim() || !studentId?.trim()) {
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

  const attendanceDocId = `${scheduleId}_${studentId}`;

  const attendanceDocRef = doc(
    db,
    ATTENDANCES_COLLECTION,
    attendanceDocId,
  );

  return onSnapshot(
    attendanceDocRef,
    snapshot => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }

      const raw = snapshot.data() as Record<string, unknown>;

      const { timeStr, dateStr } =
        parseFirestoreTimestampToString(
          raw.timestamp,
          String(raw.date ?? ''),
        );

      onData({
        id: snapshot.id,
        scheduleId: String(raw.scheduleId ?? ''),
        studentId: String(raw.studentId ?? ''),
        studentName: String(raw.studentName ?? ''),
        nim: String(raw.nim ?? '-'),
        timestamp: timeStr,
        date: dateStr,
        status:
          (raw.status as 'Hadir' | 'Izin' | 'Alfa') ||
          'Hadir',
        rawTimestamp: (raw.timestamp as Timestamp) || null,
      });
    },
    error => {
      onError(
        error.message ||
        'Gagal memeriksa status presensi mahasiswa.',
      );
    },
  );
}

/**
 * Berlangganan riwayat kehadiran praktikan secara real-time.
 * Filter query: where('studentId', '==', studentUid).
 */
export function subscribeToStudentHistory(
  studentUid: string,
  onData: (records: AttendanceRecordItem[]) => void,
  onError: (message: string) => void,
): () => void {
  if (!studentUid?.trim()) {
    onData([]);
    onError(
      'UID praktikan tidak tersedia. Silakan login kembali.',
    );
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

  const historyQuery = query(
    collection(db, ATTENDANCES_COLLECTION),
    where('studentId', '==', studentUid),
  );

  return onSnapshot(
    historyQuery,
    snapshot => {
      const records: AttendanceRecordItem[] =
        snapshot.docs.map(itemDoc => {
          const raw = itemDoc.data() as Record<string, unknown>;

          const { timeStr, dateStr } =
            parseFirestoreTimestampToString(
              raw.timestamp,
              String(raw.date ?? ''),
            );

          return {
            id: itemDoc.id,
            scheduleId: String(raw.scheduleId ?? ''),
            studentId: String(raw.studentId ?? ''),
            studentName: String(raw.studentName ?? ''),
            nim: String(raw.nim ?? '-'),
            timestamp: timeStr,
            date: dateStr,
            status:
              (raw.status as 'Hadir' | 'Izin' | 'Alfa') ||
              'Hadir',
            rawTimestamp: (raw.timestamp as Timestamp) || null,
          };
        });

      // Urutkan dari yang terbaru ke terlama.
      records.sort((a, b) => {
        const timeA = a.rawTimestamp?.toMillis?.() ?? 0;
        const timeB = b.rawTimestamp?.toMillis?.() ?? 0;

        return timeB - timeA;
      });

      onData(records);
    },
    error => {
      onError(
        error.message ||
        'Gagal memuat riwayat presensi praktikan.',
      );
    },
  );
}

/**
 * Menghitung metrik kehadiran sesi berdasarkan
 * data Firestore aktual.
 *
 * Menghindari fallback angka dummy.
 * Membedakan status Hadir dan Izin.
 */
export function calculateAttendanceStats(
  totalRegistered: number,
  attendances: AttendanceRecordItem[],
): AttendanceStats {
  const registered = Math.max(0, totalRegistered || 0);

  const hadirCount = attendances.filter(
    a => a.status === 'Hadir',
  ).length;

  const izinCount = attendances.filter(
    a => a.status === 'Izin',
  ).length;

  const alfaCount = Math.max(
    0,
    registered - hadirCount - izinCount,
  );

  const attendancePercentage =
    registered > 0
      ? Math.round((hadirCount / registered) * 100)
      : 0;

  return {
    totalRegistered: registered,
    hadirCount,
    izinCount,
    alfaCount,
    attendancePercentage,
  };
}
