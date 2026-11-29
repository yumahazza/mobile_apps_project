/**
 * Yuma — Script Pengujian Otomatis Payment UI Core & Notification Routing (Sprint 4 — S4-Y03/S4-Y04/S4-Y05)
 *
 * Menguji langsung modul produksi `src/services/paymentUiCore.ts` dan
 * integrasinya dengan `src/services/notificationTriggerRules.ts`:
 * 1. Format mata uang IDR (`formatIdrCurrency`)
 * 2. Normalisasi dokumen `fines` dan `payments` dari Firestore & pengurutan/ringkasan
 * 3. Penentuan aksi CTA pada `FineDetailScreen` (`deriveFinePrimaryAction`: pay, continue_pending, reconcile_pending, retry, paid, waived)
 * 4. Validasi URL checkout Midtrans (`isSafeExternalPaymentUrl`) dan mapping error backend Fritz (`mapPaymentApiErrorMessage`)
 * 5. Resolusi navigasi notifikasi pembayaran & denda (`resolveNotificationNavigation`) menuju `FineDetail`, `FineList`, `PaymentHistory`
 */

async function main() {
  const paymentCore = await import('../src/services/paymentUiCore.ts');
  const notifRules = await import('../src/services/notificationTriggerRules.ts');

  const {
    deriveFinePrimaryAction,
    filterFinesByStatus,
    filterPaymentsByStatus,
    formatIdrCurrency,
    getFineStatusMeta,
    getPaymentStatusMeta,
    isSafeExternalPaymentUrl,
    mapPaymentApiErrorMessage,
    normalizeFineDocument,
    normalizePaymentAttemptDocument,
    sortFinesForStudent,
    sortPaymentAttemptsNewestFirst,
    summarizeStudentFines,
  } = paymentCore;

  const { resolveNotificationNavigation } = notifRules;

  console.log('=== PENGUJIAN PAYMENT UI CORE & ROUTING NOTIFIKASI (S4-Y03/Y04 — YUMA) ===\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (!condition) {
      throw new Error(message || 'Assertion failed');
    }
  }

  function run(name, fn) {
    try {
      fn();
      passed += 1;
      console.log(`✔ ${name}`);
    } catch (err) {
      failed += 1;
      console.error(`✖ ${name}`);
      console.error(`  ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  run('1. Format nominal IDR konsisten tanpa spasi ganjil', () => {
    assert(formatIdrCurrency(0) === 'Rp0', '0 harus menjadi Rp0');
    assert(formatIdrCurrency(15000) === 'Rp15.000', '15000 harus menjadi Rp15.000');
    assert(formatIdrCurrency(50000) === 'Rp50.000', '50000 harus menjadi Rp50.000');
    assert(formatIdrCurrency(1250000) === 'Rp1.250.000', '1250000 harus menjadi Rp1.250.000');
  });

  run('2. Normalisasi dokumen fines, pengurutan unpaid-first, dan ringkasan saldo', () => {
    const paidOlder = normalizeFineDocument('sch1_u1', {
      scheduleId: 'sch1',
      studentId: 'u1',
      laboratoryId: 'labA',
      laboratoryName: 'Lab A',
      courseId: 'IF101',
      courseName: 'Algoritma & Pemrograman',
      amount: 15000,
      status: 'paid',
      paidPaymentId: 'pay_1',
      createdAt: { toDate: () => new Date('2026-11-20T08:00:00Z') },
      paidAt: { toDate: () => new Date('2026-11-20T09:00:00Z') },
    });

    const unpaidNewest = normalizeFineDocument('sch3_u1', {
      scheduleId: 'sch3',
      studentId: 'u1',
      laboratoryId: 'labB',
      laboratoryName: 'Lab B',
      courseId: 'IF102',
      courseName: 'Struktur Data',
      amount: 25000,
      status: 'unpaid',
      lateMinutes: 22,
      gracePeriodMinutes: 15,
      createdAt: '2026-11-29T07:30:00Z',
    });

    const unpaidEarlier = normalizeFineDocument('sch2_u1', {
      scheduleId: 'sch2',
      studentId: 'u1',
      laboratoryId: 'labA',
      courseId: 'IF101',
      amount: 10000,
      status: 'unpaid',
      createdAt: new Date('2026-11-25T07:30:00Z'),
    });

    const sorted = sortFinesForStudent([paidOlder, unpaidEarlier, unpaidNewest]);
    assert(sorted[0].id === 'sch3_u1', 'Tagihan unpaid terbaru harus berada di urutan paling atas');
    assert(sorted[1].id === 'sch2_u1', 'Tagihan unpaid lebih lama berada di urutan kedua');
    assert(sorted[2].id === 'sch1_u1', 'Tagihan paid berada di belakang unpaid');

    const summary = summarizeStudentFines(sorted);
    assert(summary.unpaidCount === 2, 'Harus menghitung 2 tagihan unpaid');
    assert(summary.paidCount === 1, 'Harus menghitung 1 tagihan paid');
    assert(summary.totalUnpaidAmount === 35000, 'Total unpaid harus 35000');
    assert(summary.totalPaidAmount === 15000, 'Total paid harus 15000');
    assert(filterFinesByStatus(sorted, 'unpaid').length === 2, 'Filter unpaid harus menghasilkan 2 item');
  });

  run('3. State machine aksi tombol bayar mencegah double-state dan mendukung retry/continue/reconcile', () => {
    const unpaidFine = normalizeFineDocument('sch1_u1', {
      scheduleId: 'sch1',
      studentId: 'u1',
      laboratoryId: 'labA',
      courseId: 'IF101',
      amount: 20000,
      status: 'unpaid',
    });

    const freshAction = deriveFinePrimaryAction(unpaidFine, []);
    assert(freshAction.mode === 'pay' && freshAction.canPay, 'Fine baru harus menampilkan Bayar Sekarang');

    const pendingAttempt = normalizePaymentAttemptDocument('pay_active', {
      fineId: 'sch1_u1',
      orderId: 'LAB-1001',
      studentId: 'u1',
      scheduleId: 'sch1',
      laboratoryId: 'labA',
      courseId: 'IF101',
      amount: 20000,
      status: 'pending',
      redirectUrl: 'https://app.sandbox.midtrans.com/snap/v4/redirection/abc',
      reconciliationRequired: false,
      createdAt: '2026-11-29T08:00:00Z',
    });

    const continueAction = deriveFinePrimaryAction(
      { ...unpaidFine, activePaymentId: 'pay_active' },
      [pendingAttempt],
    );
    assert(
      continueAction.mode === 'continue_pending' && continueAction.label === 'Lanjutkan Pembayaran',
      'Attempt pending aktif harus melanjutkan checkout yang sama',
    );

    const reconcileAction = deriveFinePrimaryAction(
      { ...unpaidFine, activePaymentId: 'pay_reconcile' },
      [
        {
          ...pendingAttempt,
          id: 'pay_reconcile',
          redirectUrl: null,
          reconciliationRequired: true,
        },
      ],
    );
    assert(
      reconcileAction.mode === 'reconcile_pending' && !reconcileAction.canPay && reconcileAction.canRefresh,
      'Attempt yang membutuhkan rekonsiliasi harus mengarahkan ke Cek Status',
    );

    const failedAttempt = normalizePaymentAttemptDocument('pay_failed', {
      fineId: 'sch1_u1',
      orderId: 'LAB-1000',
      studentId: 'u1',
      scheduleId: 'sch1',
      laboratoryId: 'labA',
      courseId: 'IF101',
      amount: 20000,
      status: 'failed',
      gatewayStatus: 'expire',
      createdAt: '2026-11-28T08:00:00Z',
    });

    const retryAction = deriveFinePrimaryAction(
      { ...unpaidFine, lastPaymentStatus: 'failed' },
      [failedAttempt],
    );
    assert(retryAction.mode === 'retry' && retryAction.canPay, 'Fine dengan attempt gagal harus bisa Bayar Ulang');

    const paidAction = deriveFinePrimaryAction(
      { ...unpaidFine, status: 'paid', paidPaymentId: 'pay_ok', paidAtLabel: '29 Nov 2026 · 10:00 WIB' },
      [],
    );
    assert(paidAction.mode === 'paid' && !paidAction.canPay, 'Fine paid tidak boleh bisa dibayar lagi');

    const waivedAction = deriveFinePrimaryAction({ ...unpaidFine, status: 'waived' }, []);
    assert(waivedAction.mode === 'waived' && !waivedAction.canPay, 'Fine waived tidak boleh bisa dibayar');
  });

  run('4. Filter, status meta, validasi URL Midtrans, dan pemetaan error API Fritz', () => {
    const p1 = normalizePaymentAttemptDocument('p1', {
      fineId: 'f1',
      orderId: 'ORD-1',
      studentId: 'u1',
      scheduleId: 's1',
      laboratoryId: 'l1',
      courseId: 'c1',
      amount: 15000,
      status: 'failed',
      gatewayStatus: 'expire',
      createdAt: { seconds: 1700000000, nanoseconds: 0 },
    });
    const p2 = normalizePaymentAttemptDocument('p2', {
      fineId: 'f1',
      orderId: 'ORD-2',
      studentId: 'u1',
      scheduleId: 's1',
      laboratoryId: 'l1',
      courseId: 'c1',
      amount: 15000,
      status: 'success',
      gatewayStatus: 'settlement',
      createdAt: { seconds: 1700005000, nanoseconds: 0 },
    });
    const ordered = sortPaymentAttemptsNewestFirst([p1, p2]);
    assert(ordered[0].id === 'p2', 'Transaksi terbaru harus di urutan pertama');
    assert(filterPaymentsByStatus(ordered, 'success').length === 1, 'Filter success harus 1 item');

    assert(getFineStatusMeta('unpaid').tone === 'warning', 'Fine unpaid memakai tone warning');
    assert(getPaymentStatusMeta('failed', 'expire').label.includes('Kedaluwarsa'), 'Gateway expire harus menampilkan label kedaluwarsa/batal');

    assert(
      isSafeExternalPaymentUrl('https://app.sandbox.midtrans.com/snap/v4/redirection/123'),
      'URL HTTPS Midtrans harus valid',
    );
    assert(!isSafeExternalPaymentUrl('http://insecure.example.com'), 'URL non-HTTPS harus ditolak');
    assert(!isSafeExternalPaymentUrl('javascript:alert(1)'), 'Skema javascript harus ditolak');

    const paidMsg = mapPaymentApiErrorMessage(409, {
      error: { code: 'FINE_ALREADY_PAID', message: 'already paid' },
    });
    assert(paidMsg.toLowerCase().includes('lunas'), 'FINE_ALREADY_PAID harus menjelaskan tagihan sudah lunas');
    const forbiddenMsg = mapPaymentApiErrorMessage(403, { error: { code: 'FORBIDDEN', message: '' } });
    assert(forbiddenMsg.toLowerCase().includes('akses'), 'FORBIDDEN harus menampilkan pesan akses ditolak');
  });

  run('5. Resolusi deep-link notifikasi pembayaran & denda ke screen StudentStack', () => {
    const opts = { availableScreens: ['FineList', 'FineDetail', 'PaymentHistory'] };

    const navFine = resolveNotificationNavigation(
      { type: 'FINE_CREATED', relatedId: 'sch1_u1', fineId: 'sch1_u1', scheduleId: 'sch1' },
      'student',
      opts,
    );
    assert(
      navFine.screen === 'FineDetail' && navFine.params?.fineId === 'sch1_u1',
      'FINE_CREATED dengan fineId harus menuju FineDetail',
    );

    const navFineList = resolveNotificationNavigation(
      { type: 'FINE_CREATED', relatedId: '' },
      'student',
      opts,
    );
    assert(
      navFineList.screen === 'FineList',
      'FINE_CREATED tanpa fineId/relatedId harus menuju FineList',
    );

    const navSuccess = resolveNotificationNavigation(
      { type: 'PAYMENT_SUCCESS', relatedId: 'pay_1', paymentId: 'pay_1', fineId: 'sch1_u1' },
      'student',
      opts,
    );
    assert(
      navSuccess.screen === 'PaymentHistory' && navSuccess.params?.paymentId === 'pay_1',
      'PAYMENT_SUCCESS harus menuju PaymentHistory',
    );

    const navFailed = resolveNotificationNavigation(
      { type: 'PAYMENT_FAILED', relatedId: 'sch1_u1', fineId: 'sch1_u1', paymentId: 'pay_2' },
      'student',
      opts,
    );
    assert(
      navFailed.screen === 'PaymentHistory' && navFailed.params?.fineId === 'sch1_u1',
      'PAYMENT_FAILED dengan PaymentHistory aktif harus menuju PaymentHistory dengan params fineId',
    );
  });

  console.log(`\nRingkasan: ${passed} lulus, ${failed} gagal.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Fatal error running test-sprint4-payments-ui:', err);
  process.exitCode = 1;
});
