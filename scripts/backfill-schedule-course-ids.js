/**
 * Backfill courseId on existing schedules using their linked laboratory.
 *
 * Default mode is DRY RUN. To write:
 *   Emulator: set FIRESTORE_EMULATOR_HOST and GCLOUD_PROJECT, then add --apply
 *   Production: configure a service account and add BOTH --apply --allow-production
 *
 * This preserves existing schedule data and skips missing/mismatched laboratory links.
 */

const fs = require('fs');
const path = require('path');

function loadAdminSdk() {
  const modulePath = require.resolve('firebase-admin', {
    paths: [path.join(__dirname, '..', 'functions'), __dirname],
  });
  return require(modulePath);
}

function loadServiceAccount(admin) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return admin.credential.cert(
      JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
    );
  }

  const credentialPath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(__dirname, '..', 'functions', 'serviceAccountKey.json');

  if (fs.existsSync(credentialPath)) {
    return admin.credential.cert(
      JSON.parse(fs.readFileSync(credentialPath, 'utf8')),
    );
  }

  throw new Error(
    'Service account tidak ditemukan. Atur GOOGLE_APPLICATION_CREDENTIALS atau FIREBASE_SERVICE_ACCOUNT_JSON.',
  );
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  const allowProduction = args.has('--allow-production');
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  const projectId =
    process.env.GCLOUD_PROJECT ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    'ppk-praktikum-2a6ab';

  if (!emulatorHost && !allowProduction) {
    throw new Error(
      'Aksi dihentikan: target bukan Firestore Emulator. Untuk production, gunakan --allow-production secara sadar.',
    );
  }

  if (!emulatorHost && apply && !allowProduction) {
    throw new Error('Penulisan ke production memerlukan --allow-production.');
  }

  const admin = loadAdminSdk();

  if (!admin.apps.length) {
    if (emulatorHost) {
      admin.initializeApp({ projectId });
    } else {
      admin.initializeApp({
        credential: loadServiceAccount(admin),
        projectId,
      });
    }
  }

  const db = admin.firestore();
  const [laboratoriesSnap, schedulesSnap] = await Promise.all([
    db.collection('laboratories').get(),
    db.collection('schedules').get(),
  ]);

  const laboratoriesById = new Map(
    laboratoriesSnap.docs.map((docSnap) => [
      docSnap.id,
      docSnap.data() || {},
    ]),
  );

  const planned = [];
  const skipped = [];
  const conflicts = [];

  for (const scheduleDoc of schedulesSnap.docs) {
    const schedule = scheduleDoc.data() || {};
    const laboratoryId =
      typeof schedule.laboratoryId === 'string'
        ? schedule.laboratoryId.trim()
        : '';

    if (!laboratoryId) continue;

    const laboratory = laboratoriesById.get(laboratoryId);

    if (!laboratory) {
      skipped.push({
        scheduleId: scheduleDoc.id,
        reason: `Laboratorium ${laboratoryId} tidak ditemukan`,
      });
      continue;
    }

    const courseId =
      typeof laboratory.courseId === 'string'
        ? laboratory.courseId.trim()
        : '';

    if (!courseId) {
      skipped.push({
        scheduleId: scheduleDoc.id,
        reason: `Laboratorium ${laboratoryId} belum memiliki courseId`,
      });
      continue;
    }

    const existingCourseId =
      typeof schedule.courseId === 'string'
        ? schedule.courseId.trim()
        : '';

    if (existingCourseId && existingCourseId !== courseId) {
      conflicts.push({
        scheduleId: scheduleDoc.id,
        existingCourseId,
        laboratoryCourseId: courseId,
      });
      continue;
    }

    if (existingCourseId === courseId) continue;

    planned.push({
      ref: scheduleDoc.ref,
      scheduleId: scheduleDoc.id,
      laboratoryId,
      courseId,
    });
  }

  console.log('===== BACKFILL SCHEDULE COURSE IDS =====');
  console.log('Project:', projectId);
  console.log('Target:', emulatorHost ? `EMULATOR ${emulatorHost}` : 'PRODUCTION');
  console.log('Jadwal diperiksa:', schedulesSnap.size);
  console.log('Akan diperbarui:', planned.length);
  console.log('Dilewati:', skipped.length);
  console.log('Konflik:', conflicts.length);

  if (skipped.length) {
    console.log('\nContoh data dilewati:');
    console.log(JSON.stringify(skipped.slice(0, 10), null, 2));
  }

  if (conflicts.length) {
    console.log('\nKONFLIK courseId (tidak diubah):');
    console.log(JSON.stringify(conflicts, null, 2));
  }

  if (!apply) {
    console.log('\nDRY RUN: tidak ada data yang diubah. Tambahkan --apply untuk menerapkan.');
    return;
  }

  if (conflicts.length) {
    throw new Error(
      'Migrasi dibatalkan karena ditemukan konflik courseId. Periksa daftar konflik terlebih dahulu.',
    );
  }

  for (let offset = 0; offset < planned.length; offset += 450) {
    const chunk = planned.slice(offset, offset + 450);
    const batch = db.batch();

    for (const item of chunk) {
      batch.update(item.ref, {
        courseId: item.courseId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    await batch.commit();
  }

  console.log(`\nSELESAI: ${planned.length} jadwal berhasil diperbarui.`);
}

main().catch((error) => {
  console.error('BACKFILL GAGAL:', error.message || error);
  process.exitCode = 1;
});
