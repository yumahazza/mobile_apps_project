/**
 * Fritz — Server-Side Notification Trigger & Delivery Logic (Sprint 3 & Sprint 4)
 *
 * Modul murni + orkestrator pengiriman FCM yang dipakai oleh Firebase Cloud Functions (`functions/index.js`)
 * maupun standalone worker (`functions/worker.js`), serta dapat diuji langsung secara terisolasi
 * tanpa kredensial server di aplikasi React Native.
 */

const crypto = require('crypto');

const PRACTICUM_NOTIFICATION_CHANNEL_ID = 'practicum_updates';
const MAX_MULTICAST_BATCH_SIZE = 500;
const INVALID_TOKEN_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

const SCHEDULE_DETAIL_FIELDS = [
  { key: 'courseName', label: 'mata praktikum' },
  { key: 'className', label: 'kelas' },
  { key: 'room', label: 'ruangan' },
  { key: 'laboratoryId', label: 'laboratorium' },
  { key: 'date', label: 'tanggal' },
  { key: 'time', label: 'waktu' },
];

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function formatRupiah(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 'Rp0';
  const rounded = Math.round(num);
  const formatted = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp${formatted}`;
}

function buildDeterministicNotificationId(eventKey, recipientUid) {
  const digest = crypto
    .createHash('sha256')
    .update(`${normalizeText(eventKey)}:${normalizeText(recipientUid)}`, 'utf8')
    .digest('hex')
    .slice(0, 28);
  return `notif_${digest}`;
}

function dedupeRecipientUids(rawUids, excludeUid) {
  if (!Array.isArray(rawUids)) return [];
  const excluded = normalizeText(excludeUid);
  const seen = new Set();

  for (const item of rawUids) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (excluded && trimmed === excluded) continue;
    seen.add(trimmed);
  }

  return Array.from(seen);
}

function areStringArraysEqual(a, b) {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, idx) => value === sortedB[idx]);
}

function evaluateSessionOpenedTrigger(before, after, scheduleId) {
  if (!after || !normalizeText(scheduleId)) return null;

  const prevStatus = normalizeText(before && before.status);
  const nextStatus = normalizeText(after.status);

  if (nextStatus !== 'DIBUKA' || prevStatus === 'DIBUKA') {
    return null;
  }

  const recipients = dedupeRecipientUids(after.enrolledStudents, after.assistantId);
  if (recipients.length === 0) {
    return null;
  }

  const courseName = normalizeText(after.courseName) || 'Praktikum';
  const className = normalizeText(after.className);
  const room = normalizeText(after.room);
  const classSuffix = className ? ` (${className})` : '';
  const roomSuffix = room ? ` di ${room}` : '';

  return {
    type: 'SESSION_OPENED',
    title: `Sesi Presensi Dibuka: ${courseName}`,
    body: `Sesi ${courseName}${classSuffix}${roomSuffix} telah dibuka. Segera lakukan presensi.`,
    relatedId: scheduleId,
    scheduleId,
    recipients,
  };
}

function evaluateScheduleUpdatedTrigger(before, after, scheduleId) {
  if (!before || !after || !normalizeText(scheduleId)) return null;

  const changedFields = [];
  const changedLabels = [];

  for (const field of SCHEDULE_DETAIL_FIELDS) {
    const prevVal = normalizeText(before[field.key]);
    const nextVal = normalizeText(after[field.key]);
    if (prevVal !== nextVal) {
      changedFields.push(field.key);
      changedLabels.push(field.label);
    }
  }

  const prevEnrolled = dedupeRecipientUids(before.enrolledStudents, before.assistantId);
  const nextEnrolled = dedupeRecipientUids(after.enrolledStudents, after.assistantId);
  const enrolledChanged = !areStringArraysEqual(prevEnrolled, nextEnrolled);

  if (enrolledChanged) {
    changedFields.push('enrolledStudents');
  }

  if (changedFields.length === 0) {
    return null;
  }

  const onlyEnrolledChanged = enrolledChanged && changedFields.length === 1;
  const recipients = onlyEnrolledChanged
    ? nextEnrolled.filter((uid) => !prevEnrolled.includes(uid))
    : nextEnrolled;

  if (recipients.length === 0) {
    return null;
  }

  const courseName = normalizeText(after.courseName) || 'Praktikum';
  const className = normalizeText(after.className);
  const date = normalizeText(after.date);
  const time = normalizeText(after.time);
  const room = normalizeText(after.room);
  const classSuffix = className ? ` (${className})` : '';
  const summaryParts = [date, time, room].filter(Boolean);
  const scheduleSummary =
    summaryParts.length > 0 ? ` (${summaryParts.join(' · ')})` : '';

  const body = onlyEnrolledChanged
    ? `Anda terdaftar pada jadwal ${courseName}${classSuffix}${scheduleSummary}.`
    : `Perubahan ${changedLabels.join(', ')} pada ${courseName}${classSuffix}${scheduleSummary}.`;

  return {
    type: 'SCHEDULE_UPDATED',
    title: `Perubahan Jadwal: ${courseName}`,
    body,
    relatedId: scheduleId,
    scheduleId,
    recipients,
    changedFields,
  };
}

function evaluateLeaveDecisionTrigger(before, after, leaveId) {
  if (!before || !after || !normalizeText(leaveId)) return null;

  const prevStatus = normalizeText(before.status);
  const nextStatus = normalizeText(after.status);

  if (prevStatus !== 'MENUNGGU') {
    return null;
  }

  if (nextStatus !== 'DITERIMA' && nextStatus !== 'DITOLAK') {
    return null;
  }

  const studentId = normalizeText(after.studentId);
  if (!studentId) {
    return null;
  }

  const scheduleId = normalizeText(after.scheduleId) || leaveId;
  const courseName = normalizeText(after.courseName) || 'Praktikum';
  const className = normalizeText(after.className);
  const classSuffix = className ? ` (${className})` : '';
  const isApproved = nextStatus === 'DITERIMA';

  return {
    type: isApproved ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
    title: isApproved ? 'Pengajuan Izin Diterima' : 'Pengajuan Izin Ditolak',
    body: isApproved
      ? `Pengajuan izin Anda untuk ${courseName}${classSuffix} telah DITERIMA oleh asisten.`
      : `Pengajuan izin Anda untuk ${courseName}${classSuffix} DITOLAK oleh asisten.`,
    relatedId: scheduleId,
    scheduleId,
    recipients: [studentId],
  };
}

/**
 * Sprint 4 (`S4-F04`) — Pemicu 4: Tagihan Denda Baru (`FINE_CREATED`)
 * Terpicu saat dokumen `fines/{fineId}` baru berstatus `unpaid` dibuat.
 * Penerima: HANYA `studentId` pemilik tagihan.
 */
function evaluateFineCreatedTrigger(fineData, fineId) {
  const cleanFineId = normalizeText(fineId);
  if (!fineData || !cleanFineId) return null;

  if (normalizeText(fineData.status) !== 'unpaid') {
    return null;
  }

  const studentId = normalizeText(fineData.studentId);
  const amount = Number(fineData.amount);
  if (!studentId || !Number.isInteger(amount) || amount <= 0) {
    return null;
  }

  const courseName = normalizeText(fineData.courseName) || 'Praktikum';
  const className = normalizeText(fineData.className);
  const scheduleId = normalizeText(fineData.scheduleId);
  const classSuffix = className ? ` (${className})` : '';

  return {
    type: 'FINE_CREATED',
    title: `Tagihan Denda: ${courseName}`,
    body: `Terdapat tagihan denda keterlambatan sebesar ${formatRupiah(
      amount,
    )} pada sesi ${courseName}${classSuffix}. Silakan periksa detail tagihan.`,
    relatedId: cleanFineId,
    scheduleId: scheduleId || cleanFineId,
    fineId: cleanFineId,
    eventKey: `FINE_CREATED:${cleanFineId}`,
    recipients: [studentId],
  };
}

/**
 * Sprint 4 (`S4-F04`) — Pemicu 5: Perubahan Status Pembayaran Terverifikasi
 * (`PAYMENT_SUCCESS`, `PAYMENT_FAILED`, atau `PAYMENT_ACTION_REQUIRED`).
 * Tidak terpicu saat klik tombol Bayar (status awal `pending`), dan mengabaikan kegagalan internal
 * pra-Snap (`creation_failed`, `not_found_expired`).
 */
function evaluatePaymentStatusTrigger(before, after, paymentId) {
  const cleanPaymentId = normalizeText(paymentId);
  if (!after || !cleanPaymentId) return null;

  const studentId = normalizeText(after.studentId);
  const fineId = normalizeText(after.fineId);
  const scheduleId = normalizeText(after.scheduleId) || fineId;
  const amount = Number(after.amount);

  if (!studentId || !fineId || !Number.isInteger(amount) || amount <= 0) {
    return null;
  }

  // Jangan kirim notifikasi sukses ganda bila ditandai sebagai anomali attempt duplikat
  if (after.anomalyDuplicatePaidAttempt) {
    return null;
  }

  const prevStatus = normalizeText(before && before.status);
  const nextStatus = normalizeText(after.status);
  const gatewayStatus = normalizeText(after.gatewayStatus);
  const courseName = normalizeText(after.courseName) || 'Praktikum';
  const className = normalizeText(after.className);
  const classSuffix = className ? ` (${className})` : '';

  if (nextStatus === 'success' && prevStatus !== 'success') {
    return {
      type: 'PAYMENT_SUCCESS',
      title: 'Pembayaran Denda Berhasil',
      body: `Pembayaran sebesar ${formatRupiah(
        amount,
      )} untuk ${courseName}${classSuffix} telah terverifikasi lunas.`,
      relatedId: fineId,
      scheduleId,
      fineId,
      paymentId: cleanPaymentId,
      eventKey: `PAYMENT_SUCCESS:${fineId}:${cleanPaymentId}`,
      recipients: [studentId],
    };
  }

  if (nextStatus === 'failed' && prevStatus !== 'failed') {
    // Abaikan kegagalan teknis pembuatan sesi Snap sebelum pengguna masuk halaman pembayaran
    if (
      gatewayStatus === 'creation_failed' ||
      gatewayStatus === 'not_found_expired'
    ) {
      return null;
    }

    const reasonLabel =
      gatewayStatus === 'expire'
        ? 'batas waktu pembayaran berakhir'
        : gatewayStatus === 'cancel'
        ? 'transaksi dibatalkan'
        : 'pembayaran ditolak oleh gateway';

    return {
      type: 'PAYMENT_FAILED',
      title: 'Pembayaran Denda Belum Berhasil',
      body: `Pembayaran sebesar ${formatRupiah(
        amount,
      )} untuk ${courseName}${classSuffix} gagal (${reasonLabel}). Tagihan masih belum lunas.`,
      relatedId: fineId,
      scheduleId,
      fineId,
      paymentId: cleanPaymentId,
      eventKey: `PAYMENT_FAILED:${cleanPaymentId}`,
      recipients: [studentId],
    };
  }

  const prevRequiresAction = Boolean(before && before.requiresAction);
  if (nextStatus === 'pending' && Boolean(after.requiresAction) && !prevRequiresAction) {
    return {
      type: 'PAYMENT_ACTION_REQUIRED',
      title: 'Tindakan Pembayaran Diperlukan',
      body: `Transaksi sebesar ${formatRupiah(
        amount,
      )} untuk ${courseName}${classSuffix} memerlukan verifikasi lanjutan.`,
      relatedId: fineId,
      scheduleId,
      fineId,
      paymentId: cleanPaymentId,
      eventKey: `PAYMENT_ACTION_REQUIRED:${cleanPaymentId}`,
      recipients: [studentId],
    };
  }

  return null;
}

function extractValidFcmTokens(userData) {
  if (!userData || !Array.isArray(userData.fcmTokens)) {
    return [];
  }

  const unique = new Set();
  for (const token of userData.fcmTokens) {
    if (typeof token === 'string' && token.trim().length > 0) {
      unique.add(token.trim());
    }
  }
  return Array.from(unique);
}

/**
 * ============================================================================
 * [ALUR NOTIFIKASI 5B/6 — Pengiriman Riwayat Firestore & Multicast FCM Server]
 * ============================================================================
 * Fungsi ini dipanggil oleh Cloud Functions (`functions/index.js`) maupun Worker (`functions/worker.js`):
 * 1. [CRUD - CREATE RIWAYAT]: Menyimpan dokumen ke koleksi `notifications` sebagai Single Source of Truth
 *    (karena FCM bukan database dan punya batas 4 KB). Memakai transaksi ID deterministik jika ada `eventKey`
 *    agar tahan terhadap pengiriman ulang (idempotent).
 * 2. [CRUD - READ TOKEN]: Membaca array `fcmTokens` milik penerima dari dokumen `users/{recipientUid}`.
 * 3. [MULTICAST PUSH]: Mengirim push ke seluruh perangkat penerima via `sendEachForMulticast` (maks 500 token/batch).
 * 4. [CRUD - DELETE / TOKEN HYGIENE]: Mengevaluasi respons per token; jika ada token kadaluarsa/uninstalled,
 *    server otomatis menghapusnya dari `users/{recipientUid}.fcmTokens` memakai `arrayRemove`.
 * -> Pembacaan riwayat & tampilan UI di aplikasi HP: buka `src/services/notificationHistoryService.ts` &
 *    `src/screens/shared/NotificationScreen.tsx` (Alur 6/6).
 */
async function dispatchNotificationsToRecipients(dispatch, deps) {
  const { db, messaging, fieldValue, logger = console } = deps;

  if (!dispatch || !Array.isArray(dispatch.recipients) || dispatch.recipients.length === 0) {
    return {
      attemptedRecipients: 0,
      storedCount: 0,
      duplicateSkippedCount: 0,
      sentTokenCount: 0,
      failedTokenCount: 0,
      prunedTokenCount: 0,
      skippedNoTokenCount: 0,
    };
  }

  const summary = {
    attemptedRecipients: dispatch.recipients.length,
    storedCount: 0,
    duplicateSkippedCount: 0,
    sentTokenCount: 0,
    failedTokenCount: 0,
    prunedTokenCount: 0,
    skippedNoTokenCount: 0,
  };

  const cleanEventKey = normalizeText(dispatch.eventKey);

  for (const recipientUid of dispatch.recipients) {
    let notificationId = '';
    let alreadyDispatched = false;

    // 1. Simpan riwayat notifikasi ke koleksi `notifications` (idempotent bila eventKey tersedia)
    try {
      const notifCol = db.collection('notifications');
      let notifRef;

      if (cleanEventKey) {
        notificationId = buildDeterministicNotificationId(cleanEventKey, recipientUid);
        notifRef = notifCol.doc(notificationId);

        if (typeof db.runTransaction === 'function' && typeof notifRef.get === 'function') {
          await db.runTransaction(async (tx) => {
            const existingSnap = await tx.get(notifRef);
            if (existingSnap && existingSnap.exists) {
              alreadyDispatched = true;
              return;
            }
            tx.set(notifRef, {
              id: notificationId,
              recipientUid,
              title: dispatch.title,
              body: dispatch.body,
              type: dispatch.type,
              relatedId: dispatch.relatedId,
              ...(dispatch.scheduleId ? { scheduleId: dispatch.scheduleId } : {}),
              ...(dispatch.fineId ? { fineId: dispatch.fineId } : {}),
              ...(dispatch.paymentId ? { paymentId: dispatch.paymentId } : {}),
              eventKey: cleanEventKey,
              createdAt: fieldValue.serverTimestamp(),
              readAt: null,
            });
          });
        } else {
          if (typeof notifRef.get === 'function') {
            const existingSnap = await notifRef.get();
            if (existingSnap && existingSnap.exists) {
              alreadyDispatched = true;
            }
          }
          if (!alreadyDispatched) {
            await notifRef.set({
              id: notificationId,
              recipientUid,
              title: dispatch.title,
              body: dispatch.body,
              type: dispatch.type,
              relatedId: dispatch.relatedId,
              ...(dispatch.scheduleId ? { scheduleId: dispatch.scheduleId } : {}),
              ...(dispatch.fineId ? { fineId: dispatch.fineId } : {}),
              ...(dispatch.paymentId ? { paymentId: dispatch.paymentId } : {}),
              eventKey: cleanEventKey,
              createdAt: fieldValue.serverTimestamp(),
              readAt: null,
            });
          }
        }
      } else {
        notifRef = notifCol.doc();
        notificationId = notifRef.id;
        await notifRef.set({
          id: notificationId,
          recipientUid,
          title: dispatch.title,
          body: dispatch.body,
          type: dispatch.type,
          relatedId: dispatch.relatedId,
          ...(dispatch.scheduleId ? { scheduleId: dispatch.scheduleId } : {}),
          ...(dispatch.fineId ? { fineId: dispatch.fineId } : {}),
          ...(dispatch.paymentId ? { paymentId: dispatch.paymentId } : {}),
          createdAt: fieldValue.serverTimestamp(),
          readAt: null,
        });
      }

      if (alreadyDispatched) {
        summary.duplicateSkippedCount += 1;
        continue;
      }

      summary.storedCount += 1;
    } catch (error) {
      logger.error(
        `[NotificationTrigger] Gagal menyimpan riwayat notifikasi untuk ${recipientUid}:`,
        error,
      );
    }

    // 2. Ambil FCM tokens milik penerima
    let tokens = [];
    try {
      const userSnap = await db.collection('users').doc(recipientUid).get();
      if (userSnap.exists) {
        tokens = extractValidFcmTokens(userSnap.data());
      }
    } catch (error) {
      logger.error(
        `[NotificationTrigger] Gagal membaca profil/token untuk ${recipientUid}:`,
        error,
      );
      continue;
    }

    if (tokens.length === 0) {
      summary.skippedNoTokenCount += 1;
      continue;
    }

    // 3. Kirim FCM multicast dalam batch <= 500 token
    const invalidTokens = [];
    for (let offset = 0; offset < tokens.length; offset += MAX_MULTICAST_BATCH_SIZE) {
      const tokenBatch = tokens.slice(offset, offset + MAX_MULTICAST_BATCH_SIZE);
      try {
        const response = await messaging.sendEachForMulticast({
          tokens: tokenBatch,
          notification: {
            title: dispatch.title,
            body: dispatch.body,
          },
          data: {
            type: dispatch.type,
            relatedId: dispatch.relatedId,
            scheduleId: dispatch.scheduleId || dispatch.relatedId,
            ...(dispatch.fineId ? { fineId: dispatch.fineId } : {}),
            ...(dispatch.paymentId ? { paymentId: dispatch.paymentId } : {}),
            ...(cleanEventKey ? { eventKey: cleanEventKey } : {}),
            recipientUid,
            notificationId,
            title: dispatch.title,
            body: dispatch.body,
          },
          android: {
            priority: 'high',
            notification: {
              channelId: PRACTICUM_NOTIFICATION_CHANNEL_ID,
              sound: 'default',
            },
          },
          apns: {
            payload: {
              aps: {
                sound: 'default',
              },
            },
          },
        });

        summary.sentTokenCount += response.successCount || 0;
        summary.failedTokenCount += response.failureCount || 0;

        if (Array.isArray(response.responses)) {
          response.responses.forEach((item, idx) => {
            const errorCode = item && item.error && item.error.code;
            if (!item.success && INVALID_TOKEN_ERROR_CODES.has(errorCode)) {
              invalidTokens.push(tokenBatch[idx]);
            }
          });
        }
      } catch (error) {
        summary.failedTokenCount += tokenBatch.length;
        logger.error(
          `[NotificationTrigger] Gagal mengirim FCM multicast ke ${recipientUid}:`,
          error,
        );
      }
    }

    // 4. Hapus token invalid/expired dari dokumen pengguna
    if (invalidTokens.length > 0) {
      try {
        await db.collection('users').doc(recipientUid).update({
          fcmTokens: fieldValue.arrayRemove(...invalidTokens),
          updatedAt: fieldValue.serverTimestamp(),
        });
        summary.prunedTokenCount += invalidTokens.length;
      } catch (error) {
        logger.error(
          `[NotificationTrigger] Gagal membersihkan token invalid untuk ${recipientUid}:`,
          error,
        );
      }
    }
  }

  return summary;
}

module.exports = {
  PRACTICUM_NOTIFICATION_CHANNEL_ID,
  formatRupiah,
  buildDeterministicNotificationId,
  dedupeRecipientUids,
  evaluateSessionOpenedTrigger,
  evaluateScheduleUpdatedTrigger,
  evaluateLeaveDecisionTrigger,
  evaluateFineCreatedTrigger,
  evaluatePaymentStatusTrigger,
  extractValidFcmTokens,
  dispatchNotificationsToRecipients,
};
