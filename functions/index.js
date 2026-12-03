/**
 * Fritz — Firebase Cloud Functions v2 untuk Payment Gateway Midtrans Sandbox & Push Notification (Sprint 3 & 4)
 *
 * Ekspor fungsi server-side tepercaya (tanpa menyimpan kredensial server di aplikasi client):
 * - Sprint 3: `onScheduleUpdated`, `onLeaveRequestUpdated`
 * - Sprint 4: `paymentsApi` (`/payments/create`, `/payments/:paymentId`, `/payments/history`, `/payments/webhook`, `/payments/finance-summary`),
 *             `onFineCreated`, `onPaymentUpdated`
 */

const { submitAttendanceHandler } = require('./attendanceHandlers');

const {
  onDocumentCreated,
  onDocumentUpdated,
} = require('firebase-functions/v2/firestore');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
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
const {
  handleMembershipHttpRequest,
} = require('./membershipHandlers');
const {
  handleAslabDashboardHttpRequest,
} = require('./aslabDashboardHandlers');
const { handleAslabAdminHttpRequest } = require('./aslabAdminHandlers');

if (!admin.apps.length) {
  admin.initializeApp();
}

const REGION = 'asia-southeast2';
const MIDTRANS_SERVER_KEY = defineSecret('MIDTRANS_SERVER_KEY');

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
  const paymentEnv = {
    ...process.env,
    MIDTRANS_SERVER_KEY: MIDTRANS_SERVER_KEY.value(),
  };
  return {
    ...deliveryDeps,
    auth: admin.auth(),
    gateway: createMidtransGatewayClient({ env: paymentEnv }),
    env: paymentEnv,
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
 * - `GET  /payments/history` (owner-only Praktikan)
 * - `GET  /payments/finance-summary?courseId=...`
 */
exports.paymentsApi = onRequest(
  {
    region: REGION,
    secrets: [MIDTRANS_SERVER_KEY],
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

exports.attendanceApi = onRequest(
  {
    region: REGION,
    cors: true,
  },
  async (req, res) => {
    await submitAttendanceHandler(req, res);
  },
);

/*
 * Laboratory Membership & Aslab Dashboard API.
 *
 * Membership:
 * - GET  /memberships/candidates
 * - GET  /memberships
 * - POST /memberships/assign
 * - POST /memberships/import
 * - POST /memberships/transfer
 *
 * Dashboard:
 * - GET /aslab/dashboard
 * - GET /aslab/laboratories
 */
exports.membershipsApi = onRequest(
  {
    region: REGION,
    cors: true,
  },
  async (req, res) => {
    const deps = {
      db: admin.firestore(),
      auth: admin.auth(),
      logger,
    };

    const pathname = new URL(
      req.url || '/',
      'http://localhost',
    ).pathname.replace(/\/+$/, '');

    if (
      pathname.endsWith('/aslab/dashboard') ||
      pathname.endsWith('/aslab/laboratories')
    ) {
      return handleAslabDashboardHttpRequest(
        req,
        res,
        deps,
      );
    }

    if (pathname.endsWith('/courses') || /\/courses\/[^/]+$/.test(pathname) || pathname.endsWith('/aslab/fine-policy') || pathname.endsWith('/aslab/attendance-policy')) {
      return handleAslabAdminHttpRequest(req, res, deps);
    }

    return handleMembershipHttpRequest(
      req,
      res,
      deps,
    );
  },
);