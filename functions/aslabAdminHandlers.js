/**
 * Aslab administration endpoints (Sprint 4 integration).
 * - Master courses: Aslab can create/edit/deactivate courses in their own scope.
 * - Global attendance fine policy: one amount shared by every course/laboratory.
 *
 * All writes use Firebase Admin SDK after verifying the Firebase ID token and
 * the trusted users/{uid}.role field. No database migration is executed here.
 */
const admin = require('firebase-admin');
const {
  AslabAdminError,
  slugifyCourseId,
  validateCourseInput,
  validateGlobalGracePeriod,
  validateGlobalFineAmount,
  DEFAULT_GLOBAL_GRACE_MINUTES,
} = require('./aslabAdminCore');

const COURSES = 'courses';
const USERS = 'users';
const SETTINGS = 'app_settings';
const ATTENDANCE_POLICY_ID = 'attendance_policy';
const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const firestore = (deps) => deps.db || admin.firestore();

async function authenticateAslab(req, deps) {
  const authorization = req.headers?.authorization || req.headers?.Authorization || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) throw new AslabAdminError(401, 'UNAUTHENTICATED', 'Firebase ID Token diperlukan.');

  let decoded;
  try {
    decoded = await (deps.auth || admin.auth()).verifyIdToken(tokenMatch[1].trim());
  } catch {
    throw new AslabAdminError(401, 'INVALID_TOKEN', 'Token autentikasi tidak valid atau kedaluwarsa.');
  }

  const db = firestore(deps);
  const userRef = db.collection(USERS).doc(decoded.uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists || userSnap.data()?.role !== 'aslab') {
    throw new AslabAdminError(403, 'ASLAB_ONLY', 'Fitur ini hanya dapat diakses oleh Aslab.');
  }

  const user = userSnap.data() || {};
  return {
    uid: decoded.uid,
    userRef,
    courseIds: Array.isArray(user.courseIds)
      ? user.courseIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim())
      : [],
  };
}

function sendError(res, error) {
  const status = error.status || 500;
  return res.status(status).json({
    success: false,
    code: error.code || 'INTERNAL_ERROR',
    message: error.status ? error.message : 'Terjadi kesalahan pada layanan administrasi Aslab.',
  });
}

async function listCourses(req, res, deps, caller) {
  const db = firestore(deps);
  const courses = await Promise.all(caller.courseIds.map(async (courseId) => {
    const snap = await db.collection(COURSES).doc(courseId).get();
    if (!snap.exists) {
      return { id: courseId, name: '', code: '', active: true, needsSetup: true };
    }
    const data = snap.data() || {};
    return {
      id: snap.id,
      name: clean(data.name),
      code: clean(data.code),
      active: data.active !== false,
      needsSetup: false,
      createdAt: data.createdAt?.toDate?.().toISOString?.() || null,
      updatedAt: data.updatedAt?.toDate?.().toISOString?.() || null,
    };
  }));
  courses.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  return res.status(200).json({ success: true, courses });
}

async function createCourse(req, res, deps, caller) {
  const input = validateCourseInput(req.body || {});
  const db = firestore(deps);
  const courseRef = db.collection(COURSES).doc(input.courseId);
  const now = admin.firestore.FieldValue.serverTimestamp();

  await db.runTransaction(async (tx) => {
    const [courseSnap, userSnap] = await Promise.all([
      tx.get(courseRef),
      tx.get(caller.userRef),
    ]);
    if (!userSnap.exists || userSnap.data()?.role !== 'aslab') {
      throw new AslabAdminError(403, 'ASLAB_ONLY', 'Akun Aslab tidak lagi memiliki akses.');
    }
    if (courseSnap.exists) {
      throw new AslabAdminError(409, 'COURSE_ALREADY_EXISTS', 'ID mata praktikum sudah digunakan. Gunakan ID lain atau edit master yang sudah ada.');
    }
    if (input.code) {
      const duplicateCodeQuery = db.collection(COURSES).where('code', '==', input.code).limit(1);
      const duplicateCodeSnap = await tx.get(duplicateCodeQuery);
      if (!duplicateCodeSnap.empty) {
        throw new AslabAdminError(409, 'COURSE_CODE_ALREADY_EXISTS', 'Kode mata praktikum sudah digunakan.');
      }
    }

    tx.create(courseRef, {
      name: input.name,
      code: input.code,
      active: true,
      createdBy: caller.uid,
      updatedBy: caller.uid,
      createdAt: now,
      updatedAt: now,
    });
    tx.update(caller.userRef, {
      courseIds: admin.firestore.FieldValue.arrayUnion(input.courseId),
      updatedAt: now,
    });
  });

  return res.status(201).json({
    success: true,
    course: { id: input.courseId, name: input.name, code: input.code, active: true, needsSetup: false },
    message: 'Master mata praktikum berhasil dibuat dan ditambahkan ke cakupan Aslab.',
  });
}

async function updateCourse(req, res, deps, caller, courseId) {
  if (!caller.courseIds.includes(courseId)) {
    throw new AslabAdminError(403, 'COURSE_ACCESS_DENIED', 'Anda tidak memiliki cakupan untuk mengelola mata praktikum ini.');
  }
  const body = req.body || {};
  const patch = {};
  if (body.name !== undefined) {
    const name = clean(body.name);
    if (name.length < 2 || name.length > 120) {
      throw new AslabAdminError(400, 'INVALID_COURSE_NAME', 'Nama mata praktikum wajib 2–120 karakter.');
    }
    patch.name = name;
  }
  if (body.code !== undefined) {
    const code = clean(body.code).toUpperCase();
    if (code && !/^[A-Z0-9][A-Z0-9._-]{1,29}$/.test(code)) {
      throw new AslabAdminError(400, 'INVALID_COURSE_CODE', 'Format kode mata praktikum tidak valid.');
    }
    patch.code = code;
  }
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') throw new AslabAdminError(400, 'INVALID_ACTIVE', 'Status aktif harus boolean.');
    patch.active = body.active;
  }
  if (Object.keys(patch).length === 0) throw new AslabAdminError(400, 'EMPTY_UPDATE', 'Tidak ada perubahan master mata praktikum.');

  const db = firestore(deps);
  const courseRef = db.collection(COURSES).doc(courseId);
  const snap = await courseRef.get();
  if (!snap.exists) throw new AslabAdminError(404, 'COURSE_NOT_FOUND', 'Master mata praktikum belum dibuat.');
  if (patch.code) {
    const duplicate = await db.collection(COURSES).where('code', '==', patch.code).limit(2).get();
    if (duplicate.docs.some((item) => item.id !== courseId)) {
      throw new AslabAdminError(409, 'COURSE_CODE_ALREADY_EXISTS', 'Kode mata praktikum sudah digunakan.');
    }
  }
  await courseRef.update({ ...patch, updatedBy: caller.uid, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  return res.status(200).json({ success: true, course: { id: courseId, ...snap.data(), ...patch }, message: 'Master mata praktikum berhasil diperbarui.' });
}

async function getGlobalFinePolicy(req, res, deps) {
  const db = firestore(deps);
  const snap = await db.collection(SETTINGS).doc(ATTENDANCE_POLICY_ID).get();
  const data = snap.exists ? (snap.data() || {}) : {};
  const grace = Number(data.globalGracePeriodMinutes);
  const fine = Number(data.globalFineAmountIdr);
  const validGrace = Number.isSafeInteger(grace) && grace >= 0 && grace <= 180;
  const validFine = Number.isSafeInteger(fine) && fine > 0;
  return res.status(200).json({
    success: true,
    configured: validGrace && validFine,
    globalGracePeriodMinutes: validGrace ? grace : DEFAULT_GLOBAL_GRACE_MINUTES,
    globalFineAmountIdr: validFine ? fine : null,
    updatedAt: data.updatedAt?.toDate?.().toISOString?.() || null,
  });
}

async function updateGlobalFinePolicy(req, res, deps, caller) {
  const grace = validateGlobalGracePeriod(req.body?.globalGracePeriodMinutes);
  const amount = validateGlobalFineAmount(req.body?.globalFineAmountIdr);
  const db = firestore(deps);
  await db.collection(SETTINGS).doc(ATTENDANCE_POLICY_ID).set({
    globalGracePeriodMinutes: grace,
    globalFineAmountIdr: amount,
    currency: 'IDR',
    updatedBy: caller.uid,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
  return res.status(200).json({
    success: true,
    configured: true,
    globalGracePeriodMinutes: grace,
    globalFineAmountIdr: amount,
    message: 'Kebijakan presensi global berhasil diperbarui. Berlaku untuk sesi yang dibuka setelah perubahan ini.',
  });
}

async function handleAslabAdminHttpRequest(req, res, deps = {}) {
  try {
    if (req.method === 'OPTIONS') return res.status(204).send('');
    const parsed = new URL(req.url || '/', 'http://localhost');
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    const routeReq = {
      method: req.method,
      headers: req.headers,
      body: req.body || {},
      query: Object.fromEntries(parsed.searchParams.entries()),
      url: req.url,
    };
    const caller = await authenticateAslab(routeReq, deps);

    if (pathname.endsWith('/courses') && req.method === 'GET') {
      return await listCourses(routeReq, res, deps, caller);
    }
    if (pathname.endsWith('/courses') && req.method === 'POST') {
      return await createCourse(routeReq, res, deps, caller);
    }
    const courseMatch = pathname.match(/\/courses\/([^/]+)$/);
    if (courseMatch && req.method === 'PATCH') {
      return await updateCourse(routeReq, res, deps, caller, decodeURIComponent(courseMatch[1]));
    }
    if ((pathname.endsWith('/aslab/attendance-policy') || pathname.endsWith('/aslab/fine-policy')) && req.method === 'GET') {
      return await getGlobalFinePolicy(routeReq, res, deps);
    }
    if ((pathname.endsWith('/aslab/attendance-policy') || pathname.endsWith('/aslab/fine-policy')) && req.method === 'PUT') {
      return await updateGlobalFinePolicy(routeReq, res, deps, caller);
    }
    return res.status(404).json({ success: false, code: 'ENDPOINT_NOT_FOUND', message: 'Endpoint administrasi Aslab tidak ditemukan.' });
  } catch (error) {
    console.error('[AslabAdmin] Request failed:', { code: error.code || 'INTERNAL_ERROR', message: error.message });
    return sendError(res, error);
  }
}

module.exports = {
  handleAslabAdminHttpRequest,
  slugifyCourseId,
  validateCourseInput,
  validateGlobalGracePeriod,
  validateGlobalFineAmount,
  DEFAULT_GLOBAL_GRACE_MINUTES,
};
