const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename }).outputText;
  module._compile(output, filename);
};
const { validatePracticumClassInput, buildPracticumClassId } = require('../src/services/practicumClassCore.ts');
const { planScheduleBackfill } = require('./backfill-schedule-course-ids.js');
const assert = require('node:assert/strict');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
let passed = 0, failed = 0;
function run(name, fn) { try { fn(); passed += 1; console.log(`[PASS] ${name}`); } catch (error) { failed += 1; console.error(`[FAIL] ${name}: ${error.message}`); } }

run('Master kelas wajib memiliki courseId, classCode, dan nama valid', () => {
  assert.equal(validatePracticumClassInput({ courseId: 'data-mining', classCode: 'A', name: 'Kelas A' }), null);
  assert.notEqual(validatePracticumClassInput({ courseId: '', classCode: 'A', name: 'Kelas A' }), null);
  assert.notEqual(validatePracticumClassInput({ courseId: 'data-mining', classCode: '../', name: 'Kelas A' }), null);
  assert.notEqual(validatePracticumClassInput({ courseId: 'data-mining', classCode: 'A', name: '' }), null);
});
run('ID kelas deterministik dan terikat ke course', () => {
  assert.equal(buildPracticumClassId('data-mining', 'A'), 'data-mining_A');
  assert.notEqual(buildPracticumClassId('data-mining', 'A'), buildPracticumClassId('big-data', 'A'));
});
run('Migrasi jadwal hanya memakai mapping eksplisit dan menolak referensi lintas course', () => {
  const existing = {
    schedules: new Map([['s1', { status: 'BELUM_DIBUKA' }]]),
    laboratories: new Map([['lab1', { courseId: 'data-mining', active: true, name: 'Lab A' }]]),
    classes: new Map([['data-mining_A', { courseId: 'data-mining', active: true, name: 'Kelas A' }]]),
    courses: new Map([['data-mining', { active: true }]]),
  };
  const plan = planScheduleBackfill(existing, [{ scheduleId: 's1', courseId: 'data-mining', laboratoryId: 'lab1', classId: 'data-mining_A' }]);
  assert.equal(plan.ok, true);
  assert.equal(plan.actions[0].patch.classId, 'data-mining_A');
  const mismatch = planScheduleBackfill(existing, [{ scheduleId: 's1', courseId: 'big-data', laboratoryId: 'lab1', classId: 'data-mining_A' }]);
  assert.equal(mismatch.ok, false);
});
run('Jadwal baru wajib memiliki classId dan aturan kelas terikat pada course', () => {
  const rules = read('firestore.rules');
  const schedule = read('src/services/practicumScheduleService.ts');
  assert.match(rules, /function validScheduleClassLink\(data\)/);
  assert.match(rules, /validActiveScheduleClassLink\(request\.resource\.data\)/);
  assert.match(schedule, /resolveScheduleClass\(db, input\.classId, courseId\)/);
});
run('Kebijakan global menggunakan grace 15 default dan denda integer positif', () => {
  const policy = read('src/screens/aslab/GlobalFinePolicyScreen.tsx');
  const admin = read('functions/aslabAdminCore.js');
  const session = read('src/services/sessionControlService.ts');
  assert.match(policy, /DEFAULT_GRACE = 15/);
  assert.match(admin, /amount <= 0/);
  assert.doesNotMatch(admin, /50_000/);
  assert.match(session, /attendancePolicyData\.globalGracePeriodMinutes/);
  assert.doesNotMatch(session, /laboratoryData\.gracePeriodMinutes/);
});
run('Dashboard Aslab mendukung seluruh courseIds dengan filter course opsional', () => {
  const dashboard = read('functions/aslabDashboardHandlers.js');
  const screen = read('src/screens/aslab/AslabDashboardScreen.tsx');
  assert.match(dashboard, /requestedCourseId === 'all'/);
  assert.match(dashboard, /identity\.courseIds/);
  assert.match(screen, /Semua Praktikum/);
});
run('Aslab/Asprak provisioned; registrasi client hanya role student', () => {
  const rules = read('firestore.rules');
  const provision = read('scripts/provision-user-role.js');
  assert.match(rules, /request\.resource\.data\.role == 'student'/);
  assert.match(provision, /--role aslab\|assistant/);
  assert.match(provision, /--all-courses/);
});
run('Asprak tidak dapat mengoreksi catatan presensi dan transfer dibatasi course yang sama', () => {
  const rules = read('firestore.rules');
  const membership = read('functions/membershipHandlers.js');
  assert.match(rules, /match \/attendances\/\{attendanceId\}[\s\S]*?allow update, delete: if false/);
  assert.match(membership, /targetLab\.courseId !== courseId/);
});

console.log(`\nHASIL SCHEMA FINAL: ${passed} PASS, ${failed} FAIL`);
if (failed) process.exitCode = 1;
