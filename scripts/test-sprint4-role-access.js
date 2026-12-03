const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const rules = read('firestore.rules');
const assistantStack = read('src/navigation/AssistantStack.tsx');
const assistantSchedule = read('src/screens/shared/ScheduleScreen.tsx');
const labScreen = read('src/screens/assistant/LaboratoryManagementScreen.tsx');
const mapScreen = read('src/screens/shared/LaboratoryMapScreen.tsx');
const labService = read('src/services/laboratoryService.ts');
const scheduleService = read('src/services/practicumScheduleService.ts');
const scheduleScreen = read('src/screens/shared/ScheduleScreen.tsx');
const courseScreen = read('src/screens/aslab/CourseManagementScreen.tsx');
const finePolicyScreen = read('src/screens/aslab/GlobalFinePolicyScreen.tsx');
const classScreen = read('src/screens/aslab/ClassManagementScreen.tsx');
const financeScreen = read('src/screens/aslab/AslabFinanceScreen.tsx');
const classService = read('src/services/practicumClassService.ts');
const aslabStack = read('src/navigation/AslabStack.tsx');
const aslabAdminHandlers = read('functions/aslabAdminHandlers.js');

const labRules = rules.slice(
  rules.indexOf('match /laboratories/{laboratoryId}'),
  rules.indexOf('// 6. SCHEDULES'),
);

assert.match(labRules, /allow create: if isAslab\(\)/);
assert.match(labRules, /allow update: if isAslab\(\)/);
assert.match(labRules, /allow delete: if false/);
assert.doesNotMatch(labRules, /isAssistant\(\)/);
assert.doesNotMatch(assistantStack, /LaboratoryManagementScreen|LaboratoryManagement/);
assert.doesNotMatch(assistantSchedule, /Kelola Lab|navigate\('LaboratoryManagement'/);
assert.match(labScreen, /const canAccess = isAslab;/);
assert.doesNotMatch(mapScreen, /updateLaboratory|savePickedPosition|Atur posisi lab/);
assert.match(labService, /CRUD laboratorium legacy dinonaktifkan/);
assert.match(scheduleService, /Laboratorium wajib dipilih/);
assert.match(scheduleScreen, /Pilih Laboratorium \(Wajib\)/);
assert.doesNotMatch(scheduleScreen, /Kelola Lab|navigate\('LaboratoryManagement'/);
assert.match(rules, /match \/courses\/\{courseId\} \{[\s\S]*?allow get, list: if signedIn\(\);[\s\S]*?allow create, update, delete: if false;/);
assert.match(rules, /match \/app_settings\/\{settingId\} \{[\s\S]*?settingId == 'attendance_policy'/);
assert.match(aslabAdminHandlers, /userSnap\.data\(\)\?\.role !== 'aslab'/);
assert.match(courseScreen, /Tambah Mata Praktikum/);
assert.match(finePolicyScreen, /Grace Period Global/);
assert.match(finePolicyScreen, /Nominal Denda Global/);
assert.match(finePolicyScreen, /DEFAULT_GRACE = 15/);
assert.match(classScreen, /Tambah Kelas/);
assert.match(classService, /CLASSES = 'classes'/);
assert.match(scheduleService, /classId/);
assert.match(scheduleScreen, /Kelas \(Master Aslab\)/);
assert.match(aslabStack, /ClassManagementScreen/);
assert.match(aslabStack, /AslabFinanceScreen/);
assert.match(financeScreen, /Riwayat Tagihan/);
assert.match(financeScreen, /Semua Praktikum/);
assert.doesNotMatch(labScreen, /gracePeriodMinutes: form/);
assert.match(rules, /match \/classes\/\{classId\}/);
assert.match(rules, /validActiveScheduleClassLink\(request\.resource\.data\)/);
assert.match(scheduleScreen, /Mata Praktikum \(Master Aslab\)/);

console.log('[PASS] Mutasi master laboratorium hanya untuk Aslab dengan course scope.');
console.log('[PASS] Asprak tidak memiliki route atau tombol CRUD master laboratorium.');
console.log('[PASS] Maps Asprak/Praktikan hanya membaca lokasi laboratorium.');
console.log('[PASS] Jadwal baru/waktu edit wajib terhubung ke laboratorium dan master kelas.');
console.log('[PASS] Master kelas dikelola Aslab, dipilih Asprak, dan terikat ke course.');
console.log('[PASS] Aslab memiliki halaman riwayat keuangan lintas course.');
console.log('[PASS] Grace period 15 menit dan nominal denda dikelola sebagai kebijakan global.');
