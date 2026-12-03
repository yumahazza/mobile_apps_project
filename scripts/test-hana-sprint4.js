/* eslint-disable no-console */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;
let failed = 0;

function assert(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`[PASS] ${name}`);
  } else {
    failed += 1;
    console.error(`[FAIL] ${name}${detail ? `: ${detail}` : ''}`);
  }
}

function loadTs(file) {
  const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const module = { exports: {} };
  new Function('exports', 'module', output)(module.exports, module);
  return module.exports;
}

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

console.log('=== HANA SPRINT 4: AUTHORIZATION / RULES / ATTENDANCE CONTRACT ===');

// H01/H03: identity comes only from the authenticated Firebase UID.
const { resolveSessionAssistantUid } = loadTs('src/services/sessionControlCore.ts');
assert('Session control accepts the authenticated UID',
  resolveSessionAssistantUid('assistant-uid-1') === 'assistant-uid-1');
assert('Legacy caller UID is accepted only when it matches Firebase Auth',
  resolveSessionAssistantUid('assistant-uid-1', 'assistant-uid-1') === 'assistant-uid-1');
assert('Session control rejects a caller-supplied different UID', (() => {
  try { resolveSessionAssistantUid('assistant-uid-1', 'assistant-uid-2'); return false; }
  catch (error) { return /Akses ditolak/.test(error.message); }
})());
assert('Session control rejects missing Firebase authentication', (() => {
  try { resolveSessionAssistantUid(null, 'assistant-uid-1'); return false; }
  catch (error) { return /Autentikasi Firebase diperlukan/.test(error.message); }
})());

const session = read('src/services/sessionControlService.ts');
const rules = read('firestore.rules');
const attendance = read('functions/attendanceHandlers.js');

assert('Session service calls the trusted UID resolver',
  session.includes('resolveSessionAssistantUid('));
assert('Schedule opening stores policy snapshot and startAt',
  session.includes('updateData.policySnapshot = policySnapshot') && session.includes('updateData.startAt = policySnapshot.startAt'));
assert('Rules restrict schedule opening to the assigned assistant',
  /resource\.data\.assistantId == request\.auth\.uid[\s\S]{0,1800}request\.resource\.data\.status == 'DIBUKA'/.test(rules));
assert('Rules require a valid immutable snapshot with global grace and fine policy',
  rules.includes('validPolicySnapshotForSchedule(request.resource.data)') && rules.includes('globalGracePeriodMinutes') && rules.includes('globalFineAmountIdr'));
assert('Session service reads grace period from global app_settings, not per-laboratory field',
  session.includes('attendancePolicyData.globalGracePeriodMinutes') && !session.includes('laboratoryData.gracePeriodMinutes'));
assert('Session opening validates the selected master class against the course',
  session.includes("doc(db, 'classes', classId)") && session.includes('classSnap.data()?.courseId !== courseId'));
assert('Fine amount is validated as positive integer without Rp10k–Rp50k cap',
  attendance.includes('fineAmount < MIN_FINE_AMOUNT') && !attendance.includes('MAX_FINE_AMOUNT'));
assert('Fine reads are restricted to the owning student',
  /match \/fines\/\{fineId\}[\s\S]*?resource\.data\.studentId == request\.auth\.uid/.test(rules));
assert('Client cannot write fine documents',
  /match \/fines\/\{fineId\}[\s\S]*?allow create, update, delete: if false;/.test(rules));
assert('Payment documents are backend-only',
  /match \/payments\/\{paymentId\}[\s\S]*?allow read, write: if false;/.test(rules));
assert('Attendance API verifies Firebase ID token', attendance.includes('admin.auth().verifyIdToken(token)'));
assert('Attendance API checks student role and enrollment',
  attendance.includes("role !== 'student'") && attendance.includes('schedule.enrolledStudents.includes(uid)'));
assert('Attendance API enforces GPS accuracy ceiling',
  attendance.includes('accuracy > MAX_GPS_ACCURACY'));
assert('Attendance API checks laboratory radius server-side',
  attendance.includes('if (distance > radius)'));
assert('Grace-period boundary is on-time and late begins after cutoff',
  attendance.includes('const isLate = nowMs > cutoffMs'));
assert('Attendance and fine use one Firestore transaction',
  attendance.includes('firestore.runTransaction') && attendance.includes('transaction.create(fineRef'));
assert('Approved leave blocks attendance submission',
  attendance.includes("leaveSnap.data().status === 'DITERIMA'"));

console.log(`\nHASIL: ${passed} PASS, ${failed} FAIL`);
if (failed > 0) process.exitCode = 1;
