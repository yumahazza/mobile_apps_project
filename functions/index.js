/**
 * ============================================================================
 * [ALUR NOTIFIKASI 5A/6 — Cloud Functions v2 Security Boundary (Server)]
 * ============================================================================
 * Mengapa pengiriman FCM dilakukan di Cloud Functions (bukan langsung dari aplikasi HP React Native)?
 * -> Agar kredensial rahasia Firebase Admin SDK (`Service Account`) aman di server dan tidak pernah
 *    masuk ke bundle APK/IPA yang dapat didekompilasi pihak luar.
 * -> Catatan Demo Paket Spark (Non-Blaze): Logika trigger yang persis sama juga dijalankan secara
 *    real-time oleh `functions/worker.js` (`node functions/worker.js`).
 * -> Detail pengiriman database + multicast FCM ada di: `functions/notificationTriggers.js` (baris ~359).
 */

const {
  onDocumentCreated,
  onDocumentUpdated,
} = require('firebase-functions/v2/firestore');
const { onRequest } = require('firebase-functions/v2/https');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');
const {
  evaluateSessionOpenedTrigger,
  evaluateScheduleUpdatedTrigger,
  evaluateLeaveDecisionTrigger,
  evaluateFineCreatedTrigger,
  evaluatePaymentStatusTrigger,
  dispatchNotificationsToRecipients,
} = require('./notificationTriggers');
const { createMidtransGatewayClient } = require('./paymentGateway');
const { handlePaymentHttpRequest } = require('./paymentHandlers');

if (!admin.apps.length) {
  admin.initializeApp();
}

const REGION = 'asia-southeast2';

function getDeliveryDeps() {
  return {
    db: admin.firestore(),
    messaging: admin.messaging(),
    fieldValue: admin.firestore.FieldValue,
    logger,
  };
}

function getPaymentDeps() {
  const deliveryDeps = getDeliveryDeps();
  return {
    ...deliveryDeps,
    auth: admin.auth(),
    gateway: createMidtransGatewayClient({ env: process.env }),
    env: process.env,
    onPaymentTransition: async ({ before, after, paymentId }) => {
      const dispatch = evaluatePaymentStatusTrigger(before, after, paymentId);
      if (dispatch) {
        await dispatchNotificationsToRecipients(dispatch, deliveryDeps);
      }
    },
  };
}

/**
 * Endpoint HTTPS Pembayaran Midtrans Sandbox (`S4-F01`–`S4-F03`):
 * - `POST /payments/create`
 * - `POST /payments/webhook`
 * - `GET  /payments/:paymentId`
 * - `GET  /payments/finance-summary?courseId=...`
 */
exports.paymentsApi = onRequest(
  {
    region: REGION,
  },
  async (req, res) => {
    await handlePaymentHttpRequest(req, res, getPaymentDeps());
  },
);

/**
 * Trigger Firestore pada koleksi `schedules/{scheduleId}` (Sprint 3):
 * - Mengirim notifikasi pembukaan sesi ketika status berubah menjadi `DIBUKA`.
 * - Mengirim notifikasi perubahan jadwal ketika detail jadwal/peserta berubah.
 */
exports.onScheduleUpdated = onDocumentUpdated(
  {
    document: 'schedules/{scheduleId}',
    region: REGION,
  },
  async (event) => {
    const before = event.data && event.data.before ? event.data.before.data() : null;
    const after = event.data && event.data.after ? event.data.after.data() : null;
    const scheduleId = event.params.scheduleId;

    if (!before || !after) {
      return;
    }

    const deps = getDeliveryDeps();

    const sessionOpened = evaluateSessionOpenedTrigger(before, after, scheduleId);
    if (sessionOpened) {
      const result = await dispatchNotificationsToRecipients(sessionOpened, deps);
      logger.info('Notifikasi pembukaan sesi diproses', { scheduleId, ...result });
    }

    const scheduleUpdated = evaluateScheduleUpdatedTrigger(before, after, scheduleId);
    if (scheduleUpdated) {
      const result = await dispatchNotificationsToRecipients(scheduleUpdated, deps);
      logger.info('Notifikasi perubahan jadwal diproses', {
        scheduleId,
        changedFields: scheduleUpdated.changedFields,
        ...result,
      });
    }
  },
);

/**
 * Trigger Firestore pada koleksi `leave_requests/{leaveId}` (Sprint 3):
 * - Mengirim notifikasi keputusan izin (`DITERIMA` / `DITOLAK`) hanya ke Praktikan pengaju.
 */
exports.onLeaveRequestUpdated = onDocumentUpdated(
  {
    document: 'leave_requests/{leaveId}',
    region: REGION,
  },
  async (event) => {
    const before = event.data && event.data.before ? event.data.before.data() : null;
    const after = event.data && event.data.after ? event.data.after.data() : null;
    const leaveId = event.params.leaveId;

    if (!before || !after) {
      return;
    }

    const leaveDecision = evaluateLeaveDecisionTrigger(before, after, leaveId);
    if (!leaveDecision) {
      return;
    }

    const result = await dispatchNotificationsToRecipients(leaveDecision, getDeliveryDeps());
    logger.info('Notifikasi keputusan izin diproses', {
      leaveId,
      type: leaveDecision.type,
      ...result,
    });
  },
);

/**
 * Trigger Firestore pada pembuatan dokumen tagihan baru `fines/{fineId}` (`S4-F04`):
 * - Mengirim `FINE_CREATED` secara idempotent hanya kepada `studentId` pemilik tagihan.
 */
exports.onFineCreated = onDocumentCreated(
  {
    document: 'fines/{fineId}',
    region: REGION,
  },
  async (event) => {
    const fineData = event.data ? event.data.data() : null;
    const fineId = event.params.fineId;
    if (!fineData) return;

    const dispatch = evaluateFineCreatedTrigger(fineData, fineId);
    if (!dispatch) return;

    const result = await dispatchNotificationsToRecipients(dispatch, getDeliveryDeps());
    logger.info('Notifikasi tagihan denda baru diproses', { fineId, ...result });
  },
);

/**
 * Trigger Firestore pada pembaruan dokumen `payments/{paymentId}` (`S4-F04`):
 * - Mengirim `PAYMENT_SUCCESS`, `PAYMENT_FAILED`, atau `PAYMENT_ACTION_REQUIRED` secara idempotent
 *   (aman terhadap pemanggilan ganda berkat ledger ID deterministik).
 */
exports.onPaymentUpdated = onDocumentUpdated(
  {
    document: 'payments/{paymentId}',
    region: REGION,
  },
  async (event) => {
    const before = event.data && event.data.before ? event.data.before.data() : null;
    const after = event.data && event.data.after ? event.data.after.data() : null;
    const paymentId = event.params.paymentId;

    if (!after) return;

    const dispatch = evaluatePaymentStatusTrigger(before, after, paymentId);
    if (!dispatch) return;

    const result = await dispatchNotificationsToRecipients(dispatch, getDeliveryDeps());
    logger.info('Notifikasi status pembayaran diproses', {
      paymentId,
      type: dispatch.type,
      ...result,
    });
  },
);
