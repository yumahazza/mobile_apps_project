/* global __dirname */
/**
 * Migrasi metadata master laboratorium Sprint 3 -> Sprint 4.
 * Aman secara default: tanpa --apply hanya menampilkan rencana (DRY RUN).
 * Tidak mengubah ID dokumen, jadwal, presensi, membership, atau tagihan.
 * Grace period dan denda TIDAK disimpan di laboratories; keduanya global di
 * app_settings/attendance_policy (globalGracePeriodMinutes=15 awal, fine positif).
 *
 * Mapping: [{ laboratoryId, courseId, laboratoryCode, active? }]
 */
const fs = require('node:fs');
const path = require('node:path');
const LAB_CODE_PATTERN = /^(?=.*[A-Z0-9])[A-Z0-9-]{2,20}$/;
const MIN_RADIUS_METERS = 5;
const MAX_RADIUS_METERS = 5000;

function normalizeLabCode(value) { return String(value ?? '').trim().toUpperCase(); }

function validateMappingEntry(entry, index) {
  const prefix = `Entri mapping #${index + 1}`;
  if (!entry || typeof entry !== 'object') return `${prefix}: format objek tidak valid.`;
  const laboratoryId = String(entry.laboratoryId ?? '').trim();
  const courseId = String(entry.courseId ?? '').trim();
  const code = normalizeLabCode(entry.laboratoryCode);
  if (!laboratoryId) return `${prefix}: laboratoryId wajib diisi.`;
  if (!courseId || courseId.length > 80 || /[\s/]/.test(courseId)) return `${prefix} (${laboratoryId}): courseId tidak valid.`;
  if (!LAB_CODE_PATTERN.test(code)) return `${prefix} (${laboratoryId}): laboratoryCode harus 2–20 karakter A-Z, angka, atau tanda hubung.`;
  if (entry.active !== undefined && typeof entry.active !== 'boolean') return `${prefix} (${laboratoryId}): active harus boolean.`;
  return null;
}

function planLaboratoryMigration(existingDocs, mappingEntries) {
  const errors = [];
  if (!Array.isArray(mappingEntries) || mappingEntries.length === 0) {
    return { ok: false, errors: ['Daftar mapping kosong.'], actions: [], summary: { totalMapped: 0, toUpdate: 0, skippedIdentical: 0, missingInDb: 0 } };
  }
  const existingById = new Map((existingDocs || []).map((item) => [item.id, item]));
  const occupied = new Map();
  for (const item of existingDocs || []) {
    const courseId = String(item.courseId ?? '').trim();
    const code = normalizeLabCode(item.laboratoryCode);
    if (courseId && code) occupied.set(`${courseId}__${code}`, item.id);
  }
  const seenIds = new Set();
  const seenPairs = new Map();
  const actions = [];
  let toUpdate = 0, skippedIdentical = 0, missingInDb = 0;
  mappingEntries.forEach((entry, index) => {
    const error = validateMappingEntry(entry, index);
    if (error) { errors.push(error); return; }
    const laboratoryId = String(entry.laboratoryId).trim();
    const courseId = String(entry.courseId).trim();
    const laboratoryCode = normalizeLabCode(entry.laboratoryCode);
    const active = entry.active !== false;
    if (seenIds.has(laboratoryId)) { errors.push(`Duplikasi laboratoryId: ${laboratoryId}.`); return; }
    seenIds.add(laboratoryId);
    const pair = `${courseId}__${laboratoryCode}`;
    if (seenPairs.has(pair)) { errors.push(`Pasangan (${courseId}, ${laboratoryCode}) duplikat pada mapping.`); return; }
    seenPairs.set(pair, laboratoryId);
    const owner = occupied.get(pair);
    if (owner && owner !== laboratoryId) { errors.push(`Pasangan (${courseId}, ${laboratoryCode}) sudah dimiliki dokumen ${owner}.`); return; }
    const current = existingById.get(laboratoryId);
    if (!current) {
      missingInDb += 1;
      actions.push({ laboratoryId, status: 'missing_in_db', reason: 'Dokumen laboratorium tidak ditemukan; script tidak membuat dokumen baru.' });
      return;
    }
    const radius = Number(current.radius);
    if (!Number.isFinite(radius) || radius < MIN_RADIUS_METERS || radius > MAX_RADIUS_METERS) {
      errors.push(`Dokumen ${laboratoryId} memiliki radius tidak valid.`); return;
    }
    const identical = String(current.courseId ?? '').trim() === courseId
      && normalizeLabCode(current.laboratoryCode) === laboratoryCode
      && (current.active !== false) === active;
    if (identical) {
      skippedIdentical += 1;
      actions.push({ laboratoryId, name: String(current.name ?? ''), status: 'skip_identical', patch: null });
      return;
    }
    toUpdate += 1;
    actions.push({ laboratoryId, name: String(current.name ?? ''), status: 'update', patch: { courseId, laboratoryCode, active } });
  });
  return { ok: errors.length === 0, errors, actions, summary: { totalMapped: mappingEntries.length, toUpdate, skippedIdentical, missingInDb } };
}

function loadAdminSdk() {
  const modulePath = require.resolve('firebase-admin', { paths: [path.join(__dirname, '..', 'functions'), __dirname] });
  return require(modulePath);
}
function loadCredential(admin) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '..', 'functions', 'serviceAccountKey.json');
  if (fs.existsSync(file)) return admin.credential.cert(JSON.parse(fs.readFileSync(file, 'utf8')));
  throw new Error('Firebase Service Account tidak ditemukan. Atur GOOGLE_APPLICATION_CREDENTIALS secara lokal.');
}
function parseArgs(argv) {
  const result = { exportUnmigrated: false, apply: false, allowProduction: false, confirmProject: '', mappingPath: '' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--export-unmigrated') result.exportUnmigrated = true;
    else if (argv[i] === '--apply') result.apply = true;
    else if (argv[i] === '--allow-production') result.allowProduction = true;
    else if (argv[i] === '--confirm-project' && argv[i + 1]) result.confirmProject = argv[++i];
    else if (argv[i] === '--dry-run') result.apply = false;
    else if (argv[i] === '--mapping' && argv[i + 1]) result.mappingPath = argv[++i];
  }
  return result;
}

async function runCli() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.exportUnmigrated && !args.mappingPath) {
    console.log('Penggunaan: node scripts/migrate-sprint4-labs.js --export-unmigrated | --mapping <file.json> [--dry-run|--apply]. Production apply juga membutuhkan --allow-production --confirm-project <projectId>.');
    return;
  }
  const admin = loadAdminSdk();
  const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'ppk-praktikum-2a6ab';
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  if (args.apply && !emulator && (!args.allowProduction || args.confirmProject !== projectId)) {
    throw new Error('Production write requires --allow-production and --confirm-project matching the active project.');
  }
  if (!admin.apps.length) admin.initializeApp(emulator ? { projectId } : { credential: loadCredential(admin), projectId });
  try {
    const db = admin.firestore();
    const snapshot = await db.collection('laboratories').get();
    const existingDocs = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (args.exportUnmigrated) {
      const mappings = existingDocs.filter((item) => !String(item.courseId ?? '').trim() || !normalizeLabCode(item.laboratoryCode))
        .map((item, index) => ({ laboratoryId: item.id, legacyName: String(item.name ?? ''), building: String(item.building ?? ''), courseId: 'ISI_COURSE_ID', laboratoryCode: `LAB-${String(index + 1).padStart(2, '0')}`, active: true }));
      console.log(JSON.stringify({ mappings }, null, 2));
      return;
    }
    const mappingPath = path.resolve(process.cwd(), args.mappingPath);
    const raw = JSON.parse(fs.readFileSync(mappingPath, 'utf8'));
    const plan = planLaboratoryMigration(existingDocs, Array.isArray(raw) ? raw : raw.mappings);
    console.log('=== MIGRASI MASTER LABORATORIUM ===');
    console.log(`Project: ${projectId}`);
    console.log(`Target: ${emulator || 'PRODUCTION'}`);
    console.log(`Mode: ${args.apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Total mapping: ${plan.summary.totalMapped}; update: ${plan.summary.toUpdate}; skip: ${plan.summary.skippedIdentical}; tidak ditemukan: ${plan.summary.missingInDb}`);
    for (const action of plan.actions) console.log(`[${action.status}] ${action.laboratoryId}${action.patch ? ` -> ${JSON.stringify(action.patch)}` : ''}${action.reason ? `: ${action.reason}` : ''}`);
    if (!plan.ok) throw new Error(plan.errors.join('\n'));
    if (!args.apply) { console.log('DRY-RUN selesai. Tidak ada dokumen yang diubah.'); return; }
    const updates = plan.actions.filter((item) => item.status === 'update');
    if (!updates.length) { console.log('Tidak ada perubahan yang diperlukan.'); return; }
    const batch = db.batch();
    for (const item of updates) batch.update(db.collection('laboratories').doc(item.laboratoryId), { ...item.patch, updatedBy: 'system:migrate-sprint4-labs', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    await batch.commit();
    console.log(`Berhasil memperbarui ${updates.length} dokumen. Global attendance policy tidak disentuh oleh script ini.`);
  } finally { await admin.app().delete(); }
}
if (require.main === module) runCli().catch((error) => { console.error('[migrate-sprint4-labs] Gagal:', error.message || error); process.exitCode = 1; });
module.exports = { planLaboratoryMigration, validateMappingEntry };
