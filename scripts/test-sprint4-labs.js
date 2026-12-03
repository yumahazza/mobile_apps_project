const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename });
  module._compile(compiled.outputText, filename);
};
const { planLaboratoryMigration } = require('./migrate-sprint4-labs.js');
const core = require('../src/services/laboratoryPolicyCore.ts');
const assert = require('node:assert/strict');
let passed = 0, failed = 0;
function run(name, fn) { try { fn(); console.log(`[PASS] ${name}`); passed += 1; } catch (error) { console.error(`[FAIL] ${name}: ${error.message}`); failed += 1; } }
const validLab = { id: 'data-mining_LAB-A', courseId: 'data-mining', laboratoryCode: 'LAB-A', name: 'Lab A', building: 'Gedung A', floor: '2', latitude: -7.7, longitude: 110.3, radius: 50, active: true };
run('Grace period global menerima 15 menit dan menolak pecahan atau nilai di luar batas', () => {
  assert.equal(core.parseGracePeriodInput('15'), 15);
  assert.equal(core.parseGracePeriodInput('0'), 0);
  assert.equal(core.parseGracePeriodInput('15.5'), null);
  assert.equal(core.parseGracePeriodInput('181'), null);
});
run('Nominal denda global menerima integer positif tanpa batas maksimum aplikasi', () => {
  assert.equal(core.parseGlobalFineAmountInput('1'), 1);
  assert.equal(core.parseGlobalFineAmountInput('15000'), 15000);
  assert.equal(core.parseGlobalFineAmountInput(String(Number.MAX_SAFE_INTEGER)), Number.MAX_SAFE_INTEGER);
  assert.equal(core.parseGlobalFineAmountInput('0'), null);
  assert.equal(core.parseGlobalFineAmountInput('1000.5'), null);
});
run('Validasi master laboratorium tidak lagi meminta grace period per lab', () => {
  assert.equal(core.validateSprint4LaboratoryCreateInput(validLab), null);
  assert.notEqual(core.validateSprint4LaboratoryCreateInput({ ...validLab, courseId: 'IF 301/A' }), null);
  assert.notEqual(core.validateSprint4LaboratoryCreateInput({ ...validLab, laboratoryCode: 'A' }), null);
  assert.notEqual(core.validateSprint4LaboratoryCreateInput({ ...validLab, radius: 4 }), null);
});
run('Snapshot sesi mengambil grace period global 15 dan denda global positif', () => {
  assert.equal(core.hasValidAttendancePolicy(validLab), true);
  const snapshot = core.buildSessionPolicySnapshot(validLab, 15, 15000);
  assert.equal(snapshot.gracePeriodMinutes, 15);
  assert.equal(snapshot.fineAmount, 15000);
  assert.equal(snapshot.radius, 50);
  assert.equal(core.buildSessionPolicySnapshot(validLab, 15, 0), null);
  assert.equal(core.buildSessionPolicySnapshot(validLab, 181, 15000), null);
});
run('Lab legacy tanpa courseId atau laboratoryCode terdeteksi; grace legacy tidak diwajibkan', () => {
  assert.equal(core.isLegacyUnmigratedLaboratory({ name: 'Old Lab' }), true);
  assert.equal(core.isLegacyUnmigratedLaboratory({ courseId: 'data-mining', laboratoryCode: 'LAB-A' }), false);
  assert.equal(core.hasValidAttendancePolicy({ ...validLab, gracePeriodMinutes: undefined }), true);
});
run('Penghapusan lab aman: sesi terbuka ditolak, histori diarsipkan, lab baru dihapus', () => {
  assert.equal(core.decideLaboratoryRemovalStrategy('Lab A', { openSchedules: [{ courseName: 'Data Mining', className: 'A' }], otherSchedules: [] }).action, 'reject_open_session');
  assert.equal(core.decideLaboratoryRemovalStrategy('Lab A', { openSchedules: [], otherSchedules: [{ id: 's1' }] }).action, 'archive');
  assert.equal(core.decideLaboratoryRemovalStrategy('Lab A', { openSchedules: [], otherSchedules: [] }).action, 'hard_delete');
});
run('Scope Aslab membatasi courseIds dan menyembunyikan arsip secara default', () => {
  const labs = [validLab, { ...validLab, id: 'other', courseId: 'big-data' }, { ...validLab, id: 'archived', active: false }];
  assert.deepEqual(core.filterLaboratoriesByScope(labs, { courseIds: ['data-mining'] }).map((item) => item.id), [validLab.id]);
  assert.deepEqual(core.filterLaboratoriesByScope(labs, { courseIds: ['data-mining'], includeArchived: true }).map((item) => item.id), [validLab.id, 'archived']);
});
run('Migrasi lab mempertahankan ID dan hanya mengisi courseId, code, active', () => {
  const plan = planLaboratoryMigration([{ ...validLab, gracePeriodMinutes: 10 }], [{ laboratoryId: validLab.id, courseId: 'data-mining', laboratoryCode: 'LAB-A', active: true }]);
  assert.equal(plan.ok, true);
  assert.equal(plan.summary.skippedIdentical, 1);
  const update = planLaboratoryMigration([{ ...validLab, courseId: '' }], [{ laboratoryId: validLab.id, courseId: 'data-mining', laboratoryCode: 'LAB-A', active: true }]);
  assert.equal(update.actions[0].patch.courseId, 'data-mining');
  assert.equal(Object.hasOwn(update.actions[0].patch, 'gracePeriodMinutes'), false);
});
console.log(`\nHASIL SPRINT4 LAB/POLICY: ${passed} PASS, ${failed} FAIL`);
if (failed) process.exit(1);
