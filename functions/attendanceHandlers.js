
const admin = require('firebase-admin');
const { Timestamp } = require('firebase-admin/firestore');

const db = () => admin.firestore();

const MAX_GPS_ACCURACY = 150;
const MAX_GRACE_PERIOD = 180;
const MIN_FINE_AMOUNT = 1;
const MIN_LAB_RADIUS_METERS = 5;
const MAX_LAB_RADIUS_METERS = 5_000;

class AttendanceError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const rad = (v) => (v * Math.PI) / 180;

  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) *
      Math.cos(rad(lat2)) *
      Math.sin(dLon / 2) ** 2;

  return 2 * R * Math.atan2(
    Math.sqrt(a),
    Math.sqrt(1 - a),
  );
}

/**
 * Mengubah berbagai format waktu menjadi milliseconds.
 * Mendukung:
 * - Firestore Timestamp
 * - JavaScript Date
 * - Unix milliseconds
 * - ISO date string
 */
function getMillis(value) {
  if (value && typeof value.toMillis === 'function') {
    return value.toMillis();
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const normalized = value.trim();

    // Format jam saja tidak cukup untuk menentukan tanggal.
    if (/^\d{1,2}:\d{2}$/.test(normalized)) {
      return NaN;
    }

    const parsed = Date.parse(normalized);

    return Number.isFinite(parsed) ? parsed : NaN;
  }

  return NaN;
}

/**
 * Mendapatkan waktu mulai sesi.
 *
 * Prioritas:
 * 1. policySnapshot.startAt
 * 2. schedule.startAt
 * 3. policySnapshot.startTime
 * 4. schedule.startTime
 * 5. schedule.date + schedule.time
 *
 * Format waktu fallback menggunakan WIB (UTC+7).
 */
function resolveStartAtMillis(policy, schedule) {
  const candidates = [
    policy.startAt,
    schedule.startAt,
    policy.startTime,
    schedule.startTime,
  ];

  for (const candidate of candidates) {
    const millis = getMillis(candidate);

    if (Number.isFinite(millis)) {
      return millis;
    }
  }

  const date = String(schedule.date || '').trim();
  const time = String(
    schedule.time || schedule.startTime || '',
  ).trim();

  const startTime = time.split('-')[0].trim();

  if (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    /^\d{1,2}:\d{2}$/.test(startTime)
  ) {
    const normalizedTime = startTime
      .split(':')
      .map((part) => part.padStart(2, '0'))
      .join(':');

    const millis = Date.parse(
      `${date}T${normalizedTime}:00+07:00`,
    );

    if (Number.isFinite(millis)) {
      return millis;
    }
  }

  return NaN;
}

function normalizeRole(value) {
  return String(value || '').trim().toLowerCase();
}

async function submitAttendanceHandler(req, res) {
  try {
    if (req.method !== 'POST') {
      throw new AttendanceError(
        405,
        'METHOD_NOT_ALLOWED',
        'Gunakan POST.',
      );
    }

    // 1. FIREBASE AUTHENTICATION

    const authorization =
      req.headers.authorization ||
      req.headers.Authorization ||
      '';

    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1].trim() : '';

    if (!token) {
      throw new AttendanceError(
        401,
        'UNAUTHENTICATED',
        'Firebase ID Token diperlukan.',
      );
    }

    let decoded;

    try {
      decoded = await admin.auth().verifyIdToken(token);
    } catch (error) {
      console.error('[Attendance] TOKEN VERIFICATION ERROR:', {
        code: error.code,
        message: error.message,
        projectId: admin.app().options.projectId,
      });

      throw new AttendanceError(
        401,
        'INVALID_TOKEN',
        'Token autentikasi tidak valid atau sudah kedaluwarsa.',
      );
    }

    const uid = decoded.uid;

    // 2. VALIDASI INPUT

    const { scheduleId, locationValidation } = req.body || {};

    if (
      typeof scheduleId !== 'string' ||
      !scheduleId.trim()
    ) {
      throw new AttendanceError(
        400,
        'INVALID_SCHEDULE',
        'ID jadwal tidak valid.',
      );
    }

    const normalizedScheduleId = scheduleId.trim();

    const location = locationValidation || {};

    const latitude = Number(location.latitude);
    const longitude = Number(location.longitude);
    const accuracy = Number(location.accuracy);

    if (
      location.latitude === undefined ||
      location.longitude === undefined ||
      location.accuracy === undefined ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(accuracy) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180 ||
      accuracy <= 0 ||
      accuracy > MAX_GPS_ACCURACY
    ) {
      throw new AttendanceError(
        400,
        'INVALID_LOCATION',
        `Data lokasi tidak valid. Akurasi GPS maksimal ${MAX_GPS_ACCURACY} meter.`,
      );
    }

    // 3. FIRESTORE REFERENCES

    const firestore = db();

    const scheduleRef = firestore
      .collection('schedules')
      .doc(normalizedScheduleId);

    const attendanceId = `${normalizedScheduleId}_${uid}`;

    const attendanceRef = firestore
      .collection('attendances')
      .doc(attendanceId);

    const fineRef = firestore
      .collection('fines')
      .doc(attendanceId);

    const leaveRef = firestore
      .collection('leave_requests')
      .doc(attendanceId);

    const studentRef = firestore
      .collection('users')
      .doc(uid);

    // 4. SERVER TIMESTAMP

    const nowMs = Date.now();

    const nowTimestamp =
      Timestamp.fromMillis(nowMs);

    // 5. TRANSACTION

    const result = await firestore.runTransaction(
      async (transaction) => {
        // Seluruh pembacaan dilakukan sebelum penulisan.
        const scheduleSnap =
          await transaction.get(scheduleRef);

        if (!scheduleSnap.exists) {
          throw new AttendanceError(
            404,
            'SCHEDULE_NOT_FOUND',
            'Jadwal tidak ditemukan.',
          );
        }

        const schedule = scheduleSnap.data() || {};

        const attendanceSnap =
          await transaction.get(attendanceRef);

        const leaveSnap =
          await transaction.get(leaveRef);

        const fineSnap =
          await transaction.get(fineRef);

        const studentSnap =
          await transaction.get(studentRef);


        // 6. VALIDASI ROLE MAHASISWA


        if (!studentSnap.exists) {
          throw new AttendanceError(
            404,
            'STUDENT_NOT_FOUND',
            'Data mahasiswa tidak ditemukan.',
          );
        }

        const student = studentSnap.data() || {};

        const role = normalizeRole(student.role);

        if (role !== 'student') {
          throw new AttendanceError(
            403,
            'STUDENT_ACCESS_DENIED',
            'Hanya akun praktikan yang dapat melakukan presensi.',
          );
        }


        // 7. VALIDASI SESI


        if (schedule.status !== 'DIBUKA') {
          throw new AttendanceError(
            409,
            'SESSION_NOT_OPEN',
            'Sesi praktikum tidak sedang dibuka.',
          );
        }

        if (
          !Array.isArray(schedule.enrolledStudents) ||
          !schedule.enrolledStudents.includes(uid)
        ) {
          throw new AttendanceError(
            403,
            'NOT_ENROLLED',
            'Anda bukan peserta sesi ini.',
          );
        }

        if (attendanceSnap.exists) {
          throw new AttendanceError(
            409,
            'ALREADY_ATTENDED',
            'Anda sudah melakukan presensi.',
          );
        }

        if (
          leaveSnap.exists &&
          leaveSnap.data().status === 'DITERIMA'
        ) {
          throw new AttendanceError(
            409,
            'LEAVE_APPROVED',
            'Izin Anda sudah disetujui.',
          );
        }


        // 8. VALIDASI POLICY SNAPSHOT


        const policy = schedule.policySnapshot;

        if (!policy || typeof policy !== 'object') {
          throw new AttendanceError(
            500,
            'POLICY_MISSING',
            'Snapshot kebijakan sesi tidak tersedia.',
          );
        }

        const startMs = resolveStartAtMillis(
          policy,
          schedule,
        );

        const grace = Number(
          policy.gracePeriodMinutes,
        );

        const fineAmount = Number(
          policy.fineAmount,
        );

        if (
          !Number.isFinite(startMs) ||
          !Number.isInteger(grace) ||
          grace < 0 ||
          grace > MAX_GRACE_PERIOD ||
          !Number.isSafeInteger(fineAmount) ||
          fineAmount < MIN_FINE_AMOUNT
        ) {
          throw new AttendanceError(
            500,
            'INVALID_POLICY',
            'Kebijakan presensi tidak valid. Periksa startAt, gracePeriodMinutes global, dan fineAmount global.',
          );
        }

        const cutoffMs =
          startMs + grace * 60 * 1000;

        const isLate = nowMs > cutoffMs;


        // 9. VALIDASI LABORATORIUM


        const laboratoryId = String(
          schedule.laboratoryId || '',
        ).trim();

        if (!laboratoryId) {
          throw new AttendanceError(
            500,
            'LAB_NOT_FOUND',
            'Laboratorium sesi tidak ditentukan.',
          );
        }

        const laboratoryRef = firestore
          .collection('laboratories')
          .doc(laboratoryId);

        const laboratorySnap =
          await transaction.get(laboratoryRef);

        if (!laboratorySnap.exists) {
          throw new AttendanceError(
            404,
            'LAB_NOT_FOUND',
            'Data laboratorium tidak ditemukan.',
          );
        }

        const laboratory = laboratorySnap.data() || {};

        // Snapshot dibuat ketika sesi dibuka dan tidak boleh berpindah
        // ke laboratorium atau mata kuliah lain.
        const snapshotLaboratoryId = String(
          policy.laboratoryId || '',
        ).trim();
        const snapshotCourseId = String(
          policy.courseId || '',
        ).trim();
        const snapshotLaboratoryCode = String(
          policy.laboratoryCode || '',
        ).trim();
        const scheduleCourseId = String(
          schedule.courseId || '',
        ).trim();

        if (
          snapshotLaboratoryId !== laboratoryId ||
          !snapshotCourseId ||
          !snapshotLaboratoryCode ||
          (laboratory.courseId &&
            snapshotCourseId !== String(laboratory.courseId).trim()) ||
          (laboratory.laboratoryCode &&
            snapshotLaboratoryCode !== String(laboratory.laboratoryCode).trim()) ||
          (scheduleCourseId && scheduleCourseId !== snapshotCourseId)
        ) {
          throw new AttendanceError(
            409,
            'POLICY_LABORATORY_MISMATCH',
            'Snapshot kebijakan tidak sesuai dengan laboratorium atau mata kuliah pada jadwal.',
          );
        }

        const snapshotName = String(policy.name || '').trim();
        const snapshotRadius = Number(policy.radius);
        const snapshotLatitude = Number(policy.latitude);
        const snapshotLongitude = Number(policy.longitude);

        if (
          !snapshotName ||
          !Number.isFinite(snapshotRadius) ||
          snapshotRadius < MIN_LAB_RADIUS_METERS ||
          snapshotRadius > MAX_LAB_RADIUS_METERS ||
          !Number.isFinite(snapshotLatitude) ||
          snapshotLatitude < -90 ||
          snapshotLatitude > 90 ||
          !Number.isFinite(snapshotLongitude) ||
          snapshotLongitude < -180 ||
          snapshotLongitude > 180
        ) {
          throw new AttendanceError(
            500,
            'INVALID_POLICY_LOCATION',
            'Koordinat, radius, atau identitas laboratorium pada snapshot tidak valid.',
          );
        }

        // Prioritaskan snapshot agar kebijakan sesi
        // tidak berubah akibat perubahan master lab.
        const labLat = snapshotLatitude;
        const labLon = snapshotLongitude;
        const radius = snapshotRadius;

        if (
          !Number.isFinite(labLat) ||
          !Number.isFinite(labLon) ||
          !Number.isFinite(radius) ||
          labLat < -90 ||
          labLat > 90 ||
          labLon < -180 ||
          labLon > 180 ||
          radius <= 0
        ) {
          throw new AttendanceError(
            500,
            'INVALID_LAB_LOCATION',
            'Koordinat atau radius laboratorium tidak valid.',
          );
        }


        // 10. VALIDASI JARAK GPS


        const distance = haversineDistance(
          labLat,
          labLon,
          latitude,
          longitude,
        );

        if (distance > radius) {
          throw new AttendanceError(
            403,
            'OUTSIDE_RADIUS',
            `Lokasi berada di luar radius laboratorium. Jarak ${Math.round(distance)} meter, radius ${radius} meter.`,
          );
        }

        if (fineSnap.exists && isLate) {
          throw new AttendanceError(
            409,
            'FINE_ALREADY_EXISTS',
            'Tagihan untuk sesi ini sudah tercatat.',
          );
        }


        // 11. DATA PRESENSI


        const studentName =
          student.name ||
          student.displayName ||
          '';

        const nim = student.nim || '';

        const attendanceData = {
          scheduleId: normalizedScheduleId,
          studentId: uid,
          studentName,
          nim,
          laboratoryId,
          courseId: schedule.courseId || null,
          classId: schedule.classId || null,

          status: 'Hadir',

          punctuality: isLate
            ? 'LATE'
            : 'ON_TIME',

          timestamp: nowTimestamp,

          date: new Date(nowMs).toISOString(),

          startAt: Timestamp.fromMillis(
            startMs,
          ),

          cutoffAt: Timestamp.fromMillis(
            cutoffMs,
          ),

          locationValidation: {
            latitude,
            longitude,
            accuracy,
            distanceMeters: Math.round(distance),
            radiusMeters: radius,
            validatedAt: nowTimestamp,
          },

          createdAt: nowTimestamp,
        };

        transaction.create(
          attendanceRef,
          attendanceData,
        );


        // 12. PEMBUATAN DENDA OTOMATIS


        if (isLate) {
          transaction.create(fineRef, {
            attendanceId,
            scheduleId: normalizedScheduleId,

            studentId: uid,
            studentName,
            nim,

            laboratoryId,
            laboratoryName:
              policy.name ||
              laboratory.name ||
              '',

            courseId: schedule.courseId || null,
            classId: schedule.classId || null,
            courseName: schedule.courseName || '',
            className: schedule.className || '',
            sessionDate: schedule.date || '',
            sessionTime: schedule.time || '',

            amount: fineAmount,
            currency: 'IDR',

            status: 'unpaid',

            gracePeriodMinutes: grace,
            fineAmount,

            startAt: Timestamp.fromMillis(
              startMs,
            ),

            cutoffAt: Timestamp.fromMillis(
              cutoffMs,
            ),

            attendanceAt: nowTimestamp,

            punctuality: 'LATE',

            createdAt: nowTimestamp,
            paidAt: null,
            paidPaymentId: null,
          });
        }


        // 13. RESPONSE


        return {
          attendanceId,

          punctuality: isLate
            ? 'LATE'
            : 'ON_TIME',

          fineCreated: isLate,

          fineAmount: isLate
            ? fineAmount
            : 0,

          timestamp: nowTimestamp.toDate().toISOString(),

          message: isLate
            ? `Presensi berhasil. Anda terlambat dan dikenakan denda Rp${fineAmount.toLocaleString('id-ID')}.`
            : 'Presensi berhasil. Anda hadir tepat waktu.',
        };
      },
    );

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    const status = error.status || 500;

    console.error('[Attendance] Submission failed:', {
      code: error.code || 'INTERNAL_ERROR',
      message: error.message,
    });

    return res.status(status).json({
      success: false,
      code: error.code || 'INTERNAL_ERROR',
      message: error.status
        ? error.message
        : 'Terjadi kesalahan pada server.',
    });
  }
}

module.exports = {
  submitAttendanceHandler,
  haversineDistance,
  getMillis,
  resolveStartAtMillis,
};
