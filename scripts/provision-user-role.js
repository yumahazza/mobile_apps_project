/**
 * Provision role Aslab/Asprak for an existing Firebase Authentication UID.
 * Praktikan remains self-registered with role=student.
 * Default is DRY RUN. This script does not run during app startup.
 *
 * Aslab scope is stored in users/{uid}.courseIds. One Aslab can receive every
 * active course using --all-courses; multiple Aslab can share the same scope.
 * Production writes require --apply --allow-production --confirm-uid <same UID> --confirm-project <projectId>.
 */
const path = require('node:path');
function loadAdminSdk() {
  const resolved = require.resolve('firebase-admin', { paths: [path.join(__dirname, '..', 'functions'), __dirname] });
  return require(resolved);
}
function loadCredential(admin) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '..', 'functions', 'serviceAccountKey.json');
  if (!require('node:fs').existsSync(file)) throw new Error('Service Account tidak ditemukan.');
  return admin.credential.cert(JSON.parse(require('node:fs').readFileSync(file, 'utf8')));
}
function parseArg(args, key) { const i = args.indexOf(key); return i >= 0 ? args[i + 1] : ''; }
async function main() {
  const args = process.argv.slice(2);
  const uid = parseArg(args, '--uid').trim();
  const role = parseArg(args, '--role').trim();
  const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'ppk-praktikum-2a6ab';
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  const apply = args.includes('--apply');
  if (!uid || !['aslab', 'assistant'].includes(role)) throw new Error('Wajib isi --uid <FIREBASE_UID> dan --role aslab|assistant.');
  if (!emulator && apply && (!args.includes('--allow-production') || parseArg(args, '--confirm-uid') !== uid || parseArg(args, '--confirm-project') !== projectId)) {
    throw new Error('Production write memerlukan --allow-production, --confirm-uid yang sama persis dengan UID, dan --confirm-project yang sama dengan project aktif.');
  }
  const admin = loadAdminSdk();
  if (!admin.apps.length) admin.initializeApp(emulator ? { projectId } : { projectId, credential: loadCredential(admin) });
  try {
    const authUser = await admin.auth().getUser(uid);
    const db = admin.firestore();
    const profileRef = db.collection('users').doc(uid);
    const profileSnap = await profileRef.get();
    const current = profileSnap.exists ? (profileSnap.data() || {}) : {};
    const courseIdsArg = parseArg(args, '--course-ids').split(',').map((x) => x.trim()).filter(Boolean);
    let courseIds = [];
    if (role === 'aslab') {
      if (args.includes('--all-courses')) {
        const courses = await db.collection('courses').get();
        courseIds = courses.docs.filter((item) => item.data()?.active !== false).map((item) => item.id).sort();
      } else {
        courseIds = [...new Set(courseIdsArg)];
      }
      if (courseIds.length === 0) throw new Error('Aslab harus memiliki courseIds. Gunakan --all-courses atau --course-ids id1,id2.');
      const missing = [];
      for (const courseId of courseIds) {
        const snap = await db.collection('courses').doc(courseId).get();
        if (!snap.exists || snap.data()?.active === false) missing.push(courseId);
      }
      if (missing.length) throw new Error(`Course tidak ditemukan/nonaktif: ${missing.join(', ')}`);
    }
    const patch = {
      uid,
      name: String(current.name || authUser.displayName || authUser.email || uid),
      email: String(current.email || authUser.email || ''),
      role,
      ...(role === 'aslab' ? { courseIds } : {}),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      ...(profileSnap.exists ? {} : { createdAt: admin.firestore.FieldValue.serverTimestamp() }),
    };
    console.log('=== PROVISION ROLE (DRY RUN DEFAULT) ===');
    console.log('Project:', projectId);
    console.log('UID:', uid);
    console.log('Auth email:', authUser.email || '(none)');
    console.log('Existing profile:', profileSnap.exists);
    console.log('Target role:', role);
    if (role === 'aslab') console.log('Course scope:', JSON.stringify(courseIds));
    if (!apply) { console.log('DRY-RUN: tidak ada profil atau role yang diubah.'); return; }
    await profileRef.set(patch, { merge: true });
    console.log('Role berhasil diprovision. Tutup dan buka kembali sesi aplikasi agar profil dimuat ulang.');
  } finally { await admin.app().delete(); }
}
if (require.main === module) main().catch((error) => { console.error('[provision-user-role] GAGAL:', error.message || error); process.exitCode = 1; });
