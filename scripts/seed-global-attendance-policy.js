/**
 * Seed only the agreed default global grace period (15 minutes).
 * Does NOT invent or overwrite globalFineAmountIdr.
 * DRY RUN by default. Production write requires --apply --allow-production
 * --confirm-project <projectId>. Database is untouched unless all flags are present.
 */
const path = require('node:path');
const fs = require('node:fs');
const DEFAULT_GLOBAL_GRACE_PERIOD_MINUTES = 15;
function loadAdminSdk() { return require(require.resolve('firebase-admin', { paths: [path.join(__dirname, '..', 'functions'), __dirname] })); }
function loadCredential(admin) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '..', 'functions', 'serviceAccountKey.json');
  if (!fs.existsSync(file)) throw new Error('Firebase Service Account tidak ditemukan.');
  return admin.credential.cert(JSON.parse(fs.readFileSync(file, 'utf8')));
}
async function main() {
  const args = new Set(process.argv.slice(2));
  const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'ppk-praktikum-2a6ab';
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  const apply = args.has('--apply');
  if (!emulator && apply && (!args.has('--allow-production') || !args.has('--confirm-project') || process.argv[process.argv.indexOf('--confirm-project') + 1] !== projectId)) {
    throw new Error('Production write requires --allow-production and --confirm-project matching the active project.');
  }
  const admin = loadAdminSdk();
  if (!admin.apps.length) admin.initializeApp(emulator ? { projectId } : { projectId, credential: loadCredential(admin) });
  try {
    const db = admin.firestore();
    const ref = db.collection('app_settings').doc('attendance_policy');
    const snap = await ref.get();
    const current = snap.exists ? (snap.data() || {}) : {};
    const patch = {};
    if (!Number.isSafeInteger(current.globalGracePeriodMinutes)) patch.globalGracePeriodMinutes = DEFAULT_GLOBAL_GRACE_PERIOD_MINUTES;
    if (!current.currency) patch.currency = 'IDR';
    console.log('=== GLOBAL ATTENDANCE POLICY SEED ===');
    console.log('Project:', projectId);
    console.log('Target:', emulator || 'PRODUCTION');
    console.log('Mode:', apply ? 'APPLY' : 'DRY-RUN');
    console.log('Current document exists:', snap.exists);
    console.log('Planned patch:', JSON.stringify(patch));
    console.log('globalFineAmountIdr: tidak diisi oleh script ini; Aslab harus menetapkan nominal aktual.');
    if (!apply) { console.log('DRY-RUN: tidak ada dokumen yang diubah.'); return; }
    if (Object.keys(patch).length === 0) { console.log('Tidak ada perubahan. Kebijakan sudah memiliki nilai grace dan currency.'); return; }
    await ref.set({ ...patch, updatedBy: 'system:seed-global-attendance-policy', updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    console.log('Grace period global berhasil di-seed 15 menit. Fine amount tetap tidak disentuh.');
  } finally { await admin.app().delete(); }
}
if (require.main === module) main().catch((error) => { console.error('[seed-global-attendance-policy] GAGAL:', error.message || error); process.exitCode = 1; });
module.exports = { DEFAULT_GLOBAL_GRACE_PERIOD_MINUTES };
