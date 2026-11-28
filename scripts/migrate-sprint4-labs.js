/* global __dirname */
/**
 * Yuma — Script Admin Idempotent untuk Migrasi Master Laboratorium Legacy Sprint 3 ke Sprint 4 (S4-Y01)
 *
 * Mengisi `courseId`, `laboratoryCode`, `gracePeriodMinutes`, `fineAmount`, dan `active`
 * pada dokumen koleksi `laboratories` dari Sprint 3 berdasarkan file mapping yang disetujui PM (Lintang),
 * dengan tetap MEMPERTAHANKAN ID dokumen lama agar relasi `laboratoryId` pada jadwal & histori presensi tidak putus.
 *
 * Kredensial Service Account (mengikuti pola `functions/worker.js`, TIDAK pernah di-commit ke Git):
 * - Env `FIREBASE_SERVICE_ACCOUNT_JSON`, ATAU
 * - Env `GOOGLE_APPLICATION_CREDENTIALS`, ATAU
 * - File lokal `functions/serviceAccountKey.json`
 *
 * Contoh penggunaan CLI:
 * 1. Ekspor kerangka lab lama yang belum termigrasi (untuk diisi PM):
 *    node scripts/migrate-sprint4-labs.js --export-unmigrated
 *
 * 2. Simulasi tanpa menulis ke Firestore (default --dry-run):
 *    node scripts/migrate-sprint4-labs.js --mapping scripts/lab-migration-mapping.example.json --dry-run
 *
 * 3. Terapkan migrasi secara idempotent ke Firestore:
 *    node scripts/migrate-sprint4-labs.js --mapping scripts/lab-migration-mapping.json --apply
 */

const fs = require('fs');
const path = require('path');

const LAB_CODE_PATTERN = /^(?=.*[A-Z0-9])[A-Z0-9-]{2,20}$/;
const MIN_GRACE_MINUTES = 0;
const MAX_GRACE_MINUTES = 180;
const MIN_FINE_IDR = 10000;
const MAX_FINE_IDR = 50000;
const MIN_RADIUS_METERS = 5;
const MAX_RADIUS_METERS = 5000;

function normalizeLabCode(raw) {
  return String(raw ?? '')
    .trim()
    .toUpperCase();
}

function validateMappingEntry(entry, index) {
  const prefix = `Entri mapping #${index + 1}`;
  if (!entry || typeof entry !== 'object') {
    return `${prefix}: format objek tidak valid.`;
  }

  const laboratoryId = String(entry.laboratoryId ?? '').trim();
  if (!laboratoryId) {
    return `${prefix}: "laboratoryId" wajib diisi.`;
  }

  const courseId = String(entry.courseId ?? '').trim();
  if (!courseId || courseId.length > 80 || /[\s/]/.test(courseId)) {
    return `${prefix} (${laboratoryId}): "courseId" wajib diisi tanpa spasi atau garis miring.`;
  }

  const laboratoryCode = normalizeLabCode(entry.laboratoryCode);
  if (!LAB_CODE_PATTERN.test(laboratoryCode)) {
    return `${prefix} (${laboratoryId}): "laboratoryCode" harus 2–20 karakter huruf kapital A–Z, angka 0–9, atau "-".`;
  }

  const grace = entry.gracePeriodMinutes;
  if (
    typeof grace !== 'number' ||
    !Number.isInteger(grace) ||
    grace < MIN_GRACE_MINUTES ||
    grace > MAX_GRACE_MINUTES
  ) {
    return `${prefix} (${laboratoryId}): "gracePeriodMinutes" harus bilangan bulat ${MIN_GRACE_MINUTES}–${MAX_GRACE_MINUTES}.`;
  }

  const fine = entry.fineAmount;
  if (
    typeof fine !== 'number' ||
    !Number.isInteger(fine) ||
    fine < MIN_FINE_IDR ||
    fine > MAX_FINE_IDR
  ) {
    return `${prefix} (${laboratoryId}): "fineAmount" harus bilangan bulat Rp10.000–Rp50.000.`;
  }

  if (entry.active !== undefined && typeof entry.active !== 'boolean') {
    return `${prefix} (${laboratoryId}): "active" harus bertipe boolean bila disertakan.`;
  }

  return null;
}

/**
 * Fungsi murni perencana migrasi (dapat diuji unit test tanpa koneksi Firebase).
 *
 * @param {Array<{ id: string, [key: string]: any }>} existingDocs Dokumen `laboratories` saat ini
 * @param {Array<{ laboratoryId: string, courseId: string, laboratoryCode: string, gracePeriodMinutes: number, fineAmount: number, active?: boolean }>} mappingEntries Daftar pemetaan dari PM
 */
function planLaboratoryMigration(existingDocs, mappingEntries) {
  const errors = [];

  if (!Array.isArray(mappingEntries) || mappingEntries.length === 0) {
    return {
      ok: false,
      errors: ['Daftar mapping kosong. Sediakan minimal satu entri laboratorium.'],
      actions: [],
      summary: { totalMapped: 0, toUpdate: 0, skippedIdentical: 0, missingInDb: 0 },
    };
  }

  const existingById = new Map();
  const occupiedCourseCodeToDocId = new Map();

  for (const docItem of existingDocs || []) {
    existingById.set(docItem.id, docItem);
    const existingCourse = String(docItem.courseId ?? '').trim();
    const existingCode = normalizeLabCode(docItem.laboratoryCode);
    if (existingCourse && existingCode) {
      occupiedCourseCodeToDocId.set(`${existingCourse}__${existingCode}`, docItem.id);
    }
  }

  const seenLabIds = new Set();
  const seenTargetKeys = new Map();
  const actions = [];
  let toUpdate = 0;
  let skippedIdentical = 0;
  let missingInDb = 0;

  mappingEntries.forEach((rawEntry, idx) => {
    const entryError = validateMappingEntry(rawEntry, idx);
    if (entryError) {
      errors.push(entryError);
      return;
    }

    const laboratoryId = String(rawEntry.laboratoryId).trim();
    const courseId = String(rawEntry.courseId).trim();
    const laboratoryCode = normalizeLabCode(rawEntry.laboratoryCode);
    const gracePeriodMinutes = rawEntry.gracePeriodMinutes;
    const fineAmount = rawEntry.fineAmount;
    const active = rawEntry.active !== false;

    if (seenLabIds.has(laboratoryId)) {
      errors.push(`Duplikasi "laboratoryId" di dalam file mapping: "${laboratoryId}".`);
      return;
    }
    seenLabIds.add(laboratoryId);

    const compositeKey = `${courseId}__${laboratoryCode}`;
    if (seenTargetKeys.has(compositeKey)) {
      errors.push(
        `Konflik kode di dalam file mapping: pasangan (${courseId}, ${laboratoryCode}) dipakai oleh "${seenTargetKeys.get(compositeKey)}" dan "${laboratoryId}".`,
      );
      return;
    }
    seenTargetKeys.set(compositeKey, laboratoryId);

    const currentOwnerId = occupiedCourseCodeToDocId.get(compositeKey);
    if (currentOwnerId && currentOwnerId !== laboratoryId) {
      errors.push(
        `Konflik dengan dokumen Firestore existing: pasangan (${courseId}, ${laboratoryCode}) sudah dimiliki oleh dokumen "${currentOwnerId}".`,
      );
      return;
    }

    const existingDoc = existingById.get(laboratoryId);
    if (!existingDoc) {
      missingInDb += 1;
      actions.push({
        laboratoryId,
        status: 'missing_in_db',
        reason: 'Dokumen laboratoryId tidak ditemukan di koleksi laboratories.',
      });
      return;
    }

    const existingRadius = Number(existingDoc.radius);
    if (
      !Number.isFinite(existingRadius) ||
      existingRadius < MIN_RADIUS_METERS ||
      existingRadius > MAX_RADIUS_METERS
    ) {
      errors.push(
        `Dokumen "${laboratoryId}" memiliki radius tidak valid (${existingDoc.radius}). Perbaiki radius antara ${MIN_RADIUS_METERS}–${MAX_RADIUS_METERS}m terlebih dahulu.`,
      );
      return;
    }

    const alreadyIdentical =
      String(existingDoc.courseId ?? '').trim() === courseId &&
      normalizeLabCode(existingDoc.laboratoryCode) === laboratoryCode &&
      existingDoc.gracePeriodMinutes === gracePeriodMinutes &&
      existingDoc.fineAmount === fineAmount &&
      (existingDoc.active !== false) === active;

    if (alreadyIdentical) {
      skippedIdentical += 1;
      actions.push({
        laboratoryId,
        name: String(existingDoc.name ?? ''),
        status: 'skip_identical',
        patch: null,
      });
      return;
    }

    toUpdate += 1;
    actions.push({
      laboratoryId,
      name: String(existingDoc.name ?? ''),
      status: 'update',
      patch: {
        courseId,
        laboratoryCode,
        gracePeriodMinutes,
        fineAmount,
        active,
      },
    });
  });

  return {
    ok: errors.length === 0,
    errors,
    actions,
    summary: {
      totalMapped: mappingEntries.length,
      toUpdate,
      skippedIdentical,
      missingInDb,
    },
  };
}

function loadAdminSdk() {
  const adminModulePath = require.resolve('firebase-admin', {
    paths: [path.join(__dirname, '..', 'functions'), __dirname],
  });
  return require(adminModulePath);
}

function loadServiceAccountCredential(admin) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const parsed = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    return admin.credential.cert(parsed);
  }

  const candidatePath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(__dirname, '..', 'functions', 'serviceAccountKey.json');

  if (fs.existsSync(candidatePath)) {
    const raw = fs.readFileSync(candidatePath, 'utf8');
    return admin.credential.cert(JSON.parse(raw));
  }

  throw new Error(
    'Kredensial Firebase Service Account belum ditemukan.\n' +
      'Simpan private key sebagai `functions/serviceAccountKey.json` atau set env GOOGLE_APPLICATION_CREDENTIALS.',
  );
}

function parseCliArgs(argv) {
  const args = {
    exportUnmigrated: false,
    apply: false,
    mappingPath: '',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--export-unmigrated') {
      args.exportUnmigrated = true;
    } else if (token === '--apply') {
      args.apply = true;
    } else if (token === '--dry-run') {
      args.apply = false;
    } else if (token === '--mapping' && argv[i + 1]) {
      args.mappingPath = argv[i + 1];
      i += 1;
    }
  }

  return args;
}

async function runCli() {
  const args = parseCliArgs(process.argv.slice(2));

  if (!args.exportUnmigrated && !args.mappingPath) {
    console.log(
      'Penggunaan:\n' +
        '  node scripts/migrate-sprint4-labs.js --export-unmigrated\n' +
        '  node scripts/migrate-sprint4-labs.js --mapping <file.json> [--dry-run | --apply]',
    );
    return;
  }

  const admin = loadAdminSdk();
  if (!admin.apps.length) {
    const credential = loadServiceAccountCredential(admin);
    admin.initializeApp({ credential });
  }

  const db = admin.firestore();
  const snapshot = await db.collection('laboratories').get();
  const existingDocs = snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));

  if (args.exportUnmigrated) {
    const unmigrated = existingDocs
      .filter(
        (item) =>
          !String(item.courseId ?? '').trim() ||
          !normalizeLabCode(item.laboratoryCode) ||
          typeof item.gracePeriodMinutes !== 'number' ||
          typeof item.fineAmount !== 'number',
      )
      .map((item, idx) => ({
        laboratoryId: item.id,
        legacyName: String(item.name ?? ''),
        building: String(item.building ?? ''),
        courseId: 'ISI_COURSE_ID',
        laboratoryCode: `LAB-${String(idx + 1).padStart(2, '0')}`,
        gracePeriodMinutes: 10,
        fineAmount: 15000,
        active: true,
      }));

    console.log(JSON.stringify({ mappings: unmigrated }, null, 2));
    return;
  }

  const resolvedMappingPath = path.resolve(process.cwd(), args.mappingPath);
  if (!fs.existsSync(resolvedMappingPath)) {
    throw new Error(`File mapping tidak ditemukan: ${resolvedMappingPath}`);
  }

  const rawJson = JSON.parse(fs.readFileSync(resolvedMappingPath, 'utf8'));
  const mappingEntries = Array.isArray(rawJson) ? rawJson : rawJson.mappings;

  const plan = planLaboratoryMigration(existingDocs, mappingEntries);

  console.log('=== RENCANA MIGRASI LABORATORIUM SPRINT 4 ===');
  console.log(`Mode           : ${args.apply ? 'APPLY (MENULIS FIRESTORE)' : 'DRY-RUN (SIMULASI AMAN)'}`);
  console.log(`Total entri    : ${plan.summary.totalMapped}`);
  console.log(`Akan diupdate  : ${plan.summary.toUpdate}`);
  console.log(`Skip identik   : ${plan.summary.skippedIdentical}`);
  console.log(`ID tidak ada   : ${plan.summary.missingInDb}`);

  for (const act of plan.actions) {
    if (act.status === 'update') {
      console.log(
        `  [UPDATE] ${act.laboratoryId} (${act.name}) -> course=${act.patch.courseId}, code=${act.patch.laboratoryCode}, grace=${act.patch.gracePeriodMinutes}m, fine=Rp${act.patch.fineAmount}`,
      );
    } else if (act.status === 'skip_identical') {
      console.log(`  [SKIP]   ${act.laboratoryId} (${act.name}) sudah sesuai target.`);
    } else {
      console.warn(`  [WARN]   ${act.laboratoryId}: ${act.reason}`);
    }
  }

  if (!plan.ok) {
    console.error('\nValidasi rencana migrasi GAGAL:');
    for (const err of plan.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  if (!args.apply) {
    console.log('\nSimulasi selesai tanpa perubahan di Firestore. Tambahkan flag --apply setelah disetujui PM.');
    return;
  }

  const updates = plan.actions.filter((item) => item.status === 'update');
  if (updates.length === 0) {
    console.log('\nSeluruh dokumen sudah termigrasi (idempotent). Tidak ada batch write yang dijalankan.');
    return;
  }

  const batch = db.batch();
  for (const item of updates) {
    const docRef = db.collection('laboratories').doc(item.laboratoryId);
    batch.update(docRef, {
      ...item.patch,
      updatedBy: 'system:migrate-sprint4-labs',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();
  console.log(`\nBerhasil memigrasikan ${updates.length} dokumen laboratorium secara idempotent.`);
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error('[migrate-sprint4-labs] Gagal:', err.message || err);
    process.exit(1);
  });
}

module.exports = {
  planLaboratoryMigration,
  validateMappingEntry,
};
