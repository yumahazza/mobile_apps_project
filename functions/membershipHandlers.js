/**
 * Hana — Laboratory Membership Handlers (Sprint 4)
 * Mencakup Task: Pengelolaan Anggota Laboratorium, Distribusi Praktikan,
 * Import Anggota Massal, dan Transfer Anggota.
 *
 * Prinsip Keamanan & Konsistensi:
 * 1. UID pengguna SELALU berasal dari verifikasi Firebase ID Token.
 * 2. Role pengguna harus `aslab` dan kewenangan mata kuliah diverifikasi
 *    melalui users/{uid}.courseIds.
 * 3. Data anggota SELALU diambil dari koleksi users Firestore.
 * 4. Laboratorium harus aktif dan terikat pada courseId yang dikelola Aslab.
 * 5. Satu anggota tidak boleh memiliki lebih dari satu membership aktif
 *    pada mata kuliah dan peran yang sama.
 * 6. Assign dan transfer menggunakan transaksi Firestore.
 * 7. Transfer mempertahankan riwayat membership sebelumnya.
 * 8. Import massal memproses setiap baris secara independen agar kegagalan
 *    satu baris tidak membatalkan seluruh proses.
 * 9. Seluruh timestamp dibuat menggunakan serverTimestamp Firestore.
 * 10. Client tidak memiliki kewenangan untuk menentukan assignedBy,
 *     displayName, email, maupun identitas anggota secara bebas.
 */

const admin = require('firebase-admin');
const { FieldValue } = require('firebase-admin/firestore');
const crypto = require('crypto');

const db = (deps) => (deps && deps.db) || admin.firestore();
const getFieldValue = (deps) => (deps && deps.fieldValue) || FieldValue;

const MEMBERSHIP_COLLECTION = 'laboratory_memberships';
const USERS_COLLECTION = 'users';
const LABORATORY_COLLECTION = 'laboratories';

class MembershipError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function createMembershipId(courseId, laboratoryId, memberUid, memberRole) {
  return crypto
    .createHash('sha256')
    .update(`${courseId}:${laboratoryId}:${memberUid}:${memberRole}`)
    .digest('hex');
}

function sendError(res, error) {
  const status = error.status || 500;

  console.error('[Membership] Request failed:', {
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

function validateRole(role) {
  if (role !== 'student' && role !== 'asprak') {
    throw new MembershipError(
      400,
      'INVALID_MEMBER_ROLE',
      'Peran anggota harus student atau asprak.',
    );
  }

  return role;
}

function validateCourseId(courseId) {
  const value = normalizeText(courseId);

  if (!value || value.length > 128) {
    throw new MembershipError(
      400,
      'INVALID_COURSE_ID',
      'ID mata kuliah tidak valid.',
    );
  }

  return value;
}

function getMemberRoleFromUser(userData) {
  const role = normalizeText(userData.role).toLowerCase();

  if (role === 'student') return 'student';
  if (role === 'assistant' || role === 'asprak') return 'asprak';

  return null;
}

/**
 * Memverifikasi Firebase ID Token dan mengambil UID asli pengguna.
 */
async function authenticateAslab(req, auth, deps) {
  const authorization =
    (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';

  const token = authorization.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : '';

  if (!token) {
    throw new MembershipError(
      401,
      'UNAUTHENTICATED',
      'Token autentikasi tidak ditemukan.',
    );
  }

  let decoded;

  try {
    decoded = await auth.verifyIdToken(token);
  } catch {
    throw new MembershipError(
      401,
      'INVALID_TOKEN',
      'Token autentikasi tidak valid atau telah kedaluwarsa.',
    );
  }

  const uid = decoded.uid;
  const userSnap = await db(deps).collection(USERS_COLLECTION).doc(uid).get();

  if (!userSnap.exists) {
    throw new MembershipError(
      403,
      'USER_PROFILE_NOT_FOUND',
      'Profil Aslab tidak ditemukan.',
    );
  }

  const userData = userSnap.data();

  if (userData.role !== 'aslab') {
    throw new MembershipError(
      403,
      'FORBIDDEN',
      'Endpoint ini hanya dapat diakses oleh Aslab.',
    );
  }

  const courseIds = Array.isArray(userData.courseIds)
    ? userData.courseIds.filter((item) => typeof item === 'string')
    : [];

  return {
    uid,
    courseIds,
    userData,
  };
}

/**
 * Memastikan Aslab memiliki kewenangan terhadap mata kuliah.
 */
function assertCourseAccess(caller, courseId) {
  if (!caller.courseIds.includes(courseId)) {
    throw new MembershipError(
      403,
      'COURSE_ACCESS_DENIED',
      'Anda tidak memiliki akses untuk mengelola mata kuliah ini.',
    );
  }
}

/**
 * Memastikan laboratorium aktif dan terikat pada mata kuliah yang benar.
 */
async function getValidatedLaboratory(courseId, laboratoryId, deps) {
  const labSnap = await db(deps)
    .collection(LABORATORY_COLLECTION)
    .doc(laboratoryId)
    .get();

  if (!labSnap.exists) {
    throw new MembershipError(
      404,
      'LABORATORY_NOT_FOUND',
      'Laboratorium tidak ditemukan.',
    );
  }

  const laboratory = labSnap.data();

  if (laboratory.courseId !== courseId) {
    throw new MembershipError(
      403,
      'LABORATORY_COURSE_MISMATCH',
      'Laboratorium bukan bagian dari mata kuliah yang dipilih.',
    );
  }

  if (laboratory.active === false) {
    throw new MembershipError(
      409,
      'LABORATORY_INACTIVE',
      'Laboratorium sedang tidak aktif.',
    );
  }

  const laboratoryCode = normalizeText(laboratory.laboratoryCode);

  if (!laboratoryCode) {
    throw new MembershipError(
      409,
      'LABORATORY_CODE_MISSING',
      'Kode laboratorium belum tersedia.',
    );
  }

  return {
    id: laboratoryId,
    ...laboratory,
    laboratoryCode,
  };
}

/**
 * Memvalidasi anggota berdasarkan data asli users/{uid}.
 */
async function getValidatedMember(memberUid, memberRole, deps) {
  const userSnap = await db(deps)
    .collection(USERS_COLLECTION)
    .doc(memberUid)
    .get();

  if (!userSnap.exists) {
    throw new MembershipError(
      404,
      'MEMBER_NOT_FOUND',
      'Akun anggota tidak ditemukan.',
    );
  }

  const user = userSnap.data();
  const actualRole = getMemberRoleFromUser(user);

  if (actualRole !== memberRole) {
    throw new MembershipError(
      400,
      'MEMBER_ROLE_MISMATCH',
      'Peran akun tidak sesuai dengan jenis anggota yang dipilih.',
    );
  }

  const email = normalizeText(user.email).toLowerCase();

  if (!email) {
    throw new MembershipError(
      400,
      'MEMBER_EMAIL_MISSING',
      'Email anggota belum terdaftar.',
    );
  }

  return {
    uid: memberUid,
    displayName: normalizeText(user.name) ||
      normalizeText(user.displayName) ||
      email,
    email,
    nim: normalizeText(user.nim) || undefined,
  };
}

/**
 * Membuat membership aktif melalui transaksi Firestore.
 */
async function assignMembership({
  courseId,
  laboratoryId,
  memberUid,
  memberRole,
  assignedBy,
}, deps) {
  const firestore = db(deps);
  const fieldValue = getFieldValue(deps);

  const laboratoryRef = firestore
    .collection(LABORATORY_COLLECTION)
    .doc(laboratoryId);

  const userRef = firestore
    .collection(USERS_COLLECTION)
    .doc(memberUid);

  const deterministicMembershipRef = firestore
    .collection(MEMBERSHIP_COLLECTION)
    .doc(createMembershipId(
      courseId,
      laboratoryId,
      memberUid,
      memberRole,
    ));

  return firestore.runTransaction(async (transaction) => {
    const laboratorySnap = await transaction.get(laboratoryRef);
    const userSnap = await transaction.get(userRef);

    const existingQuery = firestore
      .collection(MEMBERSHIP_COLLECTION)
      .where('courseId', '==', courseId)
      .where('memberUid', '==', memberUid)
      .where('memberRole', '==', memberRole)
      .where('status', '==', 'active');

    const existingSnap = await transaction.get(existingQuery);
    const deterministicSnap = await transaction.get(deterministicMembershipRef);

    if (!laboratorySnap.exists) {
      throw new MembershipError(
        404,
        'LABORATORY_NOT_FOUND',
        'Laboratorium tidak ditemukan.',
      );
    }

    const laboratory = laboratorySnap.data();

    if (
      laboratory.courseId !== courseId ||
      laboratory.active === false ||
      !normalizeText(laboratory.laboratoryCode)
    ) {
      throw new MembershipError(
        409,
        'INVALID_LABORATORY',
        'Laboratorium tidak aktif atau tidak sesuai dengan mata kuliah.',
      );
    }

    if (!userSnap.exists) {
      throw new MembershipError(
        404,
        'MEMBER_NOT_FOUND',
        'Akun anggota tidak ditemukan.',
      );
    }

    const user = userSnap.data();

    if (getMemberRoleFromUser(user) !== memberRole) {
      throw new MembershipError(
        400,
        'MEMBER_ROLE_MISMATCH',
        'Peran akun tidak sesuai dengan jenis anggota.',
      );
    }

    if (!normalizeText(user.email)) {
      throw new MembershipError(
        400,
        'MEMBER_EMAIL_MISSING',
        'Email anggota belum tersedia.',
      );
    }

    if (!existingSnap.empty) {
      throw new MembershipError(
        409,
        'ACTIVE_MEMBERSHIP_EXISTS',
        'Anggota sudah memiliki penempatan aktif pada mata kuliah ini.',
      );
    }

    // Jika dokumen deterministik sudah ada sebagai riwayat (transferred),
    // pertahankan histori tersebut dan buat dokumen baru dengan ID unik.
    let targetMembershipRef = deterministicMembershipRef;
    if (deterministicSnap.exists) {
      const existingData = deterministicSnap.data() || {};
      if (existingData.status === 'active') {
        throw new MembershipError(
          409,
          'MEMBERSHIP_ALREADY_EXISTS',
          'Data membership dengan identitas tersebut sudah ada.',
        );
      }
      targetMembershipRef = firestore.collection(MEMBERSHIP_COLLECTION).doc();
    }

    const now = fieldValue.serverTimestamp();
    const nowIso = new Date().toISOString();

    const membership = {
      courseId,
      laboratoryId,
      laboratoryCode: normalizeText(laboratory.laboratoryCode),
      memberUid,
      memberRole,
      displayName: normalizeText(user.name) ||
        normalizeText(user.displayName) ||
        normalizeText(user.email),
      email: normalizeText(user.email).toLowerCase(),
      ...(normalizeText(user.nim)
        ? { nim: normalizeText(user.nim) }
        : {}),
      status: 'active',
      assignedAt: now,
      assignedBy,
      createdAt: now,
      updatedAt: now,
    };

    transaction.create(targetMembershipRef, membership);

    return {
      id: targetMembershipRef.id,
      ...membership,
      assignedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });
}

/**
 * GET /memberships/candidates
 * Mencari akun yang dapat ditempatkan sebagai praktikan atau asprak.
 */
async function searchMembershipCandidates(req, res, deps) {
  const caller = await authenticateAslab(req, deps.auth, deps);

  const courseId = validateCourseId(
    req.query.courseId,
  );

  assertCourseAccess(caller, courseId);

  const role = validateRole(req.query.role);
  const query = normalizeText(req.query.q).toLowerCase();

  if (query.length < 2) {
    return res.status(200).json({
      success: true,
      candidates: [],
    });
  }

  const snapshot = await db(deps)
    .collection(USERS_COLLECTION)
    .get();

  const candidates = snapshot.docs
    .map((docSnap) => {
      const user = docSnap.data();

      return {
        uid: docSnap.id,
        displayName: normalizeText(user.name) ||
          normalizeText(user.displayName),
        email: normalizeText(user.email).toLowerCase(),
        nim: normalizeText(user.nim) || undefined,
        role: getMemberRoleFromUser(user),
      };
    })
    .filter((user) => {
      if (user.role !== role || !user.email) return false;

      return (
        user.email.includes(query) ||
        user.displayName.toLowerCase().includes(query) ||
        (user.nim || '').toLowerCase().includes(query)
      );
    })
    .slice(0, 30);

  return res.status(200).json({
    success: true,
    candidates,
  });
}

/**
 * GET /memberships
 * Mengambil daftar anggota berdasarkan mata kuliah dan laboratorium.
 */
async function listMemberships(req, res, deps) {
  const caller = await authenticateAslab(req, deps.auth, deps);

  const courseId = validateCourseId(req.query.courseId);

  assertCourseAccess(caller, courseId);

  let query = db(deps)
    .collection(MEMBERSHIP_COLLECTION)
    .where('courseId', '==', courseId);

  const laboratoryId = normalizeText(req.query.laboratoryId);
  const memberRole = normalizeText(req.query.memberRole);

  if (laboratoryId) {
    await getValidatedLaboratory(courseId, laboratoryId, deps);
    query = query.where('laboratoryId', '==', laboratoryId);
  }

  if (memberRole) {
    validateRole(memberRole);
    query = query.where('memberRole', '==', memberRole);
  }

  const snapshot = await query.get();

  const memberships = snapshot.docs.map((docSnap) => {
    const data = docSnap.data() || {};
    return {
      id: docSnap.id,
      ...data,
      assignedAt: data.assignedAt?.toDate?.().toISOString() || null,
      transferredAt: data.transferredAt?.toDate?.().toISOString() || null,
      createdAt: data.createdAt?.toDate?.().toISOString() || null,
      updatedAt: data.updatedAt?.toDate?.().toISOString() || null,
    };
  });

  memberships.sort((a, b) =>
    String(a.displayName || '').localeCompare(
      String(b.displayName || ''),
    ),
  );

  return res.status(200).json({
    success: true,
    memberships,
  });
}

/**
 * POST /memberships/assign
 * Menempatkan satu anggota ke laboratorium.
 */
async function assignMemberHandler(req, res, deps) {
  const caller = await authenticateAslab(req, deps.auth, deps);

  const body = req.body || {};

  const courseId = validateCourseId(body.courseId);
  const laboratoryId = normalizeText(body.laboratoryId);
  const memberUid = normalizeText(body.memberUid);
  const memberRole = validateRole(body.memberRole);

  assertCourseAccess(caller, courseId);

  if (!laboratoryId || !memberUid) {
    throw new MembershipError(
      400,
      'INVALID_INPUT',
      'Laboratorium dan UID anggota wajib diisi.',
    );
  }

  await getValidatedLaboratory(courseId, laboratoryId, deps);
  await getValidatedMember(memberUid, memberRole, deps);

  const membership = await assignMembership({
    courseId,
    laboratoryId,
    memberUid,
    memberRole,
    assignedBy: caller.uid,
  }, deps);

  return res.status(201).json({
    success: true,
    message: 'Anggota berhasil ditempatkan.',
    membership,
  });
}

/**
 * POST /memberships/import
 * Import anggota berdasarkan kode laboratorium dan email.
 */
async function importMembershipsHandler(req, res, deps) {
  const caller = await authenticateAslab(req, deps.auth, deps);

  const body = req.body || {};
  const courseId = validateCourseId(body.courseId);
  const memberRole = validateRole(body.memberRole);

  assertCourseAccess(caller, courseId);

  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    throw new MembershipError(
      400,
      'INVALID_IMPORT_ROWS',
      'Data import tidak boleh kosong.',
    );
  }

  if (body.rows.length > 500) {
    throw new MembershipError(
      400,
      'IMPORT_LIMIT_EXCEEDED',
      'Maksimal 500 anggota dalam satu proses import.',
    );
  }

  const firestore = db(deps);

  const [laboratorySnap, usersSnap] = await Promise.all([
    firestore
      .collection(LABORATORY_COLLECTION)
      .where('courseId', '==', courseId)
      .get(),
    firestore.collection(USERS_COLLECTION).get(),
  ]);

  const laboratoryByCode = new Map();

  laboratorySnap.docs.forEach((docSnap) => {
    const laboratory = docSnap.data();

    if (laboratory.active === false) return;

    const code = normalizeText(laboratory.laboratoryCode).toLowerCase();

    if (code) laboratoryByCode.set(code, docSnap.id);
  });

  const userByEmail = new Map();

  usersSnap.docs.forEach((docSnap) => {
    const user = docSnap.data();
    const email = normalizeText(user.email).toLowerCase();

    if (email) {
      userByEmail.set(email, {
        uid: docSnap.id,
        role: getMemberRoleFromUser(user),
      });
    }
  });

  const outcomes = [];

  for (let index = 0; index < body.rows.length; index += 1) {
    const row = body.rows[index] || {};
    const laboratoryCode = normalizeText(row.laboratoryCode).toLowerCase();
    const email = normalizeText(row.email).toLowerCase();

    try {
      if (!laboratoryCode || !email) {
        throw new MembershipError(
          400,
          'INVALID_ROW',
          'Kode laboratorium dan email wajib diisi.',
        );
      }

      const laboratoryId = laboratoryByCode.get(laboratoryCode);

      if (!laboratoryId) {
        throw new MembershipError(
          404,
          'LABORATORY_NOT_FOUND',
          `Laboratorium dengan kode ${laboratoryCode} tidak ditemukan.`,
        );
      }

      const member = userByEmail.get(email);

      if (!member) {
        throw new MembershipError(
          404,
          'MEMBER_NOT_FOUND',
          `Akun ${email} tidak ditemukan.`,
        );
      }

      if (member.role !== memberRole) {
        throw new MembershipError(
          400,
          'MEMBER_ROLE_MISMATCH',
          `Peran akun ${email} tidak sesuai.`,
        );
      }

      const membership = await assignMembership({
        courseId,
        laboratoryId,
        memberUid: member.uid,
        memberRole,
        assignedBy: caller.uid,
      }, deps);

      outcomes.push({
        rowIndex: index + 1,
        success: true,
        message: 'Anggota berhasil ditempatkan.',
        membershipId: membership.id,
      });
    } catch (error) {
      outcomes.push({
        rowIndex: index + 1,
        success: false,
        message: error.message || 'Import gagal.',
      });
    }
  }

  const successCount = outcomes.filter((item) => item.success).length;

  return res.status(200).json({
    success: true,
    summary: {
      total: outcomes.length,
      successful: successCount,
      failed: outcomes.length - successCount,
    },
    outcomes,
  });
}

/**
 * POST /memberships/transfer
 * Memindahkan anggota dengan mempertahankan dokumen membership lama.
 */
async function transferMembershipHandler(req, res, deps) {
  const caller = await authenticateAslab(req, deps.auth, deps);

  const body = req.body || {};

  const membershipId = normalizeText(body.membershipId);
  const toLaboratoryId = normalizeText(body.toLaboratoryId);
  const expectedFromLaboratoryId = normalizeText(
    body.expectedFromLaboratoryId,
  );

  if (!membershipId || !toLaboratoryId || !expectedFromLaboratoryId) {
    throw new MembershipError(
      400,
      'INVALID_TRANSFER_INPUT',
      'Data transfer belum lengkap.',
    );
  }

  const firestore = db(deps);
  const fieldValue = getFieldValue(deps);

  const oldMembershipRef = firestore
    .collection(MEMBERSHIP_COLLECTION)
    .doc(membershipId);

  const result = await firestore.runTransaction(async (transaction) => {
    const oldSnap = await transaction.get(oldMembershipRef);

    if (!oldSnap.exists) {
      throw new MembershipError(
        404,
        'MEMBERSHIP_NOT_FOUND',
        'Membership tidak ditemukan.',
      );
    }

    const oldMembership = oldSnap.data();
    const courseId = validateCourseId(oldMembership.courseId);

    assertCourseAccess(caller, courseId);

    if (oldMembership.status !== 'active') {
      throw new MembershipError(
        409,
        'MEMBERSHIP_NOT_ACTIVE',
        'Hanya anggota dengan membership aktif yang dapat dipindahkan.',
      );
    }

    if (oldMembership.laboratoryId !== expectedFromLaboratoryId) {
      throw new MembershipError(
        409,
        'TRANSFER_CONFLICT',
        'Lokasi asal anggota sudah berubah. Muat ulang data terlebih dahulu.',
      );
    }

    if (toLaboratoryId === oldMembership.laboratoryId) {
      throw new MembershipError(
        400,
        'SAME_LABORATORY',
        'Laboratorium tujuan sama dengan laboratorium asal.',
      );
    }

    const targetLabRef = firestore
      .collection(LABORATORY_COLLECTION)
      .doc(toLaboratoryId);

    const targetLabSnap = await transaction.get(targetLabRef);

    if (!targetLabSnap.exists) {
      throw new MembershipError(
        404,
        'LABORATORY_NOT_FOUND',
        'Laboratorium tujuan tidak ditemukan.',
      );
    }

    const targetLab = targetLabSnap.data();

    if (
      targetLab.courseId !== courseId ||
      targetLab.active === false ||
      !normalizeText(targetLab.laboratoryCode)
    ) {
      throw new MembershipError(
        409,
        'INVALID_TARGET_LABORATORY',
        'Laboratorium tujuan tidak aktif atau bukan bagian mata kuliah ini.',
      );
    }

    const deterministicNewRef = firestore
      .collection(MEMBERSHIP_COLLECTION)
      .doc(createMembershipId(
        courseId,
        toLaboratoryId,
        oldMembership.memberUid,
        oldMembership.memberRole,
      ));

    const duplicateQuery = firestore
      .collection(MEMBERSHIP_COLLECTION)
      .where('courseId', '==', courseId)
      .where('memberUid', '==', oldMembership.memberUid)
      .where('memberRole', '==', oldMembership.memberRole)
      .where('status', '==', 'active');

    const duplicateSnap = await transaction.get(duplicateQuery);
    const deterministicNewSnap = await transaction.get(deterministicNewRef);

    if (
      duplicateSnap.docs.some((docSnap) => docSnap.id !== membershipId)
    ) {
      throw new MembershipError(
        409,
        'ACTIVE_MEMBERSHIP_EXISTS',
        'Anggota sudah memiliki membership aktif lainnya.',
      );
    }

    // Jika anggota pernah berada di laboratorium tujuan sebelumnya (status 'transferred'),
    // pertahankan riwayat lama dan gunakan ID dokumen baru agar transfer balik tetap berhasil.
    let newMembershipRef = deterministicNewRef;
    if (deterministicNewSnap.exists) {
      const targetExistingData = deterministicNewSnap.data() || {};
      if (targetExistingData.status === 'active') {
        throw new MembershipError(
          409,
          'TARGET_MEMBERSHIP_EXISTS',
          'Data membership di laboratorium tujuan sudah ada.',
        );
      }
      newMembershipRef = firestore.collection(MEMBERSHIP_COLLECTION).doc();
    }

    const now = fieldValue.serverTimestamp();
    const nowIso = new Date().toISOString();

    const newMembership = {
      courseId,
      laboratoryId: toLaboratoryId,
      laboratoryCode: normalizeText(targetLab.laboratoryCode),
      memberUid: oldMembership.memberUid,
      memberRole: oldMembership.memberRole,
      displayName: oldMembership.displayName,
      email: oldMembership.email,
      ...(normalizeText(oldMembership.nim)
        ? { nim: normalizeText(oldMembership.nim) }
        : {}),
      status: 'active',
      assignedAt: now,
      assignedBy: caller.uid,
      transferredFrom: expectedFromLaboratoryId,
      createdAt: now,
      updatedAt: now,
    };

    transaction.update(oldMembershipRef, {
      status: 'transferred',
      transferredTo: toLaboratoryId,
      transferredAt: now,
      transferredBy: caller.uid,
      updatedAt: now,
    });

    transaction.create(newMembershipRef, newMembership);

    return {
      id: newMembershipRef.id,
      ...newMembership,
      assignedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });

  return res.status(200).json({
    success: true,
    message: 'Anggota berhasil dipindahkan.',
    membership: result,
  });
}



/**
 * Hana — Aslab Dashboard & Scoped Laboratory API (Sprint 4)
 *
 * Mencakup:
 * 1. GET /aslab/dashboard
 * 2. GET /aslab/laboratories
 *
 * Prinsip:
 * - Autentikasi menggunakan Firebase ID Token.
 * - Otorisasi berdasarkan users/{uid}.courseIds.
 * - Data laboratorium dibatasi berdasarkan courseId.
 * - Data dashboard diambil dari Firestore.
 * - Membership aktif digunakan untuk menghitung praktikan.
 * - Fines digunakan sebagai sumber ringkasan keuangan.
 * - Data arsip tidak ditampilkan sebagai laboratorium aktif.
 */

function dashboardToDate(value) {
  if (!value) return null;

  if (typeof value.toDate === 'function') {
    return value.toDate();
  }

  if (value instanceof Date) {
    return value;
  }

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dashboardToIso(value) {
  const date = dashboardToDate(value);

  if (date) return date.toISOString();

  return typeof value === 'string' ? value : undefined;
}

function dashboardDateKey(value) {
  if (!value) return '';

  if (typeof value === 'string') {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }

  const date = dashboardToDate(value);

  return date ? date.toISOString().slice(0, 10) : '';
}

function dashboardTimestamp(value) {
  return dashboardToDate(value)?.getTime() || 0;
}

function getDashboardDateRange(period, dateValue) {
  if (!['day', 'week', 'month'].includes(period)) {
    throw new MembershipError(
      400,
      'INVALID_PERIOD',
      'Periode harus day, week, atau month.',
    );
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue || '')) {
    throw new MembershipError(
      400,
      'INVALID_DATE',
      'Format tanggal harus YYYY-MM-DD.',
    );
  }

  const date = new Date(`${dateValue}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateValue
  ) {
    throw new MembershipError(
      400,
      'INVALID_DATE',
      'Tanggal tidak valid.',
    );
  }

  const start = new Date(date);
  const end = new Date(date);

  if (period === 'week') {
    const day = start.getUTCDay();
    const offset = (day + 6) % 7;

    start.setUTCDate(start.getUTCDate() - offset);

    end.setTime(start.getTime());
    end.setUTCDate(end.getUTCDate() + 6);
  }

  if (period === 'month') {
    start.setUTCDate(1);

    end.setUTCMonth(end.getUTCMonth() + 1);
    end.setUTCDate(0);
  }

  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

/**
 * GET /aslab/laboratories
 *
 * Mengambil laboratorium aktif berdasarkan courseId
 * yang menjadi kewenangan Aslab.
 */
async function listScopedLaboratoriesHandler(req, res, deps) {
  const caller = await authenticateAslab(req, deps.auth);

  const courseId = validateCourseId(req.query.courseId);

  assertCourseAccess(caller, courseId);

  const snapshot = await db()
    .collection(LABORATORY_COLLECTION)
    .where('courseId', '==', courseId)
    .get();

  const laboratories = snapshot.docs
    .filter((docSnap) => docSnap.data().active !== false)
    .map((docSnap) => {
      const data = docSnap.data();

      return {
        id: docSnap.id,
        name: normalizeText(data.name),
        building: normalizeText(data.building),
        floor: String(data.floor ?? ''),
        latitude: Number(data.latitude) || 0,
        longitude: Number(data.longitude) || 0,
        radius: Number(data.radius) || 0,
        createdAt: dashboardToIso(data.createdAt) || '',
        updatedAt: dashboardToIso(data.updatedAt) || '',
        courseId: data.courseId,
        laboratoryCode: data.laboratoryCode,
        active: data.active !== false,
        updatedBy: data.updatedBy,
      };
    });

  laboratories.sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return res.status(200).json({
    success: true,
    laboratories,
  });
}

/**
 * GET /aslab/dashboard
 *
 * Mengambil ringkasan aktivitas Aslab berdasarkan:
 * - laboratories
 * - laboratory_memberships
 * - schedules
 * - fines
 * - users
 * - courses
 */
async function getAslabDashboardHandler(req, res, deps) {
  const caller = await authenticateAslab(req, deps.auth);

  const courseId = validateCourseId(req.query.courseId);

  assertCourseAccess(caller, courseId);

  const period = normalizeText(req.query.period);
  const dateValue = normalizeText(req.query.date);

  const { startDate, endDate } = getDashboardDateRange(
    period,
    dateValue,
  );

  const firestore = db();

  // Mengambil data berdasarkan mata kuliah yang dikelola.
  const [
    laboratorySnap,
    membershipSnap,
    scheduleSnap,
    fineSnap,
    courseSnap,
  ] = await Promise.all([
    firestore.collection('laboratories')
      .where('courseId', '==', courseId)
      .get(),

    firestore.collection(MEMBERSHIP_COLLECTION)
      .where('courseId', '==', courseId)
      .get(),

    firestore.collection('schedules')
      .where('courseId', '==', courseId)
      .get(),

    firestore.collection('fines')
      .where('courseId', '==', courseId)
      .get(),

    firestore.collection('courses')
      .doc(courseId)
      .get(),
  ]);

  // 1. LABORATORY SUMMARY

  const laboratoryById = new Map();

  let totalLaboratories = 0;

  laboratorySnap.docs.forEach((docSnap) => {
    const laboratory = docSnap.data();

    laboratoryById.set(docSnap.id, laboratory);

    if (laboratory.active !== false) {
      totalLaboratories += 1;
    }
  });

  // 2. ACTIVE STUDENT MEMBERSHIP

  const activeStudentUids = new Set();

  membershipSnap.docs.forEach((docSnap) => {
    const membership = docSnap.data();

    if (
      membership.status === 'active' &&
      membership.memberRole === 'student' &&
      membership.memberUid
    ) {
      activeStudentUids.add(membership.memberUid);
    }
  });

  const totalActiveStudents = activeStudentUids.size;

  // 3. SCHEDULE SUMMARY

  const courseData = courseSnap.exists
    ? courseSnap.data()
    : {};

  const courseName = normalizeText(courseData.name) || courseId;

  const scheduleById = new Map();

  const sessions = [];

  scheduleSnap.docs.forEach((docSnap) => {
    const schedule = docSnap.data();

    scheduleById.set(docSnap.id, schedule);

    const scheduleDate =
      dashboardDateKey(schedule.date) ||
      dashboardDateKey(schedule.startAt);

    if (
      !scheduleDate ||
      scheduleDate < startDate ||
      scheduleDate > endDate
    ) {
      return;
    }

    const laboratory = laboratoryById.get(
      schedule.laboratoryId,
    ) || {};

    const rawStatus = normalizeText(schedule.status).toUpperCase();

    const status =
      rawStatus === 'DIBUKA'
        ? 'DIBUKA'
        : rawStatus === 'SELESAI'
          ? 'SELESAI'
          : 'BELUM_DIBUKA';

    const startAt =
      dashboardToIso(schedule.startAt) ||
      (
        scheduleDate
          ? `${scheduleDate}T${normalizeText(schedule.time) || '00:00'}`
          : undefined
      );

    sessions.push({
      id: docSnap.id,
      courseName:
        normalizeText(schedule.courseName) || courseName,
      className:
        normalizeText(schedule.className) || '-',
      laboratoryName:
        normalizeText(laboratory.name) ||
        normalizeText(schedule.laboratoryName) ||
        '-',
      building:
        normalizeText(laboratory.building) ||
        undefined,
      floor:
        laboratory.floor !== undefined
          ? String(laboratory.floor)
          : undefined,
      startAt,
      endAt: dashboardToIso(schedule.endAt),
      status,
    });
  });

  sessions.sort((a, b) =>
    String(a.startAt || '').localeCompare(
      String(b.startAt || ''),
    ),
  );

  const activeSessions = sessions.filter(
    (item) => item.status === 'DIBUKA',
  ).length;

  const upcomingSessions = sessions.filter(
    (item) => item.status === 'BELUM_DIBUKA',
  ).length;

  const completedSessions = sessions.filter(
    (item) => item.status === 'SELESAI',
  ).length;

  // 4. FINANCIAL SUMMARY FROM FINES

  const fineRecords = fineSnap.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));

  let paidTotal = 0;
  let outstandingTotal = 0;
  let paidCount = 0;
  let unpaidCount = 0;

  fineRecords.forEach((fine) => {
    const amount = Number(fine.amount) || 0;
    const status = normalizeText(fine.status).toLowerCase();

    if (status === 'paid') {
      paidTotal += amount;
      paidCount += 1;
    } else if (status !== 'waived') {
      outstandingTotal += amount;
      unpaidCount += 1;
    }
  });

  // Urutkan tagihan terbaru dan batasi daftar yang dikirim ke frontend.
  fineRecords.sort(
    (a, b) =>
      dashboardTimestamp(b.createdAt) -
      dashboardTimestamp(a.createdAt),
  );

  const visibleFines = fineRecords.slice(0, 50);

  // Ambil profil mahasiswa hanya untuk daftar transaksi yang ditampilkan.
  const studentUids = [
    ...new Set(
      visibleFines
        .map((fine) => fine.studentId)
        .filter(Boolean),
    ),
  ];

  const studentProfiles = new Map();

  await Promise.all(
    studentUids.map(async (uid) => {
      const userSnap = await firestore
        .collection(USERS_COLLECTION)
        .doc(uid)
        .get();

      if (userSnap.exists) {
        studentProfiles.set(uid, userSnap.data());
      }
    }),
  );

  const payments = visibleFines.map((fine) => {
    const student = studentProfiles.get(fine.studentId) || {};

    const laboratory = laboratoryById.get(
      fine.laboratoryId,
    ) || {};

    const schedule = scheduleById.get(
      fine.scheduleId,
    ) || {};

    const rawStatus = normalizeText(fine.status).toLowerCase();

    const status =
      rawStatus === 'paid'
        ? 'paid'
        : rawStatus === 'waived'
          ? 'waived'
          : 'unpaid';

    return {
      id: fine.id,
      studentName:
        normalizeText(fine.studentName) ||
        normalizeText(student.name) ||
        normalizeText(student.displayName) ||
        normalizeText(student.email) ||
        'Praktikan',
      nim:
        normalizeText(fine.nim) ||
        normalizeText(student.nim) ||
        undefined,
      laboratoryName:
        normalizeText(fine.laboratoryName) ||
        normalizeText(laboratory.name) ||
        '-',
      sessionName:
        normalizeText(fine.sessionName) ||
        normalizeText(schedule.className) ||
        normalizeText(schedule.courseName) ||
        'Praktikum',
      amount: Number(fine.amount) || 0,
      status,
      createdAt: dashboardToIso(fine.createdAt),
      paidAt: dashboardToIso(fine.paidAt),
    };
  });

  // 5. RESPONSE

  return res.status(200).json({
    totalLaboratories,
    totalActiveStudents,

    activeSessions,
    upcomingSessions,
    completedSessions,

    sessions,

    finance: {
      paidTotal,
      outstandingTotal,
      paidCount,
      unpaidCount,
      payments,
    },
  });
}


/**
 * Router utama Laboratory Membership.
 *
 * GET  /memberships/candidates
 * GET  /memberships
 * POST /memberships/assign
 * POST /memberships/import
 * POST /memberships/transfer
 */
async function handleMembershipHttpRequest(req, res, deps = {}) {
  try {
    const auth = deps.auth || admin.auth();

    if (req.method === 'OPTIONS') {
      return res.status(204).send('');
    }

    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

    // Buat request baru agar query parameter tidak mengubah
    // properti bawaan request Cloud Functions.
    const routeReq = {
      method: req.method,
      headers: req.headers,
      body: req.body || {},
      query: Object.fromEntries(parsedUrl.searchParams.entries()),
      url: req.url,
    };

    const handlerDeps = { ...deps, auth };

    if (
      req.method === 'GET' &&
      pathname.endsWith('/aslab/dashboard')
    ) {
      return await getAslabDashboardHandler(
        routeReq,
        res,
        handlerDeps,
      );
    }

    if (
      req.method === 'GET' &&
      pathname.endsWith('/aslab/laboratories')
    ) {
      return await listScopedLaboratoriesHandler(
        routeReq,
        res,
        handlerDeps,
      );
    }

    if (
      req.method === 'GET' &&
      pathname.endsWith('/memberships/candidates')
    ) {
      return await searchMembershipCandidates(
        routeReq,
        res,
        handlerDeps,
      );
    }

    if (
      req.method === 'GET' &&
      pathname.endsWith('/memberships')
    ) {
      return await listMemberships(
        routeReq,
        res,
        handlerDeps,
      );
    }

    if (
      req.method === 'POST' &&
      pathname.endsWith('/memberships/assign')
    ) {
      return await assignMemberHandler(
        routeReq,
        res,
        handlerDeps,
      );
    }

    if (
      req.method === 'POST' &&
      pathname.endsWith('/memberships/import')
    ) {
      return await importMembershipsHandler(
        routeReq,
        res,
        handlerDeps,
      );
    }

    if (
      req.method === 'POST' &&
      pathname.endsWith('/memberships/transfer')
    ) {
      return await transferMembershipHandler(
        routeReq,
        res,
        handlerDeps,
      );
    }

    return res.status(404).json({
      success: false,
      code: 'ENDPOINT_NOT_FOUND',
      message: 'Endpoint membership tidak ditemukan.',
    });
  } catch (error) {
    return sendError(res, error);
  }
}

module.exports = {
  handleMembershipHttpRequest,
};