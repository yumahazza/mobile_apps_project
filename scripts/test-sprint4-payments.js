/* global __dirname */
/**
 * Fritz — Automated Unit & Integration Test Suite for Sprint 4 (`S4-F01` s.d. `S4-F05`, U19–U30)
 *
 * Menguji secara menyeluruh tanpa memerlukan jaringan eksternal / Server Key asli:
 * 1. Penjagaan Midtrans Sandbox, verifikasi SHA-512 timing-safe, dan pemetaan status transaksi/fraud
 * 2. `POST /payments/create`: autentikasi Bearer token, validasi kepemilikan `fine`, pengambilan `amount` dari DB,
 *    penolakan `waived`/`paid`, idempotensi double-tap, dan pemulihan timeout pada `orderId` yang sama
 * 3. `POST /payments/webhook`: penolakan signature palsu & mismatch nominal, alur gagal/expired + retry aman,
 *    verifikasi server-to-server settlement -> `fines.status = 'paid'`, idempotensi duplikat & out-of-order,
 *    serta jaminan `attendances` (`Hadir + LATE`) tidak pernah berubah
 * 4. `GET /payments/:paymentId` & `summarizeVerifiedCourseFinance`: otorisasi ketat per pemilik/cakupan Aslab
 *    dan jaminan pemasukan tidak dihitung ganda walau terdapat beberapa payment attempt
 * 5. Notifikasi `FINE_CREATED`, `PAYMENT_SUCCESS`, `PAYMENT_FAILED`, `PAYMENT_ACTION_REQUIRED`:
 *    ledger ID deterministik anti-duplikat, ketahanan saat `fcmTokens` kosong, dan deduplikasi/routing client
 */

const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');

const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');

const {
  resolveGatewayConfig,
  computeMidtransSignature,
  verifyMidtransSignature,
  parseGrossAmountToInt,
  mapMidtransStatusToAppStatus,
  createMidtransGatewayClient,
} = require('../functions/paymentGateway');

const {
  handlePaymentHttpRequest,
  summarizeVerifiedCourseFinance,
} = require('../functions/paymentHandlers');

const {
  evaluateFineCreatedTrigger,
  evaluatePaymentStatusTrigger,
  dispatchNotificationsToRecipients,
} = require('../functions/notificationTriggers');

function loadTsModule(filePath) {
  const originalResolve = Module._resolveFilename;
  const originalTsExt = require.extensions['.ts'];

  Module._resolveFilename = function (request, parent, isMain, options) {
    if (request.startsWith('@/')) {
      const candidate = path.join(SRC_DIR, request.slice(2));
      if (fs.existsSync(`${candidate}.ts`)) return `${candidate}.ts`;
      if (fs.existsSync(`${candidate}.tsx`)) return `${candidate}.tsx`;
      return candidate;
    }
    return originalResolve.call(this, request, parent, isMain, options);
  };

  require.extensions['.ts'] = function (mod, filename) {
    const source = fs.readFileSync(filename, 'utf8');
    const transpiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    mod._compile(transpiled.outputText, filename);
  };

  try {
    return require(filePath);
  } finally {
    Module._resolveFilename = originalResolve;
    if (originalTsExt) {
      require.extensions['.ts'] = originalTsExt;
    } else {
      delete require.extensions['.ts'];
    }
  }
}

/**
 * In-memory Firestore + Auth + Midtrans Sandbox Simulator
 */
function createTestHarness(testServerKey = 'SB-Mid-server-UNIT_TEST_ONLY') {
  const store = new Map(); // "collection/docId" -> plain object
  const multicastCalls = [];
  let docSeq = 1;
  let nowMs = 1764400000000;

  const midtransOrders = new Map(); // orderId -> { grossAmount, transactionStatus, fraudStatus, statusCode, redirectUrl }
  let snapCreateCount = 0;
  let simulateNextSnapTimeoutAfterAccept = false;

  const fieldValue = {
    serverTimestamp: () => ({ __ts: nowMs }),
    arrayRemove: (...items) => ({ __arrayRemove: items }),
  };

  function resolveValue(val) {
    if (val && typeof val === 'object' && val.__ts !== undefined) {
      const ms = val.__ts;
      return {
        toDate: () => new Date(ms),
        toMillis: () => ms,
      };
    }
    if (Array.isArray(val)) return val.map(resolveValue);
    if (val && typeof val === 'object' && typeof val.toDate !== 'function') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        out[k] = resolveValue(v);
      }
      return out;
    }
    return val;
  }

  function applyPatch(existing, patch) {
    const next = { ...(existing || {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (v && typeof v === 'object' && Array.isArray(v.__arrayRemove)) {
        const removeSet = new Set(v.__arrayRemove);
        next[k] = Array.isArray(next[k]) ? next[k].filter((item) => !removeSet.has(item)) : [];
      } else {
        next[k] = resolveValue(v);
      }
    }
    return next;
  }

  function makeDocRef(colName, docId) {
    const resolvedId = docId || `auto_${docSeq++}`;
    const fullPath = `${colName}/${resolvedId}`;
    return {
      id: resolvedId,
      path: fullPath,
      get: async () => ({
        id: resolvedId,
        exists: store.has(fullPath),
        data: () => (store.has(fullPath) ? { ...store.get(fullPath) } : undefined),
      }),
      set: async (data) => {
        store.set(fullPath, applyPatch({}, data));
      },
      update: async (patch) => {
        if (!store.has(fullPath)) {
          throw new Error(`Document not found: ${fullPath}`);
        }
        store.set(fullPath, applyPatch(store.get(fullPath), patch));
      },
    };
  }

  const db = {
    collection(colName) {
      return {
        doc: (docId) => makeDocRef(colName, docId),
        where: (field, op, val) => ({
          get: async () => {
            const docs = [];
            for (const [key, data] of store.entries()) {
              const [cName, id] = key.split('/');
              if (cName !== colName) continue;
              if (op === '==' && data[field] === val) {
                docs.push({
                  id,
                  exists: true,
                  data: () => ({ ...data }),
                });
              }
            }
            return { docs };
          },
        }),
      };
    },
    async runTransaction(fn) {
      const staged = [];
      const tx = {
        get: async (docRef) => docRef.get(),
        set: (docRef, data) => staged.push({ type: 'set', docRef, data }),
        update: (docRef, patch) => staged.push({ type: 'update', docRef, patch }),
      };
      const result = await fn(tx);
      for (const op of staged) {
        if (op.type === 'set') {
          await op.docRef.set(op.data);
        } else {
          await op.docRef.update(op.patch);
        }
      }
      return result;
    },
  };

  const auth = {
    async verifyIdToken(token) {
      if (!token.startsWith('valid-token:')) {
        throw new Error('Invalid token');
      }
      const uid = token.slice('valid-token:'.length);
      return { uid, email: `${uid}@praktikum.test` };
    },
  };

  const messaging = {
    async sendEachForMulticast(msg) {
      multicastCalls.push(msg);
      return {
        successCount: msg.tokens.length,
        failureCount: 0,
        responses: msg.tokens.map(() => ({ success: true })),
      };
    },
  };

  const mockFetch = async (url, init) => {
    const urlStr = String(url);
    if (urlStr.endsWith('/snap/v1/transactions')) {
      snapCreateCount += 1;
      const body = JSON.parse(init.body);
      const orderId = body.transaction_details.order_id;
      const grossAmount = body.transaction_details.gross_amount;
      const redirectUrl = `https://app.sandbox.midtrans.com/snap/v4/redirection/tok_${orderId}`;

      midtransOrders.set(orderId, {
        orderId,
        transactionId: `tx_${orderId}`,
        grossAmount: `${grossAmount}.00`,
        transactionStatus: 'pending',
        fraudStatus: 'accept',
        statusCode: '201',
        redirectUrl,
      });

      if (simulateNextSnapTimeoutAfterAccept) {
        simulateNextSnapTimeoutAfterAccept = false;
        const abortErr = new Error('The operation was aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      return {
        status: 201,
        ok: true,
        json: async () => ({
          token: `tok_${orderId}`,
          redirect_url: redirectUrl,
        }),
      };
    }

    const statusMatch = urlStr.match(/\/v2\/([^/]+)\/status$/);
    if (statusMatch) {
      const orderId = decodeURIComponent(statusMatch[1]);
      const record = midtransOrders.get(orderId);
      if (!record) {
        return {
          status: 200,
          ok: true,
          json: async () => ({
            status_code: '404',
            status_message: "Transaction doesn't exist.",
          }),
        };
      }
      return {
        status: 200,
        ok: true,
        json: async () => ({
          status_code: record.statusCode,
          order_id: record.orderId,
          transaction_id: record.transactionId,
          gross_amount: record.grossAmount,
          currency: 'IDR',
          payment_type: 'qris',
          transaction_status: record.transactionStatus,
          fraud_status: record.fraudStatus,
        }),
      };
    }

    throw new Error(`Unexpected URL in mockFetch: ${urlStr}`);
  };

  const env = {
    MIDTRANS_SERVER_KEY: testServerKey,
    MIDTRANS_IS_PRODUCTION: 'false',
    MIDTRANS_SNAP_BASE_URL: 'https://app.sandbox.midtrans.com',
    MIDTRANS_API_BASE_URL: 'https://api.sandbox.midtrans.com',
  };

  const gateway = createMidtransGatewayClient({ env, fetchImpl: mockFetch });
  const silentLogger = { info: () => {}, error: () => {} };

  const deliveryDeps = {
    db,
    messaging,
    fieldValue,
    logger: silentLogger,
  };

  const paymentDeps = {
    ...deliveryDeps,
    auth,
    gateway,
    env,
    nowFn: () => {
      nowMs += 1000;
      return nowMs;
    },
    onPaymentTransition: async ({ before, after, paymentId }) => {
      const dispatch = evaluatePaymentStatusTrigger(before, after, paymentId);
      if (dispatch) {
        await dispatchNotificationsToRecipients(dispatch, deliveryDeps);
      }
    },
  };

  async function invokeHttp({ method, url, token, body }) {
    let statusCode = 200;
    const headersOut = {};
    let rawBodyOut = '';

    const req = {
      method,
      url,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body,
    };
    const res = {
      set statusCode(val) {
        statusCode = val;
      },
      get statusCode() {
        return statusCode;
      },
      setHeader(k, v) {
        headersOut[k.toLowerCase()] = v;
      },
      end(chunk) {
        rawBodyOut = chunk || '';
      },
    };

    await handlePaymentHttpRequest(req, res, paymentDeps);
    return {
      status: statusCode,
      body: rawBodyOut ? JSON.parse(rawBodyOut) : {},
    };
  }

  return {
    store,
    midtransOrders,
    multicastCalls,
    deliveryDeps,
    paymentDeps,
    invokeHttp,
    getSnapCreateCount: () => snapCreateCount,
    triggerTimeoutOnNextSnapAccept: () => {
      simulateNextSnapTimeoutAfterAccept = true;
    },
    seedDoc(col, id, data) {
      store.set(`${col}/${id}`, resolveValue(data));
    },
    getDocData(col, id) {
      return store.get(`${col}/${id}`);
    },
    listCollection(col) {
      const items = [];
      for (const [key, val] of store.entries()) {
        const [cName, id] = key.split('/');
        if (cName === col) items.push({ id, ...val });
      }
      return items;
    },
  };
}

async function main() {
  console.log('=== PENGUJIAN MIDTRANS SANDBOX, WEBHOOK & NOTIFIKASI PEMBAYARAN (SPRINT 4 — FRITZ) ===\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, detail) {
    if (!condition) {
      throw new Error(detail || 'Assertion failed');
    }
  }

  async function runTest(name, fn) {
    try {
      await fn();
      console.log(`✅ PASSED: ${name}`);
      passed += 1;
    } catch (err) {
      console.error(`❌ FAILED: ${name} -> ${err && err.message ? err.message : err}`);
      failed += 1;
    }
  }

  const TEST_KEY = 'SB-Mid-server-UNIT_TEST_KEY_123';

  // 1. S4-F01: Penjagaan Sandbox, Signature SHA-512, dan Mapping Status
  await runTest('S4-F01: Menolak konfigurasi production atau URL non-sandbox', async () => {
    let blockedProd = false;
    try {
      resolveGatewayConfig({
        MIDTRANS_SERVER_KEY: TEST_KEY,
        MIDTRANS_IS_PRODUCTION: 'true',
      });
    } catch {
      blockedProd = true;
    }
    let blockedUrl = false;
    try {
      resolveGatewayConfig({
        MIDTRANS_SERVER_KEY: TEST_KEY,
        MIDTRANS_SNAP_BASE_URL: 'https://app.midtrans.com',
      });
    } catch {
      blockedUrl = true;
    }
    assert(blockedProd && blockedUrl, 'Production flag atau URL non-sandbox harus ditolak');
  });

  await runTest('S4-F03: Verifikasi SHA-512 signature_key dan pemetaan status Midtrans akurat', async () => {
    const validSig = computeMidtransSignature({
      orderId: 'PPK-ORD-1',
      statusCode: '200',
      grossAmount: '15000.00',
      serverKey: TEST_KEY,
    });

    assert(
      verifyMidtransSignature(
        {
          order_id: 'PPK-ORD-1',
          status_code: '200',
          gross_amount: '15000.00',
          signature_key: validSig,
        },
        TEST_KEY,
      ) === true,
      'Signature sah harus diterima',
    );

    assert(
      verifyMidtransSignature(
        {
          order_id: 'PPK-ORD-1',
          status_code: '200',
          gross_amount: '5000.00',
          signature_key: validSig,
        },
        TEST_KEY,
      ) === false,
      'Manipulasi gross_amount harus gagal verifikasi signature',
    );

    assert(parseGrossAmountToInt('15000.00') === 15000, '15000.00 -> 15000');
    assert(parseGrossAmountToInt('15000.50') === null, 'Pecahan sen harus ditolak');

    assert(mapMidtransStatusToAppStatus('settlement', 'accept').appStatus === 'success');
    assert(mapMidtransStatusToAppStatus('capture', 'accept').appStatus === 'success');
    const challenge = mapMidtransStatusToAppStatus('capture', 'challenge');
    assert(
      challenge.appStatus === 'pending' &&
        challenge.holdForReconciliation === true &&
        challenge.requiresAction === true,
      'capture + challenge tidak boleh otomatis dianggap success',
    );
    assert(mapMidtransStatusToAppStatus('expire', null).appStatus === 'failed');
    const refund = mapMidtransStatusToAppStatus('refund', null);
    assert(
      refund.appStatus === 'pending' && refund.holdForReconciliation === true,
      'Status ambigu/refund ditahan untuk rekonsiliasi',
    );
  });

  // Siapkan lingkungan terintegrasi untuk skenario U19–U30
  const harness = createTestHarness(TEST_KEY);
  harness.seedDoc('users', 'stu-1', {
    uid: 'stu-1',
    name: 'Budi Praktikan',
    email: 'budi@univ.ac.id',
    role: 'student',
    fcmTokens: ['fcm-tok-stu1'],
  });
  harness.seedDoc('users', 'stu-2', {
    uid: 'stu-2',
    name: 'Siti Tanpa Token',
    email: 'siti@univ.ac.id',
    role: 'student',
    fcmTokens: [], // simulasi izin notifikasi ditolak / token kosong (U30)
  });
  harness.seedDoc('users', 'aslab-1', {
    uid: 'aslab-1',
    name: 'Aslab PPK',
    role: 'aslab',
    courseIds: ['IF301'],
  });
  harness.seedDoc('users', 'aslab-other', {
    uid: 'aslab-other',
    name: 'Aslab Luar',
    role: 'aslab',
    courseIds: ['IF999'],
  });

  harness.seedDoc('attendances', 'sch1_stu-1', {
    scheduleId: 'sch1',
    studentId: 'stu-1',
    status: 'Hadir',
    punctuality: 'LATE',
  });

  harness.seedDoc('fines', 'sch1_stu-1', {
    id: 'sch1_stu-1',
    attendanceId: 'sch1_stu-1',
    scheduleId: 'sch1',
    studentId: 'stu-1',
    studentName: 'Budi Praktikan',
    nim: '240601221001',
    laboratoryId: 'lab-a',
    laboratoryName: 'Lab Pemrograman A',
    courseId: 'IF301',
    courseName: 'Pemrograman Perangkat Bergerak',
    className: 'Kelas A',
    amount: 15000,
    currency: 'IDR',
    status: 'unpaid',
    paidPaymentId: null,
    createdAt: Date.now(),
    paidAt: null,
  });

  harness.seedDoc('fines', 'sch1_stu-2', {
    id: 'sch1_stu-2',
    attendanceId: 'sch1_stu-2',
    scheduleId: 'sch1',
    studentId: 'stu-2',
    studentName: 'Siti Tanpa Token',
    laboratoryId: 'lab-a',
    courseId: 'IF301',
    courseName: 'Pemrograman Perangkat Bergerak',
    amount: 10000,
    currency: 'IDR',
    status: 'unpaid',
    paidPaymentId: null,
    createdAt: Date.now(),
    paidAt: null,
  });

  harness.seedDoc('fines', 'sch1_waived', {
    id: 'sch1_waived',
    attendanceId: 'sch1_waived',
    scheduleId: 'sch1',
    studentId: 'stu-1',
    laboratoryId: 'lab-a',
    courseId: 'IF301',
    amount: 10000,
    currency: 'IDR',
    status: 'waived',
    paidPaymentId: null,
    createdAt: Date.now(),
    paidAt: null,
  });

  // 2. U19 & S4-F04: Notifikasi Tagihan Baru + Ledger Idempotent + U30 (Token Kosong)
  await runTest('U19 & U30: FINE_CREATED terkirim hanya ke pemilik, idempotent saat retry, dan aman walau fcmTokens kosong', async () => {
    const fine1 = harness.getDocData('fines', 'sch1_stu-1');
    const dispatch1 = evaluateFineCreatedTrigger(fine1, 'sch1_stu-1');
    const res1 = await dispatchNotificationsToRecipients(dispatch1, harness.deliveryDeps);
    const res1Retry = await dispatchNotificationsToRecipients(dispatch1, harness.deliveryDeps);

    assert(
      res1.storedCount === 1 &&
        res1.sentTokenCount === 1 &&
        res1Retry.duplicateSkippedCount === 1 &&
        res1Retry.storedCount === 0,
      `Retry FINE_CREATED tidak boleh membuat duplikat: ${JSON.stringify({ res1, res1Retry })}`,
    );

    const fine2 = harness.getDocData('fines', 'sch1_stu-2');
    const dispatch2 = evaluateFineCreatedTrigger(fine2, 'sch1_stu-2');
    const res2 = await dispatchNotificationsToRecipients(dispatch2, harness.deliveryDeps);
    assert(
      res2.storedCount === 1 && res2.skippedNoTokenCount === 1,
      'User tanpa FCM token tetap tercatat riwayat notifikasinya tanpa gagal',
    );
  });

  // 3. U20: Keamanan Kepemilikan, Token & Anti-Manipulasi Nominal
  await runTest('U20: Menolak request tanpa token, pembayaran tagihan milik akun lain, dan tagihan waived', async () => {
    const noAuth = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/create',
      body: { fineId: 'sch1_stu-1' },
    });
    assert(noAuth.status === 401, 'Tanpa Bearer token harus 401');

    const wrongUser = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/create',
      token: 'valid-token:stu-2',
      body: { fineId: 'sch1_stu-1' },
    });
    assert(wrongUser.status === 403, 'Membayar fine milik stu-1 oleh stu-2 harus 403');

    const waivedRes = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/create',
      token: 'valid-token:stu-1',
      body: { fineId: 'sch1_waived' },
    });
    assert(waivedRes.status === 409 && waivedRes.body.error.code === 'FINE_WAIVED');
  });

  // 4. U21, U22 & U26: Pembuatan Transaksi Snap, Abaikan Manipulasi Amount, dan Idempotensi Double-Tap
  let attempt1 = null;
  await runTest('U21, U22 & U26: Membuat transaksi Sandbox dengan nominal server, menjaga fine tetap unpaid, dan idempotent saat double-tap', async () => {
    const create1 = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/create',
      token: 'valid-token:stu-1',
      body: { fineId: 'sch1_stu-1', amount: 1 }, // mencoba manipulasi nominal menjadi Rp1!
    });
    assert(create1.status === 201, `Expected 201, got ${create1.status}`);
    assert(create1.body.amount === 15000, 'Nominal wajib diambil dari fines.amount (15000), bukan input client');
    assert(
      create1.body.redirectUrl.startsWith('https://app.sandbox.midtrans.com/'),
      'Redirect URL harus berasal dari Midtrans Sandbox',
    );
    assert(create1.body.status === 'pending' && create1.body.reusedActiveAttempt === false);

    // Fine belum boleh lunas saat Snap dibuat (U22)
    assert(harness.getDocData('fines', 'sch1_stu-1').status === 'unpaid');

    // Double-tap / klik ulang mengembalikan order aktif yang sama tanpa hit Snap kedua kali
    const snapCountBefore = harness.getSnapCreateCount();
    const createDup = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/create',
      token: 'valid-token:stu-1',
      body: { fineId: 'sch1_stu-1' },
    });
    assert(
      createDup.status === 200 &&
        createDup.body.reusedActiveAttempt === true &&
        createDup.body.paymentId === create1.body.paymentId &&
        createDup.body.orderId === create1.body.orderId &&
        harness.getSnapCreateCount() === snapCountBefore,
      'Double-tap wajib mengembalikan attempt aktif yang sama tanpa membuat order Midtrans baru',
    );

    attempt1 = create1.body;
  });

  // 5. U25: Webhook Palsu & Mismatch Nominal Ditolak
  await runTest('U25: Webhook dengan signature palsu atau mismatch nominal ditolak tanpa mengubah status fine', async () => {
    const forged = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/webhook',
      body: {
        order_id: attempt1.orderId,
        status_code: '200',
        gross_amount: '15000.00',
        transaction_status: 'settlement',
        signature_key: '0'.repeat(128),
      },
    });
    assert(forged.status === 401, 'Signature palsu harus 401');
    assert(harness.getDocData('fines', 'sch1_stu-1').status === 'unpaid');

    // Test ping resmi Midtrans Dashboard (order_id: payment_notif_test_*) dengan signature sah mengembalikan 200 OK
    const testPingSig = computeMidtransSignature({
      orderId: 'payment_notif_test_001',
      statusCode: '200',
      grossAmount: '10000.00',
      serverKey: TEST_KEY,
    });
    const testPingRes = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/webhook',
      body: {
        order_id: 'payment_notif_test_001',
        status_code: '200',
        gross_amount: '10000.00',
        transaction_status: 'settlement',
        signature_key: testPingSig,
      },
    });
    assert(testPingRes.status === 200 && testPingRes.body.testPing === true);

    // Simulasi anomali server-to-server mengembalikan nominal berbeda (Rp5.000 padahal tagihan Rp15.000)
    harness.midtransOrders.get(attempt1.orderId).grossAmount = '5000.00';
    harness.midtransOrders.get(attempt1.orderId).transactionStatus = 'settlement';
    harness.midtransOrders.get(attempt1.orderId).statusCode = '200';

    const mismatchSig = computeMidtransSignature({
      orderId: attempt1.orderId,
      statusCode: '200',
      grossAmount: '5000.00',
      serverKey: TEST_KEY,
    });
    const mismatchRes = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/webhook',
      body: {
        order_id: attempt1.orderId,
        status_code: '200',
        gross_amount: '5000.00',
        transaction_status: 'settlement',
        signature_key: mismatchSig,
      },
    });
    assert(mismatchRes.status === 400 && mismatchRes.body.error.code === 'AMOUNT_MISMATCH');
    assert(harness.getDocData('fines', 'sch1_stu-1').status === 'unpaid');

    // Kembalikan nominal asli untuk skenario berikutnya
    harness.midtransOrders.get(attempt1.orderId).grossAmount = '15000.00';
  });

  // 6. U24: Pembayaran Expired/Gagal -> Fine Tetap Unpaid, Notifikasi Gagal, & Retry Membuka Attempt Baru
  let attempt2 = null;
  await runTest('U24: Attempt pertama expire -> fine tetap unpaid, PAYMENT_FAILED tercatat, dan retry membuat attempt ke-2 dengan aman', async () => {
    harness.midtransOrders.get(attempt1.orderId).transactionStatus = 'expire';
    harness.midtransOrders.get(attempt1.orderId).statusCode = '407';

    const expireSig = computeMidtransSignature({
      orderId: attempt1.orderId,
      statusCode: '407',
      grossAmount: '15000.00',
      serverKey: TEST_KEY,
    });

    const webhookExpire = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/webhook',
      body: {
        order_id: attempt1.orderId,
        status_code: '407',
        gross_amount: '15000.00',
        transaction_status: 'expire',
        signature_key: expireSig,
      },
    });

    assert(webhookExpire.status === 200 && webhookExpire.body.status === 'failed');
    assert(harness.getDocData('fines', 'sch1_stu-1').status === 'unpaid');
    assert(harness.getDocData('fines', 'sch1_stu-1').activePaymentId === null);

    const failedNotifs = harness
      .listCollection('notifications')
      .filter((n) => n.type === 'PAYMENT_FAILED' && n.recipientUid === 'stu-1');
    assert(failedNotifs.length === 1, 'Harus membuat tepat 1 notifikasi PAYMENT_FAILED');

    // Retry membuat attempt ke-2 yang baru
    const retryRes = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/create',
      token: 'valid-token:stu-1',
      body: { fineId: 'sch1_stu-1' },
    });
    assert(
      retryRes.status === 201 &&
        retryRes.body.paymentId !== attempt1.paymentId &&
        retryRes.body.orderId !== attempt1.orderId,
      'Setelah attempt 1 terminal failed, retry harus membuat attempt baru',
    );
    attempt2 = retryRes.body;
  });

  // 7. U23, U26 & U27: Webhook Settlement Valid, Idempotensi Duplikat/Out-of-Order, dan Kehadiran Tetap LATE
  await runTest('U23, U26 & U27: Settlement valid melunasi fine, tahan duplikat/out-of-order, dan tidak mengubah Hadir/LATE', async () => {
    harness.midtransOrders.get(attempt2.orderId).transactionStatus = 'settlement';
    harness.midtransOrders.get(attempt2.orderId).fraudStatus = 'accept';
    harness.midtransOrders.get(attempt2.orderId).statusCode = '200';

    const settleSig = computeMidtransSignature({
      orderId: attempt2.orderId,
      statusCode: '200',
      grossAmount: '15000.00',
      serverKey: TEST_KEY,
    });

    const settleRes = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/webhook',
      body: {
        order_id: attempt2.orderId,
        status_code: '200',
        gross_amount: '15000.00',
        transaction_status: 'settlement',
        fraud_status: 'accept',
        signature_key: settleSig,
      },
    });
    assert(settleRes.status === 200 && settleRes.body.status === 'success');

    const fineAfter = harness.getDocData('fines', 'sch1_stu-1');
    assert(
      fineAfter.status === 'paid' &&
        fineAfter.paidPaymentId === attempt2.paymentId &&
        fineAfter.paidAt !== null,
      'Fine harus berubah menjadi paid dengan paidPaymentId & paidAt terisi',
    );

    // U27: Kehadiran & keterlambatan tidak berubah sama sekali
    const attAfter = harness.getDocData('attendances', 'sch1_stu-1');
    assert(
      attAfter.status === 'Hadir' && attAfter.punctuality === 'LATE',
      'Pelunasan denda dilarang mengubah attendances.status atau punctuality',
    );

    // U26a: Webhook settlement duplikat tidak boleh menggandakan notifikasi
    const dupRes = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/webhook',
      body: {
        order_id: attempt2.orderId,
        status_code: '200',
        gross_amount: '15000.00',
        transaction_status: 'settlement',
        fraud_status: 'accept',
        signature_key: settleSig,
      },
    });
    assert(dupRes.status === 200 && dupRes.body.duplicate === true);

    // U26b: Callback pending terlambat (out-of-order) tidak boleh menurunkan status success
    harness.midtransOrders.get(attempt2.orderId).transactionStatus = 'pending';
    harness.midtransOrders.get(attempt2.orderId).statusCode = '201';
    const latePendingSig = computeMidtransSignature({
      orderId: attempt2.orderId,
      statusCode: '201',
      grossAmount: '15000.00',
      serverKey: TEST_KEY,
    });
    const outOfOrderRes = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/webhook',
      body: {
        order_id: attempt2.orderId,
        status_code: '201',
        gross_amount: '15000.00',
        transaction_status: 'pending',
        signature_key: latePendingSig,
      },
    });
    assert(
      outOfOrderRes.status === 200 &&
        outOfOrderRes.body.ignoredOutOfOrder === true &&
        harness.getDocData('payments', attempt2.paymentId).status === 'success' &&
        harness.getDocData('fines', 'sch1_stu-1').status === 'paid',
      'Callback pending terlambat tidak boleh menurunkan status success/paid',
    );

    const successNotifs = harness
      .listCollection('notifications')
      .filter((n) => n.type === 'PAYMENT_SUCCESS' && n.recipientUid === 'stu-1');
    assert(successNotifs.length === 1, 'Harus tercatat tepat 1 notifikasi PAYMENT_SUCCESS');
  });

  // 8. Otorisasi `GET /payments/:paymentId` & Rekonsiliasi Timeout (`S4-F02` & `S4-F03`)
  await runTest('S4-F02 & S4-F03: Otorisasi GET /payments/:id ketat & pemulihan timeout memakai orderId yang sama', async () => {
    const ownerGet = await harness.invokeHttp({
      method: 'GET',
      url: `/payments/${attempt2.paymentId}`,
      token: 'valid-token:stu-1',
    });
    assert(ownerGet.status === 200 && ownerGet.body.status === 'success');

    const otherStuGet = await harness.invokeHttp({
      method: 'GET',
      url: `/payments/${attempt2.paymentId}`,
      token: 'valid-token:stu-2',
    });
    assert(otherStuGet.status === 403, 'Praktikan lain dilarang membaca status pembayaran');

    const scopedAslabGet = await harness.invokeHttp({
      method: 'GET',
      url: `/payments/${attempt2.paymentId}`,
      token: 'valid-token:aslab-1',
    });
    assert(scopedAslabGet.status === 200, 'Aslab pemilik course diizinkan membaca status');

    const outOfScopeAslabGet = await harness.invokeHttp({
      method: 'GET',
      url: `/payments/${attempt2.paymentId}`,
      token: 'valid-token:aslab-other',
    });
    assert(outOfScopeAslabGet.status === 403, 'Aslab luar course harus ditolak 403');

    // Simulasi timeout pada stu-2 setelah Midtrans menerima order
    harness.triggerTimeoutOnNextSnapAccept();
    const timeoutCreate = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/create',
      token: 'valid-token:stu-2',
      body: { fineId: 'sch1_stu-2' },
    });
    assert(timeoutCreate.status === 504, 'Timeout awal mengembalikan 504');

    const stu2Fine = harness.getDocData('fines', 'sch1_stu-2');
    const reservedPayment = harness.getDocData('payments', stu2Fine.activePaymentId);
    assert(Boolean(reservedPayment && reservedPayment.orderId), 'Reservasi orderId harus tersimpan');

    // Jika ternyata user sudah menyelesaikan pembayaran pada order yang sempat timeout tadi,
    // retry berikutnya merekonsiliasi orderId yang SAMA dan tidak membuat order baru!
    harness.midtransOrders.get(reservedPayment.orderId).transactionStatus = 'settlement';
    harness.midtransOrders.get(reservedPayment.orderId).statusCode = '200';
    const snapCountBeforeReconcile = harness.getSnapCreateCount();

    const retryAfterTimeout = await harness.invokeHttp({
      method: 'POST',
      url: '/payments/create',
      token: 'valid-token:stu-2',
      body: { fineId: 'sch1_stu-2' },
    });
    assert(
      retryAfterTimeout.status === 409 &&
        retryAfterTimeout.body.error.code === 'FINE_ALREADY_PAID' &&
        harness.getDocData('fines', 'sch1_stu-2').status === 'paid' &&
        harness.getSnapCreateCount() === snapCountBeforeReconcile,
      'Retry setelah timeout wajib merekonsiliasi orderId yang sama tanpa membuat order kedua',
    );
  });

  // 9. U29 & S4-S05: Ringkasan Keuangan Aslab Tidak Menghitung Ganda Retry & Mengabaikan Waived
  await runTest('U29: summarizeVerifiedCourseFinance menghitung tiap fine lunas tepat satu kali dan mengabaikan waived', async () => {
    const allFines = harness.listCollection('fines');
    const summary = summarizeVerifiedCourseFinance(allFines, { courseId: 'IF301' });

    // sch1_stu-1 (15.000, paid walau punya 2 payment attempts) + sch1_stu-2 (10.000, paid) + sch1_waived (10.000, waived)
    assert(
      summary.paidTotal === 25000 &&
        summary.paidCount === 2 &&
        summary.outstandingTotal === 0 &&
        summary.unpaidCount === 0 &&
        summary.waivedCount === 1,
      `Actual finance summary: ${JSON.stringify(summary)}`,
    );

    const httpSummary = await harness.invokeHttp({
      method: 'GET',
      url: '/payments/finance-summary?courseId=IF301',
      token: 'valid-token:aslab-1',
    });
    assert(httpSummary.status === 200 && httpSummary.body.paidTotal === 25000);
  });

  // 10. Client Deduplikasi & Navigasi Notifikasi Sprint 4 (`src/services/notificationTriggerRules.ts`)
  await runTest('S4-F04 Client: Deduplikasi push at-least-once & pemetaan route FineDetail/PaymentHistory/Fallback', async () => {
    const clientRules = loadTsModule(path.join(SRC_DIR, 'services/notificationTriggerRules.ts'));
    const deduper = clientRules.createNotificationDeduplicator();

    const samplePayload = {
      type: 'FINE_CREATED',
      relatedId: 'sch1_stu-1',
      scheduleId: 'sch1',
      fineId: 'sch1_stu-1',
      eventKey: 'FINE_CREATED:sch1_stu-1',
    };
    assert(deduper.shouldProcess(samplePayload) === true);
    assert(deduper.shouldProcess(samplePayload) === false, 'Payload duplikat harus ditahan');

    const fallbackTarget = clientRules.resolveNotificationNavigation(samplePayload, 'student');
    assert(
      fallbackTarget.screen === 'SessionDetail' &&
        fallbackTarget.params.fineId === 'sch1_stu-1',
      'Sebelum route FineDetail terdaftar, fallback aman ke SessionDetail dengan params fineId',
    );

    const fineDetailTarget = clientRules.resolveNotificationNavigation(samplePayload, 'student', {
      availableScreens: ['FineList', 'FineDetail', 'PaymentHistory'],
    });
    assert(
      fineDetailTarget.screen === 'FineDetail' &&
        fineDetailTarget.params.fineId === 'sch1_stu-1',
      'Setelah route Yuma terdaftar, FINE_CREATED langsung mengarah ke FineDetail',
    );

    const paymentHistoryTarget = clientRules.resolveNotificationNavigation(
      {
        type: 'PAYMENT_SUCCESS',
        relatedId: 'sch1_stu-1',
        scheduleId: 'sch1',
        fineId: 'sch1_stu-1',
        paymentId: 'pay-99',
      },
      'student',
      { availableScreens: ['FineList', 'FineDetail', 'PaymentHistory'] },
    );
    assert(
      paymentHistoryTarget.screen === 'PaymentHistory' &&
        paymentHistoryTarget.params.paymentId === 'pay-99',
      'PAYMENT_SUCCESS mengarah ke PaymentHistory',
    );
  });

  console.log(`\n=== HASIL AKHIR: ${passed} passed, ${failed} failed (total ${passed + failed}) ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
