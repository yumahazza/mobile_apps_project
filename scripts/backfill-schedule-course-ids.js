/**
 * Explicit, safe migration for legacy schedules -> course/lab/class relation.
 * NEVER infers courseId from laboratoryId. The PM must approve a mapping for
 * every schedule that needs migration. Default mode is DRY RUN.
 *
 * Mapping format:
 * [{ scheduleId, courseId, laboratoryId, classId }]
 *
 * Production writes require BOTH --apply and --allow-production.
 */
const fs = require('node:fs');
const path = require('node:path');

function loadAdminSdk() {
  const modulePath = require.resolve('firebase-admin', { paths: [path.join(__dirname, '..', 'functions'), __dirname] });
  return require(modulePath);
}
function loadCredential(admin) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '..', 'functions', 'serviceAccountKey.json');
  if (fs.existsSync(file)) return admin.credential.cert(JSON.parse(fs.readFileSync(file, 'utf8')));
  throw new Error('Firebase Service Account tidak ditemukan.');
}
function planScheduleBackfill(existing, mapping) {
  const errors = [];
  const actions = [];
  const seen = new Set();
  if (!Array.isArray(mapping) || mapping.length === 0) return { ok: false, errors: ['Mapping jadwal kosong.'], actions };
  for (const [index, item] of mapping.entries()) {
    const scheduleId = String(item?.scheduleId ?? '').trim();
    const courseId = String(item?.courseId ?? '').trim();
    const laboratoryId = String(item?.laboratoryId ?? '').trim();
    const classId = String(item?.classId ?? '').trim();
    if (!scheduleId || !courseId || !laboratoryId || !classId) { errors.push(`Mapping #${index + 1}: scheduleId, courseId, laboratoryId, classId wajib diisi.`); continue; }
    if (seen.has(scheduleId)) { errors.push(`scheduleId duplikat: ${scheduleId}`); continue; }
    seen.add(scheduleId);
    const current = existing.schedules.get(scheduleId);
    const lab = existing.laboratories.get(laboratoryId);
    const klass = existing.classes.get(classId);
    const course = existing.courses.get(courseId);
    if (!current) { actions.push({ scheduleId, status: 'missing_schedule' }); continue; }
    if (!lab || lab.courseId !== courseId || lab.active === false) { errors.push(`Jadwal ${scheduleId}: laboratorium tidak ditemukan/aktif atau courseId tidak cocok.`); continue; }
    if (!klass || klass.courseId !== courseId || klass.active === false) { errors.push(`Jadwal ${scheduleId}: master kelas tidak ditemukan/aktif atau courseId tidak cocok.`); continue; }
    if (!course || course.active === false) { errors.push(`Jadwal ${scheduleId}: master course tidak ditemukan/aktif.`); continue; }
    if (current.courseId && current.courseId !== courseId) { errors.push(`Jadwal ${scheduleId}: courseId existing berbeda dengan mapping.`); continue; }
    if (current.laboratoryId && current.laboratoryId !== laboratoryId) { errors.push(`Jadwal ${scheduleId}: laboratoryId existing berbeda dengan mapping.`); continue; }
    if (current.classId && current.classId !== classId) { errors.push(`Jadwal ${scheduleId}: classId existing berbeda dengan mapping.`); continue; }
    const patch = { courseId, laboratoryId, classId, className: String(klass.name ?? '').trim(), room: String(lab.name ?? '').trim() };
    const identical = current.courseId === courseId && current.laboratoryId === laboratoryId && current.classId === classId && current.className === patch.className && current.room === patch.room;
    actions.push({ scheduleId, status: identical ? 'skip_identical' : 'update', patch: identical ? null : patch });
  }
  return { ok: errors.length === 0, errors, actions, summary: { total: mapping.length, updates: actions.filter((x) => x.status === 'update').length, skipped: actions.filter((x) => x.status === 'skip_identical').length, missing: actions.filter((x) => x.status === 'missing_schedule').length } };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const allowProduction = args.includes('--allow-production');
  const mappingIndex = args.indexOf('--mapping');
  if (mappingIndex < 0 || !args[mappingIndex + 1]) throw new Error('Gunakan --mapping scripts/schedule-migration-mapping.json [--dry-run|--apply]. Production apply juga membutuhkan --allow-production --confirm-project <projectId>.');
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'ppk-praktikum-2a6ab';
  const confirmProjectIndex = args.indexOf('--confirm-project');
  const confirmProject = confirmProjectIndex >= 0 ? args[confirmProjectIndex + 1] : '';
  if (!emulator && apply && (!allowProduction || confirmProject !== projectId)) throw new Error('Production write requires --allow-production and --confirm-project matching the active project.');
  const mappingPath = path.resolve(process.cwd(), args[mappingIndex + 1]);
  const raw = JSON.parse(fs.readFileSync(mappingPath, 'utf8'));
  const mapping = Array.isArray(raw) ? raw : raw.mappings;
  const admin = loadAdminSdk();
  if (!admin.apps.length) admin.initializeApp(emulator ? { projectId } : { projectId, credential: loadCredential(admin) });
  try {
    const db = admin.firestore();
    const names = ['schedules', 'laboratories', 'classes', 'courses'];
    const snapshots = await Promise.all(names.map((name) => db.collection(name).get()));
    const existing = Object.fromEntries(names.map((name, index) => [name, new Map(snapshots[index].docs.map((d) => [d.id, d.data() || {}]))]));
    const plan = planScheduleBackfill(existing, mapping);
    console.log('=== MIGRASI RELASI JADWAL COURSE/LAB/CLASS ===');
    console.log('Project:', projectId);
    console.log('Target:', emulator || 'PRODUCTION');
    console.log('Mode:', apply ? 'APPLY' : 'DRY-RUN');
    console.log('Ringkasan:', plan.summary || {});
    for (const action of plan.actions) console.log(`[${action.status}] ${action.scheduleId}${action.patch ? ` -> ${JSON.stringify(action.patch)}` : ''}`);
    if (!plan.ok) throw new Error(plan.errors.join('\n'));
    if (!apply) { console.log('DRY-RUN: tidak ada data yang diubah.'); return; }
    const updates = plan.actions.filter((item) => item.status === 'update');
    for (let offset = 0; offset < updates.length; offset += 400) {
      const batch = db.batch();
      updates.slice(offset, offset + 400).forEach((item) => batch.update(db.collection('schedules').doc(item.scheduleId), { ...item.patch, updatedAt: admin.firestore.FieldValue.serverTimestamp() }));
      await batch.commit();
    }
    console.log(`Selesai: ${updates.length} jadwal diperbarui.`);
  } finally { await admin.app().delete(); }
}
if (require.main === module) main().catch((error) => { console.error('BACKFILL GAGAL:', error.message || error); process.exitCode = 1; });
module.exports = { planScheduleBackfill };
