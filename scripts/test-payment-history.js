const assert = require('node:assert/strict');
const { listStudentPaymentHistory, handlePaymentHttpRequest } = require('../functions/paymentHandlers');

function makeSnapshot(id, data) {
  return { id, exists: true, data: () => data };
}


async function testHistoryRouteAuthorization() {
  const paymentDocs = [];
  const db = {
    collection(name) {
      if (name === 'users') {
        return { doc: (uid) => ({ get: async () => makeSnapshot(uid, { role: uid === 'aslab-1' ? 'aslab' : 'student' }) }) };
      }
      if (name === 'payments') {
        return { where: () => ({ limit: () => ({ get: async () => ({ docs: paymentDocs }) }) }) };
      }
      if (name === 'fines') {
        return { doc: (id) => ({ get: async () => makeSnapshot(id, { status: 'unpaid' }) }) };
      }
      throw new Error(`Unexpected collection ${name}`);
    },
  };
  const makeResponse = () => ({
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    end(payload) { this.payload = payload; },
  });

  const studentRes = makeResponse();
  await handlePaymentHttpRequest(
    { method: 'GET', url: '/payments/history', headers: { authorization: 'Bearer valid-token' } },
    studentRes,
    { db, auth: { verifyIdToken: async () => ({ uid: 'student-1' }) }, env: {} },
  );
  assert.equal(studentRes.statusCode, 200);
  assert.equal(JSON.parse(studentRes.payload).payments.length, 0);

  const aslabRes = makeResponse();
  await handlePaymentHttpRequest(
    { method: 'GET', url: '/payments/history', headers: { authorization: 'Bearer valid-token' } },
    aslabRes,
    { db, auth: { verifyIdToken: async () => ({ uid: 'aslab-1' }) }, env: {} },
  );
  assert.equal(aslabRes.statusCode, 403);
  assert.equal(JSON.parse(aslabRes.payload).error.code, 'FORBIDDEN');
}

async function main() {
  const payments = [
    makeSnapshot('pay-old', {
      fineId: 'fine-1', studentId: 'student-1', orderId: 'order-old', amount: 15000,
      status: 'failed', createdAt: '2026-11-30T10:00:00.000Z',
    }),
    makeSnapshot('pay-new', {
      fineId: 'fine-1', studentId: 'student-1', orderId: 'order-new', amount: 15000,
      status: 'success', courseName: 'Pemrograman Mobile', className: 'A', createdAt: '2026-12-01T10:00:00.000Z', paidAt: '2026-12-01T10:01:00.000Z',
    }),
  ];

  const db = {
    collection(name) {
      if (name === 'payments') {
        return {
          where(field, op, value) {
            assert.equal(field, 'studentId');
            assert.equal(op, '==');
            assert.equal(value, 'student-1');
            return {
              limit(count) {
                assert.equal(count, 100);
                return { get: async () => ({ docs: payments }) };
              },
            };
          },
        };
      }
      if (name === 'fines') {
        return {
          doc(id) {
            return {
              get: async () => makeSnapshot(id, { status: 'paid' }),
            };
          },
        };
      }
      throw new Error(`Unexpected collection ${name}`);
    },
  };

  const result = await listStudentPaymentHistory({ uid: 'student-1' }, { db });
  assert.equal(result.payments.length, 2);
  assert.equal(result.payments[0].paymentId, 'pay-new');
  assert.equal(result.payments[0].fineStatus, 'paid');
  assert.equal(result.payments[1].paymentId, 'pay-old');
  assert.equal(result.payments[0].amount, 15000);
  assert.equal(result.payments[0].courseName, 'Pemrograman Mobile');
  assert.equal(result.payments[0].currency, 'IDR');

  await assert.rejects(
    () => listStudentPaymentHistory({ uid: '' }, { db }),
    /Autentikasi diperlukan/,
  );

  console.log('[PASS] Payment history hanya mengembalikan transaksi UID pemilik, field aman, dan urutan terbaru.');
  console.log('[PASS] Payment history menolak UID kosong.');
  await testHistoryRouteAuthorization();
  console.log('[PASS] GET /payments/history hanya menerima role Praktikan dan menolak role Aslab.');
}

main().catch((error) => {
  console.error('[FAIL] Payment history:', error.message || error);
  process.exitCode = 1;
});
