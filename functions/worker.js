/* global __dirname */
/**
 * Fritz — Trusted Backend Server & Real-Time Notification Worker (Sprint 3 & Sprint 4)
 *
 * Mendukung penuh proyek tanpa paket Blaze (mis. hosting Node.js di Render/Railway/Fly.io atau tunnel HTTPS):
 * 1. Memantau real-time `schedules`, `leave_requests`, `fines`, dan `payments` untuk mengirim FCM & riwayat `notifications`
 * 2. Menjalankan HTTP API Pembayaran Midtrans Sandbox (`/payments/create`, `/payments/webhook`, `/payments/:paymentId`)
 * 3. Kredensial server (`MIDTRANS_SERVER_KEY` & `serviceAccountKey.json`) HANYA dibaca di server, tidak pernah di-commit
 */

const { Buffer } = require('buffer');
const fs = require('fs');
const http = require('http');
const path = require('path');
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
const { submitAttendanceHandler } = require('./attendanceHandlers');


function loadDotEnvIfPresent(envFilePath) {
  if (!fs.existsSync(envFilePath)) return;
  const content = fs.readFileSync(envFilePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const rawVal = line.slice(eqIndex + 1).trim();
    const unquoted = rawVal.replace(/^['"]|['"]$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = unquoted;
    }
  }
}

function clonePlainObject(data) {
  if (!data || typeof data !== 'object') return null;
  return { ...data };
}

/**
 * Menjalankan listener Firestore real-time untuk `schedules`, `leave_requests`, `fines`, dan `payments`.
 */
function startNotificationWorker(deps) {
  const { db, messaging, fieldValue, logger = console } = deps;
  const schedulesCache = new Map();
  const leaveRequestsCache = new Map();
  const finesCache = new Map();
  const paymentsCache = new Map();

  let schedulesInitialized = false;
  let leavesInitialized = false;
  let finesInitialized = false;
  let paymentsInitialized = false;

  const deliveryDeps = { db, messaging, fieldValue, logger };
  const unsubscribers = [];

  unsubscribers.push(
    db.collection('schedules').onSnapshot(
      async (snapshot) => {
        if (!schedulesInitialized) {
          snapshot.docs.forEach((docSnap) => {
            schedulesCache.set(docSnap.id, clonePlainObject(docSnap.data()));
          });
          schedulesInitialized = true;
          logger.info(
            `[Worker] Snapshot awal schedules dimuat (${schedulesCache.size} jadwal). Memantau perubahan...`,
          );
          return;
        }

        for (const change of snapshot.docChanges()) {
          const docId = change.doc.id;
          const after = clonePlainObject(change.doc.data());

          if (change.type === 'added') {
            schedulesCache.set(docId, after);
            continue;
          }

          if (change.type === 'removed') {
            schedulesCache.delete(docId);
            continue;
          }

          if (change.type === 'modified') {
            const before = schedulesCache.get(docId) || null;
            schedulesCache.set(docId, after);

            const sessionOpened = evaluateSessionOpenedTrigger(before, after, docId);
            if (sessionOpened) {
              const summary = await dispatchNotificationsToRecipients(
                sessionOpened,
                deliveryDeps,
              );
              logger.info(`[Worker] SESSION_OPENED (${docId}):`, summary);
            }

            const scheduleUpdated = evaluateScheduleUpdatedTrigger(
              before,
              after,
              docId,
            );
            if (scheduleUpdated) {
              const summary = await dispatchNotificationsToRecipients(
                scheduleUpdated,
                deliveryDeps,
              );
              logger.info(`[Worker] SCHEDULE_UPDATED (${docId}):`, summary);
            }
          }
        }
      },
      (error) => {
        logger.error('[Worker] Listener schedules mengalami error:', error);
      },
    ),
  );

  unsubscribers.push(
    db.collection('leave_requests').onSnapshot(
      async (snapshot) => {
        if (!leavesInitialized) {
          snapshot.docs.forEach((docSnap) => {
            leaveRequestsCache.set(docSnap.id, clonePlainObject(docSnap.data()));
          });
          leavesInitialized = true;
          logger.info(
            `[Worker] Snapshot awal leave_requests dimuat (${leaveRequestsCache.size} pengajuan). Memantau perubahan...`,
          );
          return;
        }

        for (const change of snapshot.docChanges()) {
          const docId = change.doc.id;
          const after = clonePlainObject(change.doc.data());

          if (change.type === 'added') {
            leaveRequestsCache.set(docId, after);
            continue;
          }

          if (change.type === 'removed') {
            leaveRequestsCache.delete(docId);
            continue;
          }

          if (change.type === 'modified') {
            const before = leaveRequestsCache.get(docId) || null;
            leaveRequestsCache.set(docId, after);

            const leaveDecision = evaluateLeaveDecisionTrigger(before, after, docId);
            if (leaveDecision) {
              const summary = await dispatchNotificationsToRecipients(
                leaveDecision,
                deliveryDeps,
              );
              logger.info(`[Worker] ${leaveDecision.type} (${docId}):`, summary);
            }
          }
        }
      },
      (error) => {
        logger.error('[Worker] Listener leave_requests mengalami error:', error);
      },
    ),
  );

  // Listener opsional koleksi Sprint 4 (`fines` & `payments`) — tetap kompatibel dengan mock minimal Sprint 3
  try {
    const finesCol = db.collection('fines');
    if (finesCol && typeof finesCol.onSnapshot === 'function') {
      unsubscribers.push(
        finesCol.onSnapshot(
          async (snapshot) => {
            if (!finesInitialized) {
              snapshot.docs.forEach((docSnap) => {
                finesCache.set(docSnap.id, clonePlainObject(docSnap.data()));
              });
              finesInitialized = true;
              logger.info(
                `[Worker] Snapshot awal fines dimuat (${finesCache.size} tagihan). Memantau tagihan baru...`,
              );
              return;
            }

            for (const change of snapshot.docChanges()) {
              const docId = change.doc.id;
              const after = clonePlainObject(change.doc.data());

              if (change.type === 'removed') {
                finesCache.delete(docId);
                continue;
              }

              if (change.type === 'added' && !finesCache.has(docId)) {
                finesCache.set(docId, after);
                const fineCreated = evaluateFineCreatedTrigger(after, docId);
                if (fineCreated) {
                  const summary = await dispatchNotificationsToRecipients(
                    fineCreated,
                    deliveryDeps,
                  );
                  logger.info(`[Worker] FINE_CREATED (${docId}):`, summary);
                }
                continue;
              }

              finesCache.set(docId, after);
            }
          },
          (error) => {
            logger.error('[Worker] Listener fines mengalami error:', error);
          },
        ),
      );
    }
  } catch {
    // Abaikan bila lingkungan uji tidak menyertakan koleksi `fines`.
  }

  try {
    const paymentsCol = db.collection('payments');
    if (paymentsCol && typeof paymentsCol.onSnapshot === 'function') {
      unsubscribers.push(
        paymentsCol.onSnapshot(
          async (snapshot) => {
            if (!paymentsInitialized) {
              snapshot.docs.forEach((docSnap) => {
                paymentsCache.set(docSnap.id, clonePlainObject(docSnap.data()));
              });
              paymentsInitialized = true;
              logger.info(
                `[Worker] Snapshot awal payments dimuat (${paymentsCache.size} transaksi). Memantau status pembayaran...`,
              );
              return;
            }

            for (const change of snapshot.docChanges()) {
              const docId = change.doc.id;
              const after = clonePlainObject(change.doc.data());

              if (change.type === 'removed') {
                paymentsCache.delete(docId);
                continue;
              }

              const before = paymentsCache.get(docId) || null;
              paymentsCache.set(docId, after);

              if (change.type === 'modified' || change.type === 'added') {
                const paymentDispatch = evaluatePaymentStatusTrigger(
                  before,
                  after,
                  docId,
                );
                if (paymentDispatch) {
                  const summary = await dispatchNotificationsToRecipients(
                    paymentDispatch,
                    deliveryDeps,
                  );
                  logger.info(
                    `[Worker] ${paymentDispatch.type} (${docId}):`,
                    summary,
                  );
                }
              }
            }
          },
          (error) => {
            logger.error('[Worker] Listener payments mengalami error:', error);
          },
        ),
      );
    }
  } catch {
    // Abaikan bila lingkungan uji tidak menyertakan koleksi `payments`.
  }

  return {
    stop: () => {
      unsubscribers.forEach((unsub) => {
        try {
          unsub();
        } catch {
          // Abaikan error saat menghentikan listener.
        }
      });
    },
  };
}

function loadServiceAccountCredential(admin) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const parsed = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    return admin.credential.cert(parsed);
  }

  const candidatePath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(__dirname, 'serviceAccountKey.json');

  if (fs.existsSync(candidatePath)) {
    const raw = fs.readFileSync(candidatePath, 'utf8');
    return admin.credential.cert(JSON.parse(raw));
  }

  throw new Error(
    'Kredensial Firebase Service Account belum ditemukan.\n' +
      'Unduh private key dari Firebase Console -> Project Settings -> Service accounts,\n' +
      'lalu simpan sebagai `functions/serviceAccountKey.json` atau set env GOOGLE_APPLICATION_CREDENTIALS.',
  );
}

function runStandaloneWorker() {
  loadDotEnvIfPresent(path.join(__dirname, '.env'));

  const admin = require('firebase-admin');
  const { FieldValue } = require('firebase-admin/firestore');
  if (!admin.apps.length) {
    const credential = loadServiceAccountCredential(admin);
    admin.initializeApp({ credential });
  }

  const deliveryDeps = {
    db: admin.firestore(),
    messaging: admin.messaging(),
    fieldValue: FieldValue,
    logger: console,
  };

  console.log(
    '[Backend] Memulai Push Notification Worker & Midtrans Sandbox Server...',
  );

  const worker = startNotificationWorker(deliveryDeps);

  const port = Number.parseInt(
    String(process.env.PORT || process.env.PAYMENT_SERVER_PORT || '8080'),
    10,
  );
  const paymentDeps = {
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

  const startedAtMs = Date.now();
  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(
      req.url || '/',
      'http://localhost',
    );

    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      const body = JSON.stringify({
        ok: true,
        service: 'ppk-push-and-payment-worker',
        workerActive: true,
        uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
        timestamp: new Date().toISOString(),
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(body);
      return;
    }

    // Routing Membership & Aslab Dashboard API
    if (
      pathname.includes('/memberships') ||
      pathname.endsWith('/attendanceApi') ||
      pathname.endsWith('/aslab/dashboard') ||
      pathname.endsWith('/aslab/laboratories') ||
      pathname.endsWith('/aslab/fine-policy') || pathname.endsWith('/aslab/attendance-policy') ||
      pathname.endsWith('/courses') ||
      /\/courses\/[^/]+$/.test(pathname)
    ) {
    const corsOrigin = process.env.CORS_ALLOWED_ORIGINS || '*';
    const corsHeaders = {
      'Access-Control-Allow-Origin': corsOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    };

    const membershipResponse = {
      statusCode: 200,

      status(code) {
        this.statusCode = code;
        return this;
      },

      json(data) {
        if (res.writableEnded) return;

        res.writeHead(this.statusCode, {
          ...corsHeaders,
          'Content-Type': 'application/json; charset=utf-8',
        });

        res.end(JSON.stringify(data));
      },

      send(data) {
        if (res.writableEnded) return;

        res.writeHead(this.statusCode, corsHeaders);
        res.end(data);
      },
    };

    try {
      // Parse JSON hanya untuk Membership API.
      if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
        const chunks = [];
        let totalSize = 0;

        for await (const chunk of req) {
          totalSize += chunk.length;

          if (totalSize > 1024 * 1024) {
            membershipResponse.status(413).json({
              success: false,
              code: 'PAYLOAD_TOO_LARGE',
              message: 'Ukuran request maksimal 1 MB.',
            });
            return;
          }

          chunks.push(chunk);
        }

        const rawBody = Buffer.concat(chunks).toString('utf8');

        try {
          req.body = rawBody ? JSON.parse(rawBody) : {};
        } catch {
          membershipResponse.status(400).json({
            success: false,
            code: 'INVALID_JSON',
            message: 'Format JSON tidak valid.',
          });
          return;
        }
      } else {
        req.body = {};
      }

      const sharedDeps = {
        db: admin.firestore(),
        auth: admin.auth(),
        logger: console,
      };

      if (req.method === 'OPTIONS') {
        membershipResponse.status(204).send('');
      } else if (pathname.endsWith('/attendanceApi')) {
        await submitAttendanceHandler(req, membershipResponse);
      } else if (
        pathname.endsWith('/aslab/dashboard') ||
        pathname.endsWith('/aslab/laboratories')
      ) {
        await handleAslabDashboardHttpRequest(
          req,
          membershipResponse,
          sharedDeps,
        );
      } else if (
        pathname.endsWith('/aslab/fine-policy') || pathname.endsWith('/aslab/attendance-policy') ||
        pathname.endsWith('/courses') ||
        /\/courses\/[^/]+$/.test(pathname)
      ) {
        await handleAslabAdminHttpRequest(
          req,
          membershipResponse,
          sharedDeps,
        );
      } else {
        await handleMembershipHttpRequest(
          req,
          membershipResponse,
          sharedDeps,
        );
      }
    } catch (error) {
      console.error('[Membership/Aslab] HTTP Error:', error);

      if (!res.writableEnded) {
        membershipResponse.status(500).json({
          success: false,
          code: 'INTERNAL_ERROR',
          message: 'Terjadi kesalahan pada server.',
        });
      }
    }

    return;
  }

  // Payment API tetap menggunakan response HTTP asli.
  await handlePaymentHttpRequest(req, res, paymentDeps);
});

  const host = process.env.HOST || '0.0.0.0';
  server.listen(port, host, () => {
    console.log(
      `[Backend] Server aktif di http://${host}:${port} (/health, /attendanceApi, /memberships/*, /aslab/*, /payments/*)`,
    );
  });

  const shutdown = () => {
    console.log('\n[Backend] Menghentikan server dan listener Firestore...');
    worker.stop();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  try {
    runStandaloneWorker();
  } catch (error) {
    console.error('[Backend] Gagal memulai:', error.message || error);
    process.exit(1);
  }
}

module.exports = {
  startNotificationWorker,
  loadDotEnvIfPresent,
};
