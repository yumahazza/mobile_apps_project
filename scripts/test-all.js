const { spawnSync } = require('node:child_process');

const suites = [
  'scripts/test-fritz.js',
  'scripts/test-lintang.js',
  'scripts/test-hana-sprint4.js',
  'scripts/test-sprint4-labs.js',
  'scripts/test-sprint4-bulk.js',
  'scripts/test-sprint4-payments.js',
  'scripts/test-payment-history.js',
  'scripts/test-sprint4-role-access.js',
  'scripts/test-aslab-admin.js',
  'scripts/test-schema-final.js',
];

let failed = 0;
for (const suite of suites) {
  process.stdout.write(`\n\n===== ${suite} =====\n`);
  const result = spawnSync(process.execPath, [suite], { stdio: 'inherit' });
  if (result.status !== 0) {
    failed += 1;
    process.stderr.write(`[FAIL] ${suite} (exit ${result.status ?? 'unknown'})\n`);
  } else {
    process.stdout.write(`[PASS] ${suite}\n`);
  }
}

process.stdout.write(`\nSuites gagal: ${failed}/${suites.length}\n`);
process.exitCode = failed === 0 ? 0 : 1;
