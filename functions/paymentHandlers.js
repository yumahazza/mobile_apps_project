/**
 * Fritz — Payment Handlers, Idempotency, Webhook Verification & Finance Summary (Sprint 4)
 * Mencakup Task: S4-F01, S4-F02, S4-F03, dan S4-F05.
 *
 * Prinsip Keamanan & Konsistensi:
 * 1. UID pengguna SELALU diambil dari verifikasi Firebase ID Token (`Authorization: Bearer ...`).
 * 2. Nominal pembayaran SELALU diambil dari `fines.amount` di Firestore (integer IDR positif).
 * 3. Reservasi/kunci `activePaymentId` disimpan dalam transaksi Firestore SEBELUM memanggil Midtrans Snap.
 *    Double-tap / retry mengembalikan transaksi aktif yang sama; timeout direkonsiliasi pada `orderId` yang sama.
 * 4. Webhook Midtrans diverifikasi ganda: SHA-512 `signature_key` + `GET /v2/{orderId}/status` server-to-server,
 *    kecocokan nominal & environment Sandbox, transisi status monotonik (`success` tidak pernah turun),
 *    dan ledger event deterministik (`payment_webhook_events`) agar idempotent.
 * 5. Pelunasan denda TIDAK PERNAH mengubah `attendances.status`, `punctuality`, ataupun `leave_requests`.
 */

const { Buffer } = require('buffer');
const crypto = require('crypto');
const {
  GatewayError,
  createMidtransGatewayClient,
  parseGrossAmountToInt,
  mapMidtransStatusToAppStatus,
} = require('./paymentGateway');

const SNAP_DEFAULT_EXPIRY_MS = 24 * 60 * 60 * 1000;
const REQUEST_BODY_READ_TIMEOUT_MS = 10000;

function resolveGateway(deps) {
  if (deps && deps.gateway) return deps.gateway;
  return createMidtransGatewayClient({ env: (deps && deps.env) || process.env });
}

const MAX_JSON_BODY_BYTES = 64 * 1024;

class PaymentHttpError extends Error {
  constructor(httpStatus, code, message) {
    super(message);
    this.name = 'PaymentHttpError';
    this.httpStatus = httpStatus;
    this.code = code;
  }
}

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function hashHex(input, length = 24) {
  return crypto.createHash('sha256').update(String(input), 'utf8').digest('hex').slice(0, length);
}

/**
 * Menghasilkan `orderId` unik <= 32 karakter (aman untuk batas 50 karakter Midtrans).
 */
function generateMidtransOrderId(fineId, nowMs = Date.now()) {
  const fineHash = hashHex(fineId, 8).toUpperCase();
  const tsPart = Math.max(0, Math.floor(nowMs)).toString(36).toUpperCase();
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PPK-${fineHash}-${tsPart}-${randPart}`;
}

function timestampToIso(val) {
  if (!val) return null;
  if (typeof val.toDate === 'function') {
    return val.toDate().toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return new Date(val).toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val.trim();
  }
  return null;
}

function timestampToMillis(val) {
  const iso = timestampToIso(val);
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseMidtransDateTimeMs(val) {
  const raw = normalizeText(val);
  if (!raw) return null;
  // Format standar Midtrans: "YYYY-MM-DD HH:mm:ss" dalam zona waktu WIB (+07:00)
  const wibMatch = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/);
  if (wibMatch) {
    const parsed = Date.parse(`${wibMatch[1]}T${wibMatch[2]}+07:00`);
    return Number.isNaN(parsed) ? null : parsed;
  }
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? null : parsed;
}

function sanitizePaymentResponse(paymentId, paymentData, fineStatus) {
  return {
    paymentId,
    fineId: String(paymentData.fineId || ''),
    orderId: String(paymentData.orderId || ''),
    studentId: String(paymentData.studentId || ''),
    scheduleId: String(paymentData.scheduleId || ''),
    laboratoryId: String(paymentData.laboratoryId || ''),
    courseId: String(paymentData.courseId || ''),
    amount: Number(paymentData.amount || 0),
    currency: 'IDR',
    status: paymentData.status || 'pending',
    fineStatus: fineStatus || 'unpaid',
    gatewayStatus: paymentData.gatewayStatus || null,
    redirectUrl: paymentData.redirectUrl || null,
    reconciliationRequired: Boolean(paymentData.reconciliationRequired),
    requiresAction: Boolean(paymentData.requiresAction),
    createdAt: timestampToIso(paymentData.createdAt),
    updatedAt: timestampToIso(paymentData.updatedAt),
    paidAt: timestampToIso(paymentData.paidAt),
  };
}

/**
 * Memverifikasi header `Authorization: Bearer <Firebase ID Token>` dan memuat role/cakupan pengguna.
 */
async function verifyBearerRequest(req, deps) {
  const { auth, db } = deps;
  const authHeader = normalizeText(
    (req.headers && (req.headers.authorization || req.headers.Authorization)) || '',
  );

  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    throw new PaymentHttpError(
      401,
      'UNAUTHENTICATED',
      'Token autentikasi Firebase diperlukan (Authorization: Bearer <token>).',
    );
  }

  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) {
    throw new PaymentHttpError(401, 'UNAUTHENTICATED', 'Token autentikasi kosong.');
  }

  let decoded;
  try {
    decoded = await auth.verifyIdToken(rawToken);
  } catch {
    throw new PaymentHttpError(
      401,
      'UNAUTHENTICATED',
      'Token autentikasi tidak valid atau telah kedaluwarsa.',
    );
  }

  const uid = normalizeText(decoded && decoded.uid);
  if (!uid) {
    throw new PaymentHttpError(401, 'UNAUTHENTICATED', 'UID pada token tidak ditemukan.');
  }

  let role = 'student';
  let courseIds = [];
  let userName = '';
  let userEmail = normalizeText(decoded.email);

  try {
    const userSnap = await db.collection('users').doc(uid).get();
    if (userSnap.exists) {
      const userData = userSnap.data() || {};
      if (typeof userData.role === 'string') {
        role = userData.role;
      }
      if (Array.isArray(userData.courseIds)) {
        courseIds = userData.courseIds.filter((item) => typeof item === 'string');
      }
      userName = normalizeText(userData.name);
      userEmail = normalizeText(userData.email) || userEmail;
    }
  } catch {
    // Jika profil belum lengkap, pertahankan default role paling terbatas ('student').
  }

  return { uid, role, courseIds, name: userName, email: userEmail };
}

/**
 * Menerapkan status transaksi yang sudah diverifikasi server-to-server dari Midtrans ke Firestore
 * secara atomik & idempotent (`payments/{paymentId}`, `fines/{fineId}`, dan `payment_webhook_events`).
 */
async function applyVerifiedGatewayStatus({ paymentId, verifiedTx, source, rawEventId }, deps) {
  const { db, fieldValue, logger = console, onPaymentTransition } = deps;

  if (!verifiedTx || !verifiedTx.found) {
    return { updated: false, reason: 'NOT_FOUND_ON_GATEWAY' };
  }

  if (verifiedTx.environment && verifiedTx.environment !== 'sandbox') {
    throw new PaymentHttpError(
      400,
      'ENVIRONMENT_MISMATCH',
      'Transaksi bukan berasal dari lingkungan Midtrans Sandbox.',
    );
  }

  const mapped = mapMidtransStatusToAppStatus(
    verifiedTx.transactionStatus,
    verifiedTx.fraudStatus,
  );
  const grossAmountInt = parseGrossAmountToInt(verifiedTx.grossAmount);

  const eventDescriptor =
    normalizeText(rawEventId) ||
    `${verifiedTx.orderId}:${mapped.gatewayStatus}:${verifiedTx.statusCode || ''}`;
  const eventDocId = `evt_${hashHex(eventDescriptor, 32)}`;

  let transitionNotification = null;

  const txOutcome = await db.runTransaction(async (transaction) => {
    const paymentRef = db.collection('payments').doc(paymentId);
    const eventRef = db.collection('payment_webhook_events').doc(eventDocId);

    const [paymentSnap, eventSnap] = await Promise.all([
      transaction.get(paymentRef),
      transaction.get(eventRef),
    ]);

    if (!paymentSnap.exists) {
      throw new PaymentHttpError(404, 'PAYMENT_NOT_FOUND', 'Data transaksi pembayaran tidak ditemukan.');
    }

    const payment = paymentSnap.data() || {};
    const fineId = normalizeText(payment.fineId);
    const fineRef = db.collection('fines').doc(fineId);
    const fineSnap = await transaction.get(fineRef);

    if (!fineSnap.exists) {
      throw new PaymentHttpError(404, 'FINE_NOT_FOUND', 'Dokumen tagihan terkait tidak ditemukan.');
    }

    const fine = fineSnap.data() || {};

    if (normalizeText(verifiedTx.orderId) !== normalizeText(payment.orderId)) {
      throw new PaymentHttpError(400, 'INVALID_INPUT', 'Order ID verifikasi tidak cocok.');
    }

    if (verifiedTx.currency && verifiedTx.currency.toUpperCase() !== 'IDR') {
      throw new PaymentHttpError(400, 'AMOUNT_MISMATCH', 'Mata uang transaksi harus IDR.');
    }

    const expectedAmount = Number(payment.amount);
    const fineAmount = Number(fine.amount);
    if (
      grossAmountInt === null ||
      grossAmountInt !== expectedAmount ||
      grossAmountInt !== fineAmount
    ) {
      transaction.update(paymentRef, {
        reconciliationRequired: true,
        anomalyReason: 'AMOUNT_MISMATCH',
        gatewayStatus: mapped.gatewayStatus,
        updatedAt: fieldValue.serverTimestamp(),
      });
      return {
        amountMismatch: true,
        expectedAmount,
        receivedAmount: verifiedTx.grossAmount,
      };
    }

    if (eventSnap.exists && source === 'webhook') {
      return {
        duplicate: true,
        payment: sanitizePaymentResponse(paymentId, payment, fine.status),
      };
    }

    // Transisi monotonik: status `success` yang sudah final TIDAK BOLEH turun menjadi pending/failed.
    if (payment.status === 'success') {
      if (source === 'webhook') {
        transaction.set(eventRef, {
          id: eventDocId,
          paymentId,
          fineId,
          orderId: payment.orderId,
          gatewayStatus: mapped.gatewayStatus,
          ignoredOutOfOrder: mapped.appStatus !== 'success',
          source,
          createdAt: fieldValue.serverTimestamp(),
        });
      }
      return {
        duplicate: mapped.appStatus === 'success',
        ignoredOutOfOrder: mapped.appStatus !== 'success',
        payment: sanitizePaymentResponse(paymentId, payment, fine.status),
      };
    }

    // Jika attempt sudah terminal `failed` dan datang callback `pending` terlambat, abaikan penurunan mundur.
    if (payment.status === 'failed' && mapped.appStatus === 'pending') {
      if (source === 'webhook') {
        transaction.set(eventRef, {
          id: eventDocId,
          paymentId,
          fineId,
          orderId: payment.orderId,
          gatewayStatus: mapped.gatewayStatus,
          ignoredOutOfOrder: true,
          source,
          createdAt: fieldValue.serverTimestamp(),
        });
      }
      return {
        ignoredOutOfOrder: true,
        payment: sanitizePaymentResponse(paymentId, payment, fine.status),
      };
    }

    const nowTs = fieldValue.serverTimestamp();
    const beforeSnapshot = { ...payment };
    let nextFineStatus = fine.status;
    let nextPaymentPatch = {
      gatewayStatus: mapped.gatewayStatus,
      reconciliationRequired: mapped.holdForReconciliation,
      requiresAction: mapped.requiresAction,
      updatedAt: nowTs,
    };

    if (mapped.appStatus === 'success') {
      // Cegah penghitungan pemasukan ganda jika ada attempt lain yang sudah lebih dulu melunasi fine yang sama.
      if (
        fine.status === 'paid' &&
        fine.paidPaymentId &&
        fine.paidPaymentId !== paymentId
      ) {
        nextPaymentPatch = {
          ...nextPaymentPatch,
          status: 'success',
          paidAt: nowTs,
          reconciliationRequired: true,
          anomalyDuplicatePaidAttempt: true,
          anomalyReason: 'DUPLICATE_PAID_ATTEMPT_FOR_SAME_FINE',
        };
        transaction.update(paymentRef, nextPaymentPatch);
      } else {
        nextPaymentPatch = {
          ...nextPaymentPatch,
          status: 'success',
          paidAt: nowTs,
        };
        nextFineStatus = 'paid';
        transaction.update(paymentRef, nextPaymentPatch);
        transaction.update(fineRef, {
          status: 'paid',
          paidAt: nowTs,
          paidPaymentId: paymentId,
          activePaymentId: null,
          updatedAt: nowTs,
        });

        transitionNotification = {
          before: beforeSnapshot,
          after: { ...payment, ...nextPaymentPatch, id: paymentId },
          paymentId,
        };
      }
    } else if (mapped.appStatus === 'failed') {
      nextPaymentPatch = {
        ...nextPaymentPatch,
        status: 'failed',
      };
      transaction.update(paymentRef, nextPaymentPatch);

      if (fine.activePaymentId === paymentId) {
        transaction.update(fineRef, {
          activePaymentId: null,
          updatedAt: nowTs,
        });
      }

      if (beforeSnapshot.status !== 'failed') {
        transitionNotification = {
          before: beforeSnapshot,
          after: { ...payment, ...nextPaymentPatch, id: paymentId },
          paymentId,
        };
      }
    } else {
      nextPaymentPatch = {
        ...nextPaymentPatch,
        status: 'pending',
      };
      transaction.update(paymentRef, nextPaymentPatch);

      if (mapped.requiresAction && !beforeSnapshot.requiresAction) {
        transitionNotification = {
          before: beforeSnapshot,
          after: { ...payment, ...nextPaymentPatch, id: paymentId },
          paymentId,
        };
      }
    }

    if (source === 'webhook') {
      transaction.set(eventRef, {
        id: eventDocId,
        paymentId,
        fineId,
        orderId: payment.orderId,
        gatewayStatus: mapped.gatewayStatus,
        appliedStatus: nextPaymentPatch.status,
        source,
        createdAt: nowTs,
      });
    }

    const updatedView = {
      ...payment,
      ...nextPaymentPatch,
    };

    return {
      duplicate: false,
      ignoredOutOfOrder: false,
      payment: sanitizePaymentResponse(paymentId, updatedView, nextFineStatus),
    };
  });

  if (txOutcome && txOutcome.amountMismatch) {
    logger.error('[Payments] Anomali nominal Midtrans terdeteksi', {
      paymentId,
      orderId: verifiedTx.orderId,
      expectedAmount: txOutcome.expectedAmount,
      receivedAmount: txOutcome.receivedAmount,
    });
    throw new PaymentHttpError(
      400,
      'AMOUNT_MISMATCH',
      'Nominal pembayaran dari gateway tidak sesuai dengan nominal tagihan.',
    );
  }

  if (transitionNotification && typeof onPaymentTransition === 'function') {
    try {
      await onPaymentTransition(transitionNotification);
    } catch (notifErr) {
      logger.error(
        '[Payments] Pengiriman notifikasi pembayaran gagal (status transaksi tetap aman):',
        notifErr && notifErr.message ? notifErr.message : notifErr,
      );
    }
  }

  return txOutcome;
}

/**
 * Mereksonsiliasi payment attempt `pending` terhadap Midtrans Core API `/v2/{orderId}/status`.
 */
async function reconcilePendingAttempt(paymentId, orderId, deps) {
  const { db, fieldValue, nowFn = () => Date.now(), logger = console } = deps;
  const gateway = resolveGateway(deps);

  let verifiedTx;
  try {
    verifiedTx = await gateway.fetchTransactionStatus(orderId);
  } catch (err) {
    logger.error('[Payments] Rekonsiliasi status ke Midtrans tertunda:', err.message || err);
    return { gatewayReachable: false, found: true };
  }

  if (!verifiedTx.found) {
    // Pada Midtrans Snap Sandbox, GET /v2/{orderId}/status mengembalikan 404
    // sampai praktikan memilih metode pembayaran di halaman Snap Checkout.
    // Bila attempt sudah memiliki redirectUrl yang masih dalam masa berlaku (< 24 jam),
    // pertahankan status pending agar sesi Snap aktif tidak langsung dimatikan.
    let keptActiveSnap = false;
    await db.runTransaction(async (transaction) => {
      const paymentRef = db.collection('payments').doc(paymentId);
      const snap = await transaction.get(paymentRef);
      if (!snap.exists) return;
      const pData = snap.data() || {};
      if (pData.status !== 'pending') return;

      const createdAtMs = timestampToMillis(pData.createdAt);
      const isWithinSnapWindow =
        Boolean(pData.redirectUrl) &&
        !pData.reconciliationRequired &&
        (createdAtMs === null || nowFn() - createdAtMs < SNAP_DEFAULT_EXPIRY_MS);

      if (isWithinSnapWindow) {
        keptActiveSnap = true;
        return;
      }

      const fineId = normalizeText(pData.fineId);
      const fineRef = fineId ? db.collection('fines').doc(fineId) : null;
      const fineSnap = fineRef ? await transaction.get(fineRef) : null;

      transaction.update(paymentRef, {
        status: 'failed',
        gatewayStatus: 'not_found_expired',
        reconciliationRequired: false,
        updatedAt: fieldValue.serverTimestamp(),
      });

      if (fineSnap && fineSnap.exists && (fineSnap.data() || {}).activePaymentId === paymentId) {
        transaction.update(fineRef, {
          activePaymentId: null,
          updatedAt: fieldValue.serverTimestamp(),
        });
      }
    });

    if (keptActiveSnap) {
      return { gatewayReachable: true, found: true, awaitingMethodSelection: true };
    }

    return { gatewayReachable: true, found: false };
  }

  let effectiveTx = verifiedTx;
  if (String(verifiedTx.transactionStatus || '').toLowerCase() === 'pending') {
    const expiryMs = parseMidtransDateTimeMs(verifiedTx.expiryTime);
    if (expiryMs !== null && nowFn() >= expiryMs) {
      effectiveTx = {
        ...verifiedTx,
        transactionStatus: 'expire',
      };
    }
  }

  const applied = await applyVerifiedGatewayStatus(
    { paymentId, verifiedTx: effectiveTx, source: 'reconcile' },
    deps,
  );
  return {
    gatewayReachable: true,
    found: true,
    applied,
  };
}

/**
 * `POST /payments/create` (`S4-F02`)
 * Membuat atau mengembalikan transaksi pembayaran aktif pada Midtrans Sandbox untuk `fineId` milik Praktikan.
 */
async function createPaymentTransaction({ uid, callerName, callerEmail, fineId, idempotencyKey }, deps) {
  const { db, fieldValue, nowFn = () => Date.now(), logger = console } = deps;
  const gateway = resolveGateway(deps);

  const normalizedUid = normalizeText(uid);
  const normalizedFineId = normalizeText(fineId);
  const normalizedIdemKey = normalizeText(idempotencyKey);

  if (!normalizedUid) {
    throw new PaymentHttpError(401, 'UNAUTHENTICATED', 'Pengguna belum terautentikasi.');
  }
  if (!normalizedFineId || normalizedFineId.includes('/')) {
    throw new PaymentHttpError(400, 'INVALID_INPUT', 'fineId wajib diisi dengan benar.');
  }

  for (let pass = 0; pass < 2; pass += 1) {
    const reservation = await db.runTransaction(async (transaction) => {
      const fineRef = db.collection('fines').doc(normalizedFineId);
      const fineSnap = await transaction.get(fineRef);

      if (!fineSnap.exists) {
        throw new PaymentHttpError(404, 'FINE_NOT_FOUND', 'Tagihan denda tidak ditemukan.');
      }

      const fine = fineSnap.data() || {};
      if (normalizeText(fine.studentId) !== normalizedUid) {
        throw new PaymentHttpError(
          403,
          'FORBIDDEN',
          'Akses ditolak: Anda tidak dapat membayar tagihan milik pengguna lain.',
        );
      }

      if (fine.status === 'paid') {
        throw new PaymentHttpError(409, 'FINE_ALREADY_PAID', 'Tagihan ini sudah lunas.');
      }
      if (fine.status === 'waived') {
        throw new PaymentHttpError(
          409,
          'FINE_WAIVED',
          'Tagihan ini telah dibebaskan dan tidak perlu dibayar.',
        );
      }
      if (fine.status !== 'unpaid') {
        throw new PaymentHttpError(
          409,
          'INVALID_FINE_STATE',
          'Status tagihan tidak dapat diproses untuk pembayaran.',
        );
      }

      const amount = Number(fine.amount);
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        throw new PaymentHttpError(
          409,
          'INVALID_FINE_STATE',
          'Nominal tagihan pada database tidak valid.',
        );
      }

      const scheduleId = normalizeText(fine.scheduleId);
      const attendanceId = normalizeText(fine.attendanceId) || normalizedFineId;
      if (!scheduleId) {
        throw new PaymentHttpError(
          409,
          'INVALID_FINE_STATE',
          'Relasi jadwal pada dokumen tagihan tidak lengkap.',
        );
      }

      // Verifikasi keterkaitan attendance bila dokumen attendance tersedia
      const attendanceRef = db.collection('attendances').doc(attendanceId);
      const attendanceSnap = await transaction.get(attendanceRef);
      if (attendanceSnap.exists) {
        const attData = attendanceSnap.data() || {};
        if (normalizeText(attData.studentId) && normalizeText(attData.studentId) !== normalizedUid) {
          throw new PaymentHttpError(
            403,
            'FORBIDDEN',
            'Data kehadiran terkait tidak cocok dengan akun Anda.',
          );
        }
      }

      // Cek apakah sudah ada attempt aktif pada tagihan ini (idempotensi double-tap & timeout recovery)
      const activePaymentId = normalizeText(fine.activePaymentId);
      if (activePaymentId) {
        const activeRef = db.collection('payments').doc(activePaymentId);
        const activeSnap = await transaction.get(activeRef);

        if (activeSnap.exists) {
          const activeData = activeSnap.data() || {};
          if (activeData.status === 'success') {
            throw new PaymentHttpError(409, 'FINE_ALREADY_PAID', 'Tagihan ini sudah lunas.');
          }
          if (activeData.status === 'pending') {
            if (activeData.redirectUrl && !activeData.reconciliationRequired) {
              return {
                mode: 'REUSE_ACTIVE',
                paymentId: activePaymentId,
                payment: activeData,
              };
            }
            return {
              mode: 'NEEDS_RECONCILE',
              paymentId: activePaymentId,
              payment: activeData,
            };
          }
        }
      }

      // Cek idempotencyKey spesifik bila dikirim client
      const candidatePaymentId = normalizedIdemKey
        ? `pay_${hashHex(`${normalizedUid}:${normalizedFineId}:${normalizedIdemKey}`, 24)}`
        : db.collection('payments').doc().id;
      const paymentRef = db.collection('payments').doc(candidatePaymentId);
      const existingByKeySnap = normalizedIdemKey ? await transaction.get(paymentRef) : null;

      if (existingByKeySnap && existingByKeySnap.exists) {
        const existingData = existingByKeySnap.data() || {};
        if (existingData.status === 'success') {
          throw new PaymentHttpError(409, 'FINE_ALREADY_PAID', 'Tagihan ini sudah lunas.');
        }
        if (existingData.status === 'pending') {
          if (existingData.redirectUrl && !existingData.reconciliationRequired) {
            return {
              mode: 'REUSE_ACTIVE',
              paymentId: candidatePaymentId,
              payment: existingData,
            };
          }
          return {
            mode: 'NEEDS_RECONCILE',
            paymentId: candidatePaymentId,
            payment: existingData,
          };
        }
        // Jika idempotencyKey merujuk ke attempt yang sudah terminal failed, buat ID attempt baru untuk retry.
      }

      const finalPaymentRef =
        existingByKeySnap && existingByKeySnap.exists
          ? db.collection('payments').doc()
          : paymentRef;
      const finalPaymentId = finalPaymentRef.id;
      const orderId = generateMidtransOrderId(normalizedFineId, nowFn());
      const nowTs = fieldValue.serverTimestamp();

      const newAttempt = {
        id: finalPaymentId,
        fineId: normalizedFineId,
        attendanceId,
        orderId,
        studentId: normalizedUid,
        studentName: normalizeText(fine.studentName) || normalizeText(callerName) || 'Praktikan',
        nim: normalizeText(fine.nim) || '',
        scheduleId,
        laboratoryId: normalizeText(fine.laboratoryId),
        laboratoryName: normalizeText(fine.laboratoryName) || '',
        courseId: normalizeText(fine.courseId),
        courseName: normalizeText(fine.courseName) || 'Praktikum',
        className: normalizeText(fine.className) || '',
        sessionDate: normalizeText(fine.sessionDate),
        sessionTime: normalizeText(fine.sessionTime),
        amount,
        currency: 'IDR',
        status: 'pending',
        gatewayStatus: 'creating',
        redirectUrl: null,
        reconciliationRequired: false,
        requiresAction: false,
        environment: 'sandbox',
        ...(normalizedIdemKey ? { idempotencyKey: normalizedIdemKey } : {}),
        createdAt: nowTs,
        updatedAt: nowTs,
        paidAt: null,
      };

      transaction.set(finalPaymentRef, newAttempt);
      transaction.update(fineRef, {
        activePaymentId: finalPaymentId,
        updatedAt: nowTs,
      });

      return {
        mode: 'CREATED_RESERVATION',
        paymentId: finalPaymentId,
        payment: newAttempt,
      };
    });

    if (reservation.mode === 'REUSE_ACTIVE') {
      const p = reservation.payment;
      // Sebelum mengembalikan attempt lama yang masih pending, segarkan ke Midtrans bila sudah expired/lunas
      const rec = await reconcilePendingAttempt(reservation.paymentId, p.orderId, deps);
      if (rec.found && rec.applied && rec.applied.payment) {
        const refreshed = rec.applied.payment;
        if (refreshed.status === 'success' || refreshed.fineStatus === 'paid') {
          throw new PaymentHttpError(409, 'FINE_ALREADY_PAID', 'Tagihan ini sudah lunas.');
        }
        if (refreshed.status === 'pending' && refreshed.redirectUrl) {
          return {
            paymentId: reservation.paymentId,
            fineId: normalizedFineId,
            orderId: refreshed.orderId,
            amount: refreshed.amount,
            currency: 'IDR',
            redirectUrl: refreshed.redirectUrl,
            status: 'pending',
            reusedActiveAttempt: true,
          };
        }
        // Jika attempt lama ternyata sudah `expire`/`cancel` di Midtrans, loop berikutnya (pass=1) membuka attempt baru!
        if (refreshed.status === 'failed' && pass === 0) {
          continue;
        }
      } else if (!rec.found && pass === 0) {
        // Attempt lama tidak ada di Midtrans dan sudah dibersihkan; lanjut buat attempt baru di pass berikutnya.
        continue;
      }

      return {
        paymentId: reservation.paymentId,
        fineId: normalizedFineId,
        orderId: p.orderId,
        amount: p.amount,
        currency: 'IDR',
        redirectUrl: p.redirectUrl,
        status: 'pending',
        reusedActiveAttempt: true,
      };
    }

    if (reservation.mode === 'NEEDS_RECONCILE') {
      const p = reservation.payment;
      const rec = await reconcilePendingAttempt(reservation.paymentId, p.orderId, deps);
      if (!rec.found && pass === 0) {
        continue;
      }
      if (rec.applied && rec.applied.payment) {
        const refreshed = rec.applied.payment;
        if (refreshed.status === 'success' || refreshed.fineStatus === 'paid') {
          throw new PaymentHttpError(409, 'FINE_ALREADY_PAID', 'Tagihan ini sudah lunas.');
        }
        if (refreshed.status === 'failed' && pass === 0) {
          continue;
        }
        if (refreshed.redirectUrl) {
          return {
            paymentId: reservation.paymentId,
            fineId: normalizedFineId,
            orderId: refreshed.orderId,
            amount: refreshed.amount,
            currency: 'IDR',
            redirectUrl: refreshed.redirectUrl,
            status: 'pending',
            reusedActiveAttempt: true,
          };
        }
      }

      throw new PaymentHttpError(
        503,
        'GATEWAY_ERROR',
        'Transaksi sebelumnya sedang menunggu rekonsiliasi dengan Midtrans Sandbox. Silakan coba sesaat lagi.',
      );
    }

    // Mode CREATED_RESERVATION -> Panggil Midtrans Snap Sandbox
    const { paymentId, payment } = reservation;
    try {
      const snapResult = await gateway.createSnapTransaction({
        orderId: payment.orderId,
        grossAmount: payment.amount,
        itemDetails: [
          {
            id: normalizedFineId.slice(0, 50),
            price: payment.amount,
            quantity: 1,
            name: `Denda Keterlambatan ${payment.courseName || 'Praktikum'}`.slice(0, 50),
          },
        ],
        customerDetails: {
          first_name: (payment.studentName || 'Praktikan').slice(0, 50),
          ...(callerEmail ? { email: callerEmail } : {}),
        },
      });

      await db.collection('payments').doc(paymentId).update({
        redirectUrl: snapResult.redirectUrl,
        ...(snapResult.snapToken ? { snapToken: snapResult.snapToken } : {}),
        gatewayStatus: 'pending',
        reconciliationRequired: false,
        updatedAt: fieldValue.serverTimestamp(),
      });

      logger.info('[Payments] Transaksi Snap Sandbox berhasil dibuat', {
        paymentId,
        fineId: normalizedFineId,
        orderId: payment.orderId,
        amount: payment.amount,
      });

      return {
        paymentId,
        fineId: normalizedFineId,
        orderId: payment.orderId,
        amount: payment.amount,
        currency: 'IDR',
        redirectUrl: snapResult.redirectUrl,
        ...(snapResult.snapToken ? { snapToken: snapResult.snapToken } : {}),
        status: 'pending',
        reusedActiveAttempt: false,
      };
    } catch (error) {
      const isTimeout = Boolean(error && error.isTimeout);

      if (isTimeout) {
        // Jika timeout setelah request terkirim, cek apakah order sempat tercatat di Midtrans
        const rec = await reconcilePendingAttempt(paymentId, payment.orderId, deps);
        if (!rec.gatewayReachable) {
          await db.collection('payments').doc(paymentId).update({
            reconciliationRequired: true,
            gatewayStatus: 'creation_timeout',
            updatedAt: fieldValue.serverTimestamp(),
          });
        }
      } else {
        // Gagal pasti sebelum order aktif di Midtrans -> bebaskan kunci activePaymentId secara atomik
        await db.runTransaction(async (transaction) => {
          const pRef = db.collection('payments').doc(paymentId);
          const fRef = db.collection('fines').doc(normalizedFineId);
          const fSnap = await transaction.get(fRef);

          transaction.update(pRef, {
            status: 'failed',
            gatewayStatus: 'creation_failed',
            reconciliationRequired: false,
            updatedAt: fieldValue.serverTimestamp(),
          });

          if (fSnap.exists && (fSnap.data() || {}).activePaymentId === paymentId) {
            transaction.update(fRef, {
              activePaymentId: null,
              updatedAt: fieldValue.serverTimestamp(),
            });
          }
        });
      }

      logger.error('[Payments] Pembuatan transaksi Snap gagal', {
        paymentId,
        fineId: normalizedFineId,
        orderId: payment.orderId,
        isTimeout,
        code: (error && error.code) || 'GATEWAY_ERROR',
      });

      throw new PaymentHttpError(
        error instanceof GatewayError ? error.httpStatus : 502,
        (error && error.code) || 'GATEWAY_ERROR',
        isTimeout
          ? 'Koneksi ke Midtrans Sandbox mengalami timeout. Silakan tekan ulang untuk memeriksa status transaksi yang sama.'
          : error instanceof GatewayError && error.message
            ? error.message
            : 'Gagal membuat sesi pembayaran di Midtrans Sandbox. Silakan coba lagi.',
      );
    }
  }

  throw new PaymentHttpError(
    503,
    'GATEWAY_ERROR',
    'Tidak dapat membuka transaksi pembayaran saat ini. Silakan coba lagi.',
  );
}

/**
 * `POST /payments/webhook` (`S4-F03`)
 * Menerima callback Midtrans Sandbox, memverifikasi `signature_key` + cek server-to-server `/v2/{orderId}/status`,
 * lalu memperbarui `payments` & `fines` secara idempotent.
 */
async function handleMidtransWebhook(payload, deps) {
  const { db, logger = console } = deps;
  const gateway = resolveGateway(deps);

  if (!payload || typeof payload !== 'object') {
    throw new PaymentHttpError(400, 'INVALID_INPUT', 'Payload webhook tidak valid.');
  }

  const orderId = normalizeText(payload.order_id);
  if (!orderId) {
    throw new PaymentHttpError(400, 'INVALID_INPUT', 'order_id pada webhook kosong.');
  }

  const signatureValid = gateway.verifyWebhookSignature(payload);
  if (!signatureValid) {
    logger.error('[Webhook] Signature Midtrans ditolak', { orderId });
    throw new PaymentHttpError(401, 'INVALID_SIGNATURE', 'Signature webhook tidak sah.');
  }

  // Izinkan test ping resmi dari tombol "Test notification URL" Midtrans Dashboard (wajib lolos signature!)
  if (orderId.startsWith('payment_notif_test_')) {
    logger.info('[Webhook] Test notification ping diterima dengan signature valid', { orderId });
    return {
      acknowledged: true,
      testPing: true,
      orderId,
    };
  }

  // Cari payment attempt berdasarkan `orderId`
  const paymentQuerySnap = await db
    .collection('payments')
    .where('orderId', '==', orderId)
    .get();

  if (!paymentQuerySnap || paymentQuerySnap.docs.length === 0) {
    logger.error('[Webhook] Order ID tidak terdaftar', { orderId });
    throw new PaymentHttpError(404, 'PAYMENT_NOT_FOUND', 'Order ID tidak terdaftar.');
  }

  const paymentDoc = paymentQuerySnap.docs[0];
  const paymentId = paymentDoc.id;

  // Verifikasi server-to-server ke Midtrans Core API (tidak hanya mempercayai body callback)
  const verifiedTx = await gateway.fetchTransactionStatus(orderId);
  if (!verifiedTx.found) {
    throw new PaymentHttpError(
      404,
      'PAYMENT_NOT_FOUND',
      'Transaksi tidak ditemukan pada server Midtrans Sandbox.',
    );
  }

  const rawEventId = [
    orderId,
    normalizeText(verifiedTx.transactionId || payload.transaction_id),
    normalizeText(verifiedTx.transactionStatus),
    normalizeText(verifiedTx.fraudStatus),
    normalizeText(verifiedTx.statusCode),
  ].join(':');

  const outcome = await applyVerifiedGatewayStatus(
    {
      paymentId,
      verifiedTx,
      source: 'webhook',
      rawEventId,
    },
    deps,
  );

  logger.info('[Webhook] Callback Midtrans selesai diproses', {
    paymentId,
    orderId,
    status: outcome && outcome.payment ? outcome.payment.status : 'unknown',
    duplicate: Boolean(outcome && outcome.duplicate),
    ignoredOutOfOrder: Boolean(outcome && outcome.ignoredOutOfOrder),
  });

  return {
    acknowledged: true,
    orderId,
    paymentId,
    status: outcome && outcome.payment ? outcome.payment.status : 'pending',
    duplicate: Boolean(outcome && outcome.duplicate),
    ignoredOutOfOrder: Boolean(outcome && outcome.ignoredOutOfOrder),
  };
}

/**
 * `GET /payments/:paymentId` (`S4-F03`)
 * Mengambil status pembayaran hanya untuk pemilik (`studentId === uid`) atau `aslab` pada `courseId` terkait.
 * Jika status masih `pending`, menyegarkan status secara server-to-server dari Midtrans Sandbox.
 */
async function getPaymentStatus({ uid, role, courseIds = [], paymentId, refresh = true }, deps) {
  const { db } = deps;
  const normalizedUid = normalizeText(uid);
  const normalizedPaymentId = normalizeText(paymentId);

  if (!normalizedUid) {
    throw new PaymentHttpError(401, 'UNAUTHENTICATED', 'Autentikasi diperlukan.');
  }
  if (!normalizedPaymentId || normalizedPaymentId.includes('/')) {
    throw new PaymentHttpError(400, 'INVALID_INPUT', 'paymentId tidak valid.');
  }

  const paymentSnap = await db.collection('payments').doc(normalizedPaymentId).get();
  if (!paymentSnap.exists) {
    throw new PaymentHttpError(404, 'PAYMENT_NOT_FOUND', 'Transaksi pembayaran tidak ditemukan.');
  }

  const paymentData = paymentSnap.data() || {};
  const isOwner = normalizeText(paymentData.studentId) === normalizedUid;
  const isScopedAslab =
    role === 'aslab' &&
    Boolean(normalizeText(paymentData.courseId)) &&
    Array.isArray(courseIds) &&
    courseIds.includes(normalizeText(paymentData.courseId));

  if (!isOwner && !isScopedAslab) {
    throw new PaymentHttpError(
      403,
      'FORBIDDEN',
      'Akses ditolak: Anda tidak berwenang membaca status pembayaran ini.',
    );
  }

  if (refresh && paymentData.status === 'pending' && paymentData.orderId) {
    const rec = await reconcilePendingAttempt(normalizedPaymentId, paymentData.orderId, deps);
    if (rec.found && rec.applied && rec.applied.payment) {
      return rec.applied.payment;
    }
  }

  const fineId = normalizeText(paymentData.fineId);
  const fineSnap = fineId ? await db.collection('fines').doc(fineId).get() : null;
  const fineStatus = fineSnap && fineSnap.exists ? (fineSnap.data() || {}).status : 'unpaid';

  return sanitizePaymentResponse(normalizedPaymentId, paymentData, fineStatus);
}

/**
 * `GET /payments/history` (`S4-Y04`)
 * Mengembalikan riwayat attempt pembayaran milik Praktikan yang terautentikasi.
 * Koleksi payments tetap tertutup dari client; endpoint ini hanya mengirim field aman.
 */
async function listStudentPaymentHistory({ uid }, deps) {
  const normalizedUid = normalizeText(uid);
  if (!normalizedUid) {
    throw new PaymentHttpError(401, 'UNAUTHENTICATED', 'Autentikasi diperlukan.');
  }

  const snapshot = await deps.db
    .collection('payments')
    .where('studentId', '==', normalizedUid)
    .limit(100)
    .get();

  const items = await Promise.all(snapshot.docs.map(async (paymentSnap) => {
    const paymentData = paymentSnap.data() || {};
    const fineId = normalizeText(paymentData.fineId);
    const fineSnap = fineId
      ? await deps.db.collection('fines').doc(fineId).get()
      : null;
    const fineData = fineSnap && fineSnap.exists ? (fineSnap.data() || {}) : {};
    const fineStatus = normalizeText(fineData.status) || 'unpaid';
    const safePayment = sanitizePaymentResponse(paymentSnap.id, paymentData, fineStatus);
    return {
      ...safePayment,
      courseName: normalizeText(paymentData.courseName || fineData.courseName),
      className: normalizeText(paymentData.className || fineData.className),
      laboratoryName: normalizeText(paymentData.laboratoryName || fineData.laboratoryName),
      sessionDate: normalizeText(paymentData.sessionDate || fineData.sessionDate),
      sessionTime: normalizeText(paymentData.sessionTime || fineData.sessionTime),
    };
  }));

  items.sort((a, b) => {
    const aTime = Date.parse(a.createdAt || '') || 0;
    const bTime = Date.parse(b.createdAt || '') || 0;
    return bTime - aTime;
  });

  return { payments: items };
}

/**
 * Helper agregasi keuangan terverifikasi untuk Dashboard Aslab milik Sela (`S4-S05` & `S4-F05`):
 * - Pemasukan (`paidTotal`) dihitung tepat SATU KALI per dokumen `fine` berstatus `'paid'` (`paidPaymentId != null`).
 * - Retry payment attempt tidak pernah dijumlahkan ganda.
 * - Tagihan `'waived'` tidak masuk ke `paidTotal` maupun `outstandingTotal`.
 */
function summarizeVerifiedCourseFinance(fines, options = {}) {
  const { courseId = '', startMs = null, endMs = null } = options;
  const seenFineIds = new Set();

  let totalBilledAmount = 0;
  let paidTotal = 0;
  let outstandingTotal = 0;
  let paidCount = 0;
  let unpaidCount = 0;
  let waivedCount = 0;

  const inWindow = (ms) => {
    if (startMs === null && endMs === null) return true;
    if (ms === null) return false;
    if (startMs !== null && ms < startMs) return false;
    if (endMs !== null && ms >= endMs) return false;
    return true;
  };

  for (const fine of Array.isArray(fines) ? fines : []) {
    if (!fine || typeof fine !== 'object') continue;
    const fineId = normalizeText(fine.id || fine.attendanceId);
    if (!fineId || seenFineIds.has(fineId)) continue;
    if (courseId && normalizeText(fine.courseId) !== normalizeText(courseId)) continue;

    seenFineIds.add(fineId);
    const amount = Number(fine.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0) continue;

    const createdMs = timestampToMillis(fine.createdAt);
    const paidMs = timestampToMillis(fine.paidAt);

    if (fine.status === 'waived') {
      waivedCount += 1;
      continue;
    }

    if (inWindow(createdMs)) {
      totalBilledAmount += amount;
    }

    if (fine.status === 'paid' && normalizeText(fine.paidPaymentId)) {
      if (inWindow(paidMs)) {
        paidTotal += amount;
        paidCount += 1;
      }
    } else if (fine.status === 'unpaid') {
      // Saldo outstanding saat ini pada cakupan lab/mata kuliah
      outstandingTotal += amount;
      unpaidCount += 1;
    }
  }

  return {
    courseId: normalizeText(courseId),
    totalBilledAmount,
    paidTotal,
    outstandingTotal,
    paidCount,
    unpaidCount,
    waivedCount,
  };
}

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body);
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      const raw = req.body.toString('utf8').trim();
      return Promise.resolve(raw ? JSON.parse(raw) : {});
    } catch {
      return Promise.reject(new PaymentHttpError(400, 'INVALID_INPUT', 'Format JSON tidak valid.'));
    }
  }
  if (typeof req.body === 'string') {
    try {
      return Promise.resolve(req.body.trim() ? JSON.parse(req.body) : {});
    } catch {
      return Promise.reject(new PaymentHttpError(400, 'INVALID_INPUT', 'Format JSON tidak valid.'));
    }
  }
  if (Buffer.isBuffer(req.rawBody)) {
    try {
      const raw = req.rawBody.toString('utf8').trim();
      return Promise.resolve(raw ? JSON.parse(raw) : {});
    } catch {
      return Promise.reject(new PaymentHttpError(400, 'INVALID_INPUT', 'Format JSON tidak valid.'));
    }
  }
  if (req.readableEnded || req.complete || typeof req.on !== 'function') {
    return Promise.resolve({});
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(arg);
    };
    const timer = setTimeout(() => {
      finish(
        reject,
        new PaymentHttpError(408, 'REQUEST_TIMEOUT', 'Waktu pembacaan body request habis.'),
      );
    }, REQUEST_BODY_READ_TIMEOUT_MS);

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        finish(reject, new PaymentHttpError(413, 'INVALID_INPUT', 'Ukuran payload melebihi batas.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        finish(resolve, {});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        finish(resolve, raw.trim() ? JSON.parse(raw) : {});
      } catch {
        finish(reject, new PaymentHttpError(400, 'INVALID_INPUT', 'Format JSON tidak valid.'));
      }
    });
    req.on('error', () => {
      finish(reject, new PaymentHttpError(400, 'INVALID_INPUT', 'Gagal membaca body request.'));
    });
  });
}

function sendJson(res, statusCode, data, corsOrigin = '*') {
  res.statusCode = statusCode;
  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  if (statusCode === 204) {
    res.end('');
    return;
  }
  const payload = JSON.stringify(data);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(payload);
}

/**
 * Router HTTP terpadu untuk Cloud Functions (`onRequest`) maupun standalone Node HTTP server (`worker.js`):
 * - `POST /payments/create`
 * - `POST /payments/webhook`
 * - `GET  /payments/:paymentId`
 * - `GET  /payments/history` (owner-only Praktikan)
 * - `GET  /payments/finance-summary?courseId=...` (scoped Aslab)
 */
async function handlePaymentHttpRequest(req, res, deps) {
  const corsOrigin = (deps.env && deps.env.CORS_ALLOWED_ORIGINS) || '*';

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {}, corsOrigin);
    return;
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

  try {
    if (req.method === 'POST' && pathname.endsWith('/payments/create')) {
      const caller = await verifyBearerRequest(req, deps);
      const body = await readJsonBody(req);
      const result = await createPaymentTransaction(
        {
          uid: caller.uid,
          callerName: caller.name,
          callerEmail: caller.email,
          fineId: body && body.fineId,
          idempotencyKey: body && body.idempotencyKey,
        },
        deps,
      );
      sendJson(res, result.reusedActiveAttempt ? 200 : 201, result, corsOrigin);
      return;
    }

    if (req.method === 'POST' && pathname.endsWith('/payments/webhook')) {
      const body = await readJsonBody(req);
      const result = await handleMidtransWebhook(body, deps);
      sendJson(res, 200, result, corsOrigin);
      return;
    }

    if (req.method === 'GET' && pathname.endsWith('/payments/history')) {
      const caller = await verifyBearerRequest(req, deps);
      if (caller.role !== 'student') {
        throw new PaymentHttpError(
          403,
          'FORBIDDEN',
          'Riwayat pembayaran pribadi hanya tersedia untuk akun Praktikan.',
        );
      }
      const result = await listStudentPaymentHistory({ uid: caller.uid }, deps);
      sendJson(res, 200, result, corsOrigin);
      return;
    }

    if (req.method === 'GET' && pathname.endsWith('/payments/finance-summary')) {
      const caller = await verifyBearerRequest(req, deps);
      const courseId = normalizeText(parsedUrl.searchParams.get('courseId'));
      if (!courseId) {
        throw new PaymentHttpError(400, 'INVALID_INPUT', 'Parameter courseId wajib diisi.');
      }
      if (caller.role !== 'aslab' || !caller.courseIds.includes(courseId)) {
        throw new PaymentHttpError(
          403,
          'FORBIDDEN',
          'Akses ditolak: Anda tidak mengelola mata kuliah tersebut.',
        );
      }

      const finesSnap = await deps.db
        .collection('fines')
        .where('courseId', '==', courseId)
        .get();
      const fines = finesSnap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      const startMs = parsedUrl.searchParams.get('startMs')
        ? Number(parsedUrl.searchParams.get('startMs'))
        : null;
      const endMs = parsedUrl.searchParams.get('endMs')
        ? Number(parsedUrl.searchParams.get('endMs'))
        : null;

      const summary = summarizeVerifiedCourseFinance(fines, {
        courseId,
        startMs: Number.isFinite(startMs) ? startMs : null,
        endMs: Number.isFinite(endMs) ? endMs : null,
      });
      sendJson(res, 200, summary, corsOrigin);
      return;
    }

    const paymentIdMatch = pathname.match(/\/payments\/([^/]+)$/);
    if (req.method === 'GET' && paymentIdMatch) {
      const rawId = decodeURIComponent(paymentIdMatch[1]);
      if (rawId !== 'create' && rawId !== 'webhook' && rawId !== 'finance-summary') {
        const caller = await verifyBearerRequest(req, deps);
        const refreshParam = parsedUrl.searchParams.get('refresh');
        const result = await getPaymentStatus(
          {
            uid: caller.uid,
            role: caller.role,
            courseIds: caller.courseIds,
            paymentId: rawId,
            refresh: refreshParam !== 'false',
          },
          deps,
        );
        sendJson(res, 200, result, corsOrigin);
        return;
      }
    }

    throw new PaymentHttpError(405, 'METHOD_NOT_ALLOWED', 'Endpoint atau metode HTTP tidak didukung.');
  } catch (error) {
    if (error instanceof PaymentHttpError) {
      sendJson(
        res,
        error.httpStatus,
        { error: { code: error.code, message: error.message } },
        corsOrigin,
      );
      return;
    }
    if (error instanceof GatewayError) {
      sendJson(
        res,
        error.httpStatus || 502,
        { error: { code: error.code || 'GATEWAY_ERROR', message: error.message } },
        corsOrigin,
      );
      return;
    }

    const logger = deps.logger || console;
    logger.error('[Payments HTTP] Unhandled error:', error && error.message ? error.message : error);
    sendJson(
      res,
      500,
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Terjadi kesalahan internal pada layanan pembayaran.',
        },
      },
      corsOrigin,
    );
  }
}

module.exports = {
  PaymentHttpError,
  generateMidtransOrderId,
  verifyBearerRequest,
  applyVerifiedGatewayStatus,
  reconcilePendingAttempt,
  createPaymentTransaction,
  handleMidtransWebhook,
  getPaymentStatus,
  listStudentPaymentHistory,
  summarizeVerifiedCourseFinance,
  handlePaymentHttpRequest,
};
