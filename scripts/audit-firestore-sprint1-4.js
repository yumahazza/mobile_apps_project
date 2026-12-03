/**
 * Read-only audit database Firestore PPK Sprint 1-4.
 * Tidak mengubah dokumen. Jalankan dengan Firebase Admin credential/ADC.
 *
 *   node scripts/audit-firestore-sprint1-4.js
 */
const fs = require('node:fs');
const path = require('node:path');

function loadAdminSdk() {
  const modulePath = require.resolve('firebase-admin', {
    paths: [path.join(__dirname, '..', 'functions'), __dirname],
  });
  return require(modulePath);
}
function loadCredential(admin) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
  }
  const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(__dirname, '..', 'functions', 'serviceAccountKey.json');
  if (fs.existsSync(credentialPath)) {
    return admin.credential.cert(JSON.parse(fs.readFileSync(credentialPath, 'utf8')));
  }
  return admin.credential.applicationDefault();
}
const REQUIRED = [
  'users', 'courses', 'classes', 'laboratories', 'laboratory_memberships',
  'membership_history', 'schedules', 'attendances', 'leave_requests',
  'feedbacks', 'fines', 'payments', 'payment_webhook_events', 'notifications',
];
const text = (v) => typeof v === 'string' ? v.trim() : '';
const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);

async function main() {
  const admin = loadAdminSdk();
  const projectId = process.env.GCLOUD_PROJECT ||
    process.env.GOOGLE_CLOUD_PROJECT || 'ppk-praktikum-2a6ab';
  if (!admin.apps.length) admin.initializeApp({ credential: loadCredential(admin), projectId });
  try {
    const db = admin.firestore();
    const collections = await db.listCollections();
    const existingCollections = new Set(collections.map((c) => c.id));
    const snapshots = {};
    for (const name of REQUIRED) {
      snapshots[name] = await db.collection(name).limit(5001).get();
    }

    const globalFinePolicySnap = await db.collection('app_settings').doc('attendance_policy').get();
    const findings = [];
    const summary = {};
    if (!globalFinePolicySnap.exists) {
      findings.push({ severity: 'WARN', area: 'app_settings/attendance_policy', issue: 'Kebijakan presensi global belum dibuat. Aslab perlu menyimpan grace period (default 15 menit) dan denda positif sebelum sesi baru dibuka.' });
    } else {
      const policy = globalFinePolicySnap.data() || {};
      const grace = policy.globalGracePeriodMinutes;
      const amount = policy.globalFineAmountIdr;
      if (!Number.isSafeInteger(grace) || grace < 0 || grace > 180) {
        findings.push({ severity: 'ERROR', area: 'app_settings/attendance_policy', issue: 'globalGracePeriodMinutes harus integer 0–180; nilai awal yang disepakati 15.' });
      }
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        findings.push({ severity: 'ERROR', area: 'app_settings/attendance_policy', issue: 'globalFineAmountIdr harus bilangan bulat rupiah positif tanpa batas maksimum aplikasi.' });
      }
    }
    for (const name of REQUIRED) {
      const snap = snapshots[name];
      summary[name] = { countAtLeast: snap.size, truncated: snap.size > 5000, exists: existingCollections.has(name) };
      if (!existingCollections.has(name)) {
        findings.push({ severity: ['courses', 'membership_history'].includes(name) ? 'WARN' : 'INFO', area: name, issue: 'Koleksi belum ada dokumen (Firestore membuat koleksi saat dokumen pertama ditulis).' });
      }
    }

    const users = new Map(snapshots.users.docs.map((d) => [d.id, d.data() || {}]));
    const courses = new Map(snapshots.courses.docs.map((d) => [d.id, d.data() || {}]));
    const classes = new Map(snapshots.classes.docs.map((d) => [d.id, d.data() || {}]));
    const labs = new Map(snapshots.laboratories.docs.map((d) => [d.id, d.data() || {}]));
    const memberships = snapshots.laboratory_memberships.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    const schedules = snapshots.schedules.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    const histories = snapshots.membership_history.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));

    for (const [uid, user] of users) {
      if (!['aslab', 'assistant', 'student'].includes(user.role)) {
        findings.push({ severity: 'ERROR', area: 'users', id: uid, issue: `Role tidak dikenal: ${String(user.role)}` });
      }
      if (user.role === 'aslab') {
        if (!Array.isArray(user.courseIds) || user.courseIds.length === 0) {
          findings.push({ severity: 'ERROR', area: 'users', id: uid, issue: 'Aslab tidak memiliki courseIds.' });
        } else {
          for (const courseId of user.courseIds) {
            if (!courses.has(courseId)) {
              findings.push({ severity: 'WARN', area: 'courses', id: courseId, issue: `Master course belum dibuat (dirujuk Aslab ${uid}).` });
            }
          }
        }
      }
    }

    const activeAsprakByLab = new Map();
    for (const membership of memberships) {
      const lab = labs.get(text(membership.laboratoryId));
      const user = users.get(text(membership.memberUid));
      if (!text(membership.courseId) || !text(membership.laboratoryId) || !text(membership.memberUid)) {
        findings.push({ severity: 'ERROR', area: 'laboratory_memberships', id: membership.id, issue: 'Field courseId/laboratoryId/memberUid kosong.' });
      }
      if (!lab) {
        findings.push({ severity: 'ERROR', area: 'laboratory_memberships', id: membership.id, issue: 'Referensi laboratoryId tidak ditemukan.' });
      } else if (lab.courseId !== membership.courseId) {
        findings.push({ severity: 'ERROR', area: 'laboratory_memberships', id: membership.id, issue: 'courseId membership tidak sama dengan courseId laboratorium.' });
      }
      if (!user) {
        findings.push({ severity: 'WARN', area: 'laboratory_memberships', id: membership.id, issue: 'Profil users/{memberUid} tidak ditemukan.' });
      }
      if (membership.status === 'active' && membership.memberRole === 'asprak') {
        const list = activeAsprakByLab.get(membership.laboratoryId) || new Set();
        list.add(membership.memberUid);
        activeAsprakByLab.set(membership.laboratoryId, list);
      }
    }

    for (const [labId, lab] of labs) {
      const requiredFields = ['courseId', 'laboratoryCode', 'active', 'assignedAssistantIds', 'assignedStudentIds'];
      for (const field of requiredFields) {
        if (!has(lab, field)) findings.push({ severity: 'ERROR', area: 'laboratories', id: labId, issue: `Field ${field} belum ada.` });
      }
      if (text(lab.courseId) && !courses.has(lab.courseId)) {
        findings.push({ severity: 'WARN', area: 'courses', id: lab.courseId, issue: `Dokumen course belum ada untuk laboratorium ${labId}.` });
      }
      const expected = [...(activeAsprakByLab.get(labId) || new Set())].sort();
      const actual = Array.isArray(lab.assignedAssistantIds) ? [...lab.assignedAssistantIds].sort() : [];
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        findings.push({ severity: 'ERROR', area: 'laboratories', id: labId, issue: `assignedAssistantIds tidak sinkron. Expected=${JSON.stringify(expected)} Actual=${JSON.stringify(actual)}` });
      }
      const activeStudents = memberships
        .filter((m) => m.status === 'active' && m.memberRole === 'student' && m.laboratoryId === labId)
        .map((m) => m.memberUid)
        .filter(Boolean)
        .sort();
      const actualStudents = Array.isArray(lab.assignedStudentIds) ? [...lab.assignedStudentIds].sort() : [];
      if (JSON.stringify(activeStudents) !== JSON.stringify(actualStudents)) {
        findings.push({ severity: 'ERROR', area: 'laboratories', id: labId, issue: `assignedStudentIds tidak sinkron. Expected=${JSON.stringify(activeStudents)} Actual=${JSON.stringify(actualStudents)}` });
      }
    }

    for (const schedule of schedules) {
      const lab = labs.get(text(schedule.laboratoryId));
      const classRecord = classes.get(text(schedule.classId));
      if (!text(schedule.classId)) {
        findings.push({ severity: 'WARN', area: 'schedules', id: schedule.id, issue: 'classId belum terhubung ke master classes; perlu mapping saat migrasi.' });
      } else if (!classRecord) {
        findings.push({ severity: 'ERROR', area: 'schedules', id: schedule.id, issue: 'Referensi classId tidak ditemukan pada koleksi classes.' });
      } else if (classRecord.courseId !== schedule.courseId) {
        findings.push({ severity: 'ERROR', area: 'schedules', id: schedule.id, issue: 'courseId master kelas tidak sama dengan courseId jadwal.' });
      }
      if (!text(schedule.laboratoryId) || !text(schedule.courseId)) {
        findings.push({ severity: 'ERROR', area: 'schedules', id: schedule.id, issue: 'laboratoryId/courseId belum lengkap.' });
      }
      if (!lab) {
        findings.push({ severity: 'ERROR', area: 'schedules', id: schedule.id, issue: 'Laboratorium jadwal tidak ditemukan.' });
      } else if (lab.courseId !== schedule.courseId) {
        findings.push({ severity: 'ERROR', area: 'schedules', id: schedule.id, issue: 'courseId jadwal tidak sama dengan courseId laboratorium.' });
      } else {
        const assistantIds = Array.isArray(lab.assignedAssistantIds) ? lab.assignedAssistantIds : [];
        if (!assistantIds.includes(schedule.assistantId)) {
          findings.push({ severity: 'ERROR', area: 'schedules', id: schedule.id, issue: 'assistantId jadwal tidak tercatat sebagai Asprak aktif pada laboratorium.' });
        }
        const assignedStudents = new Set(Array.isArray(lab.assignedStudentIds) ? lab.assignedStudentIds : []);
        if (Array.isArray(schedule.enrolledStudents)) {
          for (const uid of schedule.enrolledStudents) {
            if (!assignedStudents.has(uid)) {
              findings.push({ severity: 'ERROR', area: 'schedules', id: schedule.id, issue: `Praktikan ${uid} tidak termasuk membership aktif laboratorium.` });
            }
          }
        }
      }
      if (!schedule.startAt) findings.push({ severity: 'WARN', area: 'schedules', id: schedule.id, issue: 'startAt belum ada; mesin grace period tidak dapat mengandalkan waktu resmi.' });
      if (Array.isArray(schedule.enrolledStudents)) {
        for (const uid of schedule.enrolledStudents) {
          if (!users.has(uid)) findings.push({ severity: 'WARN', area: 'schedules', id: schedule.id, issue: `Praktikan ${uid} tidak ditemukan di users.` });
        }
      }
    }

    for (const membership of memberships) {
      if (membership.status === 'transferred' && membership.transferredTo) {
        const hasHistory = histories.some((h) =>
          h.eventType === 'TRANSFERRED' &&
          (h.membershipId === membership.id || h.memberUid === membership.memberUid) &&
          h.fromLaboratoryId === membership.laboratoryId &&
          h.toLaboratoryId === membership.transferredTo,
        );
        if (!hasHistory) findings.push({ severity: 'WARN', area: 'membership_history', id: membership.id, issue: 'Transfer lama belum memiliki event audit history.' });
      }
    }

    for (const fineDoc of snapshots.fines.docs) {
      const fine = fineDoc.data() || {};
      for (const field of ['studentId', 'scheduleId', 'laboratoryId', 'courseId', 'amount', 'status']) {
        if (!has(fine, field)) findings.push({ severity: 'ERROR', area: 'fines', id: fineDoc.id, issue: `Field ${field} belum ada.` });
      }
      if (!Number.isInteger(fine.amount) || fine.amount <= 0) {
        findings.push({ severity: 'ERROR', area: 'fines', id: fineDoc.id, issue: 'amount harus integer IDR positif.' });
      }
    }

    for (const paymentDoc of snapshots.payments.docs) {
      const payment = paymentDoc.data() || {};
      for (const field of ['fineId', 'studentId', 'orderId', 'amount', 'status']) {
        if (!has(payment, field)) findings.push({ severity: 'WARN', area: 'payments', id: paymentDoc.id, issue: `Field ${field} belum ada.` });
      }
    }

    const counts = findings.reduce((acc, item) => {
      acc[item.severity] = (acc[item.severity] || 0) + 1;
      return acc;
    }, {});
    console.log('=== FIRESTORE PPK SPRINT 1-4 AUDIT (READ ONLY) ===');
    console.log('Project:', projectId);
    console.log('Collection counts:', JSON.stringify(summary, null, 2));
    console.log('Findings:', JSON.stringify(counts, null, 2));
    console.log(JSON.stringify(findings, null, 2));
    console.log('Tidak ada dokumen yang diubah.');
  } finally {
    await admin.app().delete();
  }
}

main().catch((error) => {
  console.error('[audit-firestore-sprint1-4] GAGAL:', error.message || error);
  process.exitCode = 1;
});
