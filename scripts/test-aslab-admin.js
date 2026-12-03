const assert = require('node:assert/strict');
const {
  slugifyCourseId,
  validateCourseInput,
  validateGlobalFineAmount,
  validateGlobalGracePeriod,
} = require('../functions/aslabAdminCore');

let passed = 0;
let failed = 0;
function run(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passed += 1;
  } catch (error) {
    console.error(`[FAIL] ${name}: ${error.message}`);
    failed += 1;
  }
}

run('Course ID dibuat stabil dari nama dan dinormalisasi', () => {
  assert.equal(slugifyCourseId('Data Mining'), 'data-mining');
  assert.equal(slugifyCourseId('  Visi Komputer  '), 'visi-komputer');
});

run('Aslab dapat menyiapkan master course lama dengan ID eksplisit', () => {
  const result = validateCourseInput({ courseId: 'embedded-system', name: 'Embedded System', code: 'IF-ES01' });
  assert.deepEqual(result, { courseId: 'embedded-system', name: 'Embedded System', code: 'IF-ES01' });
});

run('Course baru dapat dibuat tanpa kode resmi dan menghasilkan ID dari nama', () => {
  const result = validateCourseInput({ name: 'Komputasi Lunak' });
  assert.equal(result.courseId, 'komputasi-lunak');
  assert.equal(result.code, '');
});

run('Nama course kosong dan kode dengan format tidak valid ditolak', () => {
  assert.throws(() => validateCourseInput({ name: 'A' }));
  assert.throws(() => validateCourseInput({ name: 'Data Mining', code: 'kode salah!' }));
});

run('Grace period global default 15 menit dan validasi integer 0–180', () => {
  assert.equal(validateGlobalGracePeriod(15), 15);
  assert.equal(validateGlobalGracePeriod(0), 0);
  assert.throws(() => validateGlobalGracePeriod(15.5));
  assert.throws(() => validateGlobalGracePeriod('15.0'));
  assert.throws(() => validateGlobalGracePeriod(181));
});

run('Nominal denda global menerima integer rupiah positif tanpa batas maksimum aplikasi', () => {
  assert.equal(validateGlobalFineAmount(1), 1);
  assert.equal(validateGlobalFineAmount('50000'), 50000);
  assert.equal(validateGlobalFineAmount(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
});

run('Nominal denda global menolak nol, negatif, pecahan, dan nilai tidak aman', () => {
  assert.throws(() => validateGlobalFineAmount(0));
  assert.throws(() => validateGlobalFineAmount(-1));
  assert.throws(() => validateGlobalFineAmount(15000.5));
  assert.throws(() => validateGlobalFineAmount('15000.0'));
  assert.throws(() => validateGlobalFineAmount(Number.MAX_SAFE_INTEGER + 1));
});

console.log(`\nHASIL ASLAB ADMIN: ${passed} PASS, ${failed} FAIL`);
if (failed) process.exit(1);
