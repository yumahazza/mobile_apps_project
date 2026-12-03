
const fs = require('node:fs');
const admin = require('firebase-admin');

function loadAdminCredential() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return admin.credential.cert(
      JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
    );
  }

  const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (credentialPath && fs.existsSync(credentialPath)) {
    return admin.credential.cert(
      JSON.parse(fs.readFileSync(credentialPath, 'utf8')),
    );
  }

  // Supports local Google Application Default Credentials when configured.
  return admin.credential.applicationDefault();
}

admin.initializeApp({
  credential: loadAdminCredential(),
  projectId: 'ppk-praktikum-2a6ab',
});

const db = admin.firestore();

const ASLAB_EMAIL = 'aslab@gmail.com';
const APPLY = process.argv.includes('--apply');

function makeCourseId(name) {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function migrate() {
  console.log('=== MIGRASI COURSE ID ===');
  console.log('MODE:', APPLY ? 'APPLY' : 'DRY RUN');

  const [schedulesSnap, usersSnap] = await Promise.all([
    db.collection('schedules').get(),
    db.collection('users')
      .where('email', '==', ASLAB_EMAIL)
      .get(),
  ]);

  const schedules = schedulesSnap.docs;

  const aslabs = usersSnap.docs.filter(
    doc => doc.data().role === 'aslab'
  );

  if (aslabs.length !== 1) {
    throw new Error(
      `Akun Aslab harus tepat satu. Ditemukan: ${aslabs.length}`
    );
  }

  const aslab = aslabs[0];
  const courseMap = new Map();
  const updates = [];

  // 1. Buat pemetaan semua mata kuliah.
  for (const schedule of schedules) {
    const name = String(
      schedule.data().courseName || ''
    ).trim();

    if (!name) {
      console.warn(
        'Jadwal tanpa courseName dilewati:',
        schedule.id
      );
      continue;
    }

    const courseId = makeCourseId(name);

    if (!courseId) {
      throw new Error(
        `Course ID tidak valid: ${schedule.id}`
      );
    }

    const existingName = courseMap.get(courseId);

    if (
      existingName &&
      existingName.toLowerCase() !== name.toLowerCase()
    ) {
      throw new Error(
        `Konflik nama mata kuliah: ${existingName} dan ${name}`
      );
    }

    courseMap.set(courseId, name);
  }

  // 2. Perbarui seluruh jadwal.
  for (const schedule of schedules) {
    const data = schedule.data();
    const name = String(data.courseName || '').trim();

    if (!name) continue;

    const courseId = makeCourseId(name);

    if (
      data.courseId &&
      data.courseId !== courseId
    ) {
      throw new Error(
        `Konflik courseId jadwal ${schedule.id}: ${data.courseId}`
      );
    }

    if (data.courseId !== courseId) {
      updates.push({
        ref: schedule.ref,
        data: { courseId },
      });
    }
  }

  // 3. Hubungkan semua mata kuliah dengan akun Aslab.
  const allCourseIds = [...courseMap.keys()];

  const existingIds = Array.isArray(
    aslab.data().courseIds
  )
    ? aslab.data().courseIds
    : [];

  const mergedIds = [
    ...new Set([...existingIds, ...allCourseIds]),
  ];

  updates.push({
    ref: aslab.ref,
    data: { courseIds: mergedIds },
  });

  // 4. Tampilkan hasil pemeriksaan.
  console.log('\n=== HASIL PEMERIKSAAN ===');
  console.log('Total jadwal:', schedules.length);
  console.log('Total mata kuliah:', courseMap.size);
  console.log('Total courseId Aslab:', mergedIds.length);
  console.log('Dokumen yang diperbarui:', updates.length);

  console.log('\nDaftar mata kuliah:');

  for (const [id, name] of courseMap) {
    console.log(`${name} => ${id}`);
  }

  console.log('\nAkun Aslab:', ASLAB_EMAIL);
  console.log('UID:', aslab.id);

  if (!APPLY) {
    console.log('\nDRY RUN BERHASIL.');
    console.log('Belum ada data yang diubah.');
    return;
  }

  // 5. Commit batch.
  for (let i = 0; i < updates.length; i += 450) {
    const batch = db.batch();

    for (const item of updates.slice(i, i + 450)) {
      batch.update(item.ref, item.data);
    }

    await batch.commit();
  }

  console.log('\nMIGRASI BERHASIL!');
  console.log('Seluruh jadwal telah diperbarui.');
  console.log('Seluruh mata kuliah telah diberikan ke Aslab.');
  console.log('Data laboratorium tidak diubah.');
}

migrate()
  .catch(error => {
    console.error('\nMIGRASI GAGAL:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await admin.app().delete();
  });
