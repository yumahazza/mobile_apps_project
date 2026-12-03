
/**
 * Hana — Aslab Dashboard Handlers (Sprint 4)
 * Mencakup Task: Dashboard Aslab dan Scoped Laboratory Listing.
 *
 * Prinsip Keamanan & Konsistensi:
 * 1. UID pengguna SELALU berasal dari verifikasi Firebase ID Token.
 * 2. Akses dashboard hanya diberikan kepada role `aslab`.
 * 3. Scope mata kuliah SELALU diverifikasi melalui users/{uid}.courseIds.
 * 4. Data laboratorium hanya diambil dari courseId yang diizinkan.
 * 5. Praktikan aktif dihitung berdasarkan laboratory_memberships.
 * 6. Jadwal dihubungkan dengan laboratorium melalui laboratoryId.
 *    Jadwal legacy tanpa laboratoryId menggunakan pencocokan nama ruangan.
 * 7. Status sesi mengikuti dokumen schedules di Firestore.
 * 8. Ringkasan keuangan bersumber dari fines, bukan nominal buatan client.
 * 9. Tagihan waived tidak dihitung sebagai lunas maupun outstanding.
 * 10. Seluruh endpoint menggunakan Firebase Admin SDK di server.
 */

const admin = require('firebase-admin');

const USERS_COLLECTION = 'users';
const LABORATORY_COLLECTION = 'laboratories';
const MEMBERSHIP_COLLECTION = 'laboratory_memberships';
const SCHEDULE_COLLECTION = 'schedules';
const FINE_COLLECTION = 'fines';


class DashboardError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeName(value) {
  return normalizeText(value)
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function timestampToIso(value) {
  if (!value) return null;

  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);

    return Number.isNaN(parsed.getTime())
      ? null
      : parsed.toISOString();
  }

  return null;
}

function timestampToMillis(value) {
  const iso = timestampToIso(value);
  return iso ? Date.parse(iso) : null;
}

function parseDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    normalizeText(value),
  );

  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function getPeriodRange(period, dateValue) {
  const selectedDate = parseDateKey(dateValue);

  if (!selectedDate) {
    throw new DashboardError(
      400,
      'INVALID_DATE',
      'Tanggal harus berformat YYYY-MM-DD dan valid.',
    );
  }

  const start = new Date(selectedDate);
  const end = new Date(selectedDate);

  if (period === 'day') {
    end.setUTCDate(end.getUTCDate() + 1);
  } else if (period === 'week') {
    const mondayOffset = (start.getUTCDay() + 6) % 7;

    start.setUTCDate(start.getUTCDate() - mondayOffset);

    end.setTime(start.getTime());
    end.setUTCDate(end.getUTCDate() + 7);
  } else if (period === 'month') {
    start.setUTCDate(1);
    end.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + 1);
  } else {
    throw new DashboardError(
      400,
      'INVALID_PERIOD',
      'Periode harus day, week, atau month.',
    );
  }

  // Selaraskan batas timestamp periode dengan hari kalender WIB (UTC+7),
  // sehingga pembayaran pukul 00:00-06:59 WIB tetap masuk hari yang sama.
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

  return {
    startDate: dateKey(start),
    endDate: dateKey(end),
    startMs: start.getTime() - WIB_OFFSET_MS,
    endMs: end.getTime() - WIB_OFFSET_MS,
  };
}

function isWithinPeriod(date, range) {
  return (
    typeof date === 'string' &&
    date >= range.startDate &&
    date < range.endDate
  );
}

function isTimestampWithinPeriod(value, range) {
  const millis = timestampToMillis(value);

  return (
    millis !== null &&
    millis >= range.startMs &&
    millis < range.endMs
  );
}

/**
 * Verifikasi Firebase ID Token dan scope Aslab.
 */
async function verifyAslabIdentity(req, deps) {
  const { auth, db } = deps;
  const header = normalizeText(req.headers?.authorization || req.headers?.Authorization);
  if (!/^Bearer\s+/i.test(header)) throw new DashboardError(401, 'UNAUTHENTICATED', 'Firebase ID Token diperlukan.');
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) throw new DashboardError(401, 'UNAUTHENTICATED', 'Token autentikasi kosong.');
  let decoded;
  try { decoded = await auth.verifyIdToken(token); }
  catch { throw new DashboardError(401, 'INVALID_TOKEN', 'Token Firebase tidak valid atau kedaluwarsa.'); }
  const uid = normalizeText(decoded.uid);
  if (!uid) throw new DashboardError(401, 'INVALID_UID', 'UID pengguna tidak ditemukan.');
  const userSnap = await db.collection(USERS_COLLECTION).doc(uid).get();
  if (!userSnap.exists) throw new DashboardError(403, 'USER_NOT_FOUND', 'Profil pengguna tidak ditemukan.');
  const user = userSnap.data() || {};
  if (user.role !== 'aslab') throw new DashboardError(403, 'FORBIDDEN_ROLE', 'Endpoint ini hanya dapat diakses oleh Aslab.');
  const courseIds = Array.isArray(user.courseIds)
    ? [...new Set(user.courseIds.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()))]
    : [];
  return { uid, role: user.role, courseIds };
}

async function verifyAslabAccess(req, courseId, deps) {
  const identity = await verifyAslabIdentity(req, deps);
  if (!identity.courseIds.includes(courseId)) {
    throw new DashboardError(403, 'COURSE_ACCESS_DENIED', 'Anda tidak memiliki akses ke mata praktikum tersebut.');
  }
  return identity;
}

/**
 * Mengambil laboratorium aktif berdasarkan courseId.
 */
async function getScopedLaboratories(courseId, deps) {
  const snapshot = await deps.db
    .collection(LABORATORY_COLLECTION)
    .where('courseId', '==', courseId)
    .get();

  return snapshot.docs
    .map((document) => ({
      id: document.id,
      ...document.data(),
    }))
    .filter((lab) => lab.active !== false);
}

function mapLaboratory(document) {
  const data = document.data || document;

  return {
    id: document.id,
    name: normalizeText(data.name),
    building: normalizeText(data.building),
    floor: String(data.floor ?? ''),
    latitude: Number(data.latitude ?? 0),
    longitude: Number(data.longitude ?? 0),
    radius: Number(data.radius ?? 50),
    createdAt: timestampToIso(data.createdAt) || '',
    updatedAt: timestampToIso(data.updatedAt) || '',
    courseId: normalizeText(data.courseId),
    laboratoryCode: normalizeText(data.laboratoryCode),
    active: data.active !== false,
    updatedBy: normalizeText(data.updatedBy),
  };
}

/**
 * Mengambil jadwal yang terhubung dengan laboratorium.
 * Menggunakan chunk maksimal 30 ID untuk Firestore `in`.
 */
async function getSchedulesForLaboratories(laboratories, deps) {
  if (laboratories.length === 0) return [];

  const db = deps.db;
  const schedules = new Map();

  const labIds = laboratories
    .map((lab) => lab.id)
    .filter(Boolean);

  const roomNames = laboratories
    .map((lab) => normalizeText(lab.name))
    .filter(Boolean);

  async function queryIn(field, values) {
    const unique = [...new Set(values)];

    for (let i = 0; i < unique.length; i += 30) {
      const chunk = unique.slice(i, i + 30);

      if (chunk.length === 0) continue;

      const snapshot = await db
        .collection(SCHEDULE_COLLECTION)
        .where(field, 'in', chunk)
        .get();

      snapshot.docs.forEach((document) => {
        schedules.set(document.id, {
          id: document.id,
          ...document.data(),
        });
      });
    }
  }

  await Promise.all([
    queryIn('laboratoryId', labIds),
    queryIn('room', roomNames),
  ]);

  return [...schedules.values()];
}

function findScheduleLaboratory(schedule, labById, labByName) {
  const laboratoryId = normalizeText(schedule.laboratoryId);

  // ID yang tersedia harus cocok dengan ID laboratorium.
  if (laboratoryId) {
    return labById.get(laboratoryId) || null;
  }

  // Kompatibilitas jadwal legacy tanpa laboratoryId.
  return labByName.get(normalizeName(schedule.room)) || null;
}

function mapDashboardSession(schedule, laboratory) {
  const status = [
    'DIBUKA',
    'BELUM_DIBUKA',
    'SELESAI',
  ].includes(schedule.status)
    ? schedule.status
    : 'BELUM_DIBUKA';

  const time = normalizeText(schedule.time);
  const timeParts = time.split('-');

  return {
    id: schedule.id,
    courseName: normalizeText(schedule.courseName),
    className: normalizeText(schedule.className),
    laboratoryName: laboratory.name,
    building: laboratory.building,
    floor: laboratory.floor,
    startAt: time
      ? `${schedule.date} · ${time}`
      : '',
    endAt: timeParts[1]
      ? normalizeText(timeParts[1])
      : '',
    status,
  };
}

/**
 * Menghitung praktikan unik dengan membership aktif.
 */
async function getActiveStudentCount(
  courseId,
  activeLaboratoryIds,
  deps,
) {
  if (activeLaboratoryIds.size === 0) return 0;

  const snapshot = await deps.db
    .collection(MEMBERSHIP_COLLECTION)
    .where('courseId', '==', courseId)
    .get();

  const studentUids = new Set();

  snapshot.docs.forEach((document) => {
    const membership = document.data() || {};

    if (
      membership.status === 'active' &&
      membership.memberRole === 'student' &&
      activeLaboratoryIds.has(membership.laboratoryId) &&
      typeof membership.memberUid === 'string'
    ) {
      studentUids.add(membership.memberUid);
    }
  });

  return studentUids.size;
}

async function getUniqueActiveStudentCountForLaboratories(laboratories, deps) {
  const labIds = [...new Set(laboratories.map((lab) => lab.id).filter(Boolean))];
  if (labIds.length === 0) return 0;
  const uniqueUids = new Set();
  for (let index = 0; index < labIds.length; index += 30) {
    const chunk = labIds.slice(index, index + 30);
    const snapshot = await deps.db.collection(MEMBERSHIP_COLLECTION)
      .where('laboratoryId', 'in', chunk).get();
    snapshot.docs.forEach((document) => {
      const membership = document.data() || {};
      if (membership.status === 'active' && membership.memberRole === 'student' && typeof membership.memberUid === 'string') {
        uniqueUids.add(membership.memberUid);
      }
    });
  }
  return uniqueUids.size;
}

/**
 * Menghasilkan ringkasan keuangan berdasarkan fines.
 */
async function getFinanceSummary(
  courseId,
  range,
  laboratoryById,
  scheduleById,
  deps,
) {
  const snapshot = await deps.db
    .collection(FINE_COLLECTION)
    .where('courseId', '==', courseId)
    .get();

  let paidTotal = 0;
  let outstandingTotal = 0;
  let paidCount = 0;
  let unpaidCount = 0;

  const payments = [];

  snapshot.docs.forEach((document) => {
    const fine = document.data() || {};

    const amount = Number(fine.amount);

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return;
    }

    let status = 'unpaid';

    if (fine.status === 'waived') {
      status = 'waived';
    } else if (
      fine.status === 'paid' &&
      normalizeText(fine.paidPaymentId)
    ) {
      status = 'paid';
    }

    const createdAt = timestampToIso(fine.createdAt);
    const paidAt = timestampToIso(fine.paidAt);

    if (status === 'paid') {
      if (isTimestampWithinPeriod(fine.paidAt, range)) {
        paidTotal += amount;
        paidCount += 1;
      }
    } else if (status === 'unpaid') {
      // Outstanding merupakan saldo tagihan belum lunas saat ini.
      outstandingTotal += amount;
      unpaidCount += 1;
    }

    const schedule = scheduleById.get(
      normalizeText(fine.scheduleId),
    );

    const laboratory =
      laboratoryById.get(normalizeText(fine.laboratoryId));

    const sessionName =
      normalizeText(fine.sessionName) ||
      (
        [
          normalizeText(fine.courseName),
          normalizeText(fine.className),
        ].filter(Boolean).join(' · ')
      ) ||
      (
        schedule
          ? `${normalizeText(schedule.courseName)} · ${normalizeText(schedule.className)}`
          : 'Praktikum'
      );

    payments.push({
      id: document.id,
      studentName:
        normalizeText(fine.studentName) || 'Praktikan',
      nim: normalizeText(fine.nim),
      laboratoryName:
        normalizeText(fine.laboratoryName) ||
        laboratory?.name ||
        'Laboratorium',
      sessionName,
      amount,
      status,
      createdAt,
      paidAt,
    });
  });

  payments.sort((a, b) => {
    const aTime = Date.parse(a.paidAt || a.createdAt || '') || 0;
    const bTime = Date.parse(b.paidAt || b.createdAt || '') || 0;

    return bTime - aTime;
  });

  // Pertahankan tagihan outstanding dan transaksi yang relevan
  // dengan periode terpilih.
  const fineById = new Map(
    snapshot.docs.map((document) => [document.id, document.data() || {}]),
  );

  const visiblePayments = payments
    .filter((payment) => {
      if (payment.status === 'unpaid') return true;

      const fine = fineById.get(payment.id) || {};

      return (
        isTimestampWithinPeriod(fine.createdAt, range) ||
        isTimestampWithinPeriod(fine.paidAt, range)
      );
    })
    .slice(0, 100);

  return {
    paidTotal,
    outstandingTotal,
    paidCount,
    unpaidCount,
    payments: visiblePayments,
  };
}

/**
 * GET /aslab/laboratories?courseId=...
 */
async function listScopedLaboratoriesHandler(req, res, deps) {
  const parsedUrl = new URL(req.url || '/', 'http://localhost');

  const courseId = normalizeText(
    parsedUrl.searchParams.get('courseId'),
  );

  if (!courseId) {
    throw new DashboardError(
      400,
      'INVALID_COURSE',
      'Parameter courseId wajib diisi.',
    );
  }

  await verifyAslabAccess(req, courseId, deps);

  const laboratories = await getScopedLaboratories(
    courseId,
    deps,
  );

  return res.status(200).json({
    laboratories: laboratories.map(mapLaboratory),
  });
}

/**
 * GET /aslab/dashboard?courseId=...&period=week&date=YYYY-MM-DD
 */
async function buildCourseDashboard(courseId, range, deps) {
  const laboratories = await getScopedLaboratories(courseId, deps);
  const laboratoryById = new Map(laboratories.map((lab) => [lab.id, lab]));
  const laboratoryByName = new Map(laboratories.map((lab) => [normalizeName(lab.name), lab]));
  const activeLaboratoryIds = new Set(laboratories.map((lab) => lab.id));
  const schedules = await getSchedulesForLaboratories(laboratories, deps);
  const sessions = schedules
    .filter((schedule) => {
      const lab = findScheduleLaboratory(schedule, laboratoryById, laboratoryByName);
      return Boolean(lab) && isWithinPeriod(schedule.date, range);
    })
    .map((schedule) => mapDashboardSession(schedule, findScheduleLaboratory(schedule, laboratoryById, laboratoryByName)))
    .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id));
  const scheduleById = new Map(schedules.map((schedule) => [schedule.id, schedule]));
  const finance = await getFinanceSummary(courseId, range, laboratoryById, scheduleById, deps);
  return { laboratories, activeLaboratoryIds, schedules, sessions, finance };
}

async function getAslabDashboardHandler(req, res, deps) {
  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const requestedCourseId = normalizeText(parsedUrl.searchParams.get('courseId')) || 'all';
  const period = normalizeText(parsedUrl.searchParams.get('period'));
  const date = normalizeText(parsedUrl.searchParams.get('date'));
  const identity = await verifyAslabIdentity(req, deps);
  const courseIds = requestedCourseId === 'all'
    ? identity.courseIds
    : identity.courseIds.includes(requestedCourseId) ? [requestedCourseId] : [];
  if (courseIds.length === 0 && requestedCourseId !== 'all') {
    throw new DashboardError(403, 'COURSE_ACCESS_DENIED', 'Anda tidak memiliki akses ke mata praktikum tersebut.');
  }
  const range = getPeriodRange(period, date);
  const perCourse = await Promise.all(courseIds.map((courseId) => buildCourseDashboard(courseId, range, deps)));
  const laboratories = perCourse.flatMap((item) => item.laboratories);
  const sessions = perCourse.flatMap((item) => item.sessions).sort((a, b) => a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id));
  const payments = perCourse
    .flatMap((item) => item.finance.payments)
    .sort((a, b) => {
      const aTime = Date.parse(a.paidAt || a.createdAt || '') || 0;
      const bTime = Date.parse(b.paidAt || b.createdAt || '') || 0;
      return bTime - aTime;
    })
    .slice(0, 100);
  const finance = perCourse.reduce((total, item) => ({
    paidTotal: total.paidTotal + item.finance.paidTotal,
    outstandingTotal: total.outstandingTotal + item.finance.outstandingTotal,
    paidCount: total.paidCount + item.finance.paidCount,
    unpaidCount: total.unpaidCount + item.finance.unpaidCount,
  }), { paidTotal: 0, outstandingTotal: 0, paidCount: 0, unpaidCount: 0 });
  finance.payments = payments;
  const totalActiveStudents = requestedCourseId === 'all'
    ? await getUniqueActiveStudentCountForLaboratories(laboratories.filter((lab) => lab.active !== false), deps)
    : await getActiveStudentCount(courseIds[0], new Set(laboratories.map((lab) => lab.id)), deps);
  return res.status(200).json({
    courseScope: requestedCourseId,
    courseCount: courseIds.length,
    totalLaboratories: laboratories.length,
    totalActiveStudents,
    activeSessions: sessions.filter((session) => session.status === 'DIBUKA').length,
    upcomingSessions: sessions.filter((session) => session.status === 'BELUM_DIBUKA').length,
    completedSessions: sessions.filter((session) => session.status === 'SELESAI').length,
    sessions,
    finance,
  });
}

/**
 * Router HTTP Dashboard Aslab.
 */
async function handleAslabDashboardHttpRequest(
  req,
  res,
  deps = {},
) {
  try {
    if (req.method === 'OPTIONS') {
      return res.status(204).send('');
    }

    const parsedUrl = new URL(req.url || '/', 'http://localhost');

    const pathname =
      parsedUrl.pathname.replace(/\/+$/, '') || '/';

    if (
      req.method === 'GET' &&
      pathname.endsWith('/aslab/dashboard')
    ) {
      return await getAslabDashboardHandler(
        req,
        res,
        deps,
      );
    }

    if (
      req.method === 'GET' &&
      pathname.endsWith('/aslab/laboratories')
    ) {
      return await listScopedLaboratoriesHandler(
        req,
        res,
        deps,
      );
    }

    return res.status(404).json({
      success: false,
      code: 'ENDPOINT_NOT_FOUND',
      message: 'Endpoint Dashboard Aslab tidak ditemukan.',
    });
  } catch (error) {
    const status = error.status || 500;

    const logger = deps.logger || console;

    logger.error('[Aslab Dashboard] Request failed:', {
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
  handleAslabDashboardHttpRequest,
};
