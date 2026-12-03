/**
 * ============================================================================
 * [ALUR NOTIFIKASI 6A/6 — Service Riwayat Koleksi `notifications` (Client)]
 * ============================================================================
 * Menjadikan Cloud Firestore sebagai Single Source of Truth untuk daftar notifikasi:
 * 1. [CRUD - READ REAL-TIME]: `subscribeToUserNotifications` menggunakan `onSnapshot`
 *    dengan filter kepemilikan `where('recipientUid', '==', normalizedUid)` (dijaga juga oleh `firestore.rules`).
 * 2. [CRUD - UPDATE STATUS BACA]: `markNotificationAsRead` mengisi field `readAt` memakai `serverTimestamp()`
 *    saat pengguna mengetuk kartu notifikasi yang belum dibaca.
 * -> Tampilan UI dari service ini: buka `src/screens/shared/NotificationScreen.tsx` (Alur 6B/6).
 */

import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Timestamp,
} from '@react-native-firebase/firestore';
import { getSafeFirestoreDb } from '@/services/firebaseClient';
import { parseFirestoreTimestampToString } from '@/services/attendanceService';
import { isValidNotificationType } from '@/services/notificationTriggerRules';
import type {
  NotificationType,
  StoredNotificationItem,
} from '@/types/notification';

const NOTIFICATIONS_COLLECTION = 'notifications';

function toMillis(rawTimestamp: unknown): number {
  if (!rawTimestamp) return 0;
  if (
    typeof rawTimestamp === 'object' &&
    rawTimestamp !== null &&
    'toMillis' in rawTimestamp &&
    typeof (rawTimestamp as Timestamp).toMillis === 'function'
  ) {
    return (rawTimestamp as Timestamp).toMillis();
  }
  if (rawTimestamp instanceof Date) {
    return rawTimestamp.getTime();
  }
  if (typeof rawTimestamp === 'number' && Number.isFinite(rawTimestamp)) {
    return rawTimestamp;
  }
  if (typeof rawTimestamp === 'string') {
    const parsed = Date.parse(rawTimestamp);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export function mapFirestoreNotification(
  docId: string,
  raw: Record<string, unknown>,
): StoredNotificationItem {
  const createdParsed = parseFirestoreTimestampToString(raw.createdAt);
  const readParsed = raw.readAt
    ? parseFirestoreTimestampToString(raw.readAt)
    : null;
  const type: NotificationType = isValidNotificationType(raw.type)
    ? raw.type
    : 'SESSION_OPENED';

  const scheduleId =
    typeof raw.scheduleId === 'string' && raw.scheduleId.trim()
      ? raw.scheduleId.trim()
      : undefined;
  const fineId =
    typeof raw.fineId === 'string' && raw.fineId.trim()
      ? raw.fineId.trim()
      : undefined;
  const paymentId =
    typeof raw.paymentId === 'string' && raw.paymentId.trim()
      ? raw.paymentId.trim()
      : undefined;
  const eventKey =
    typeof raw.eventKey === 'string' && raw.eventKey.trim()
      ? raw.eventKey.trim()
      : undefined;

  return {
    id: String(raw.id || docId),
    recipientUid: String(raw.recipientUid ?? ''),
    title: String(raw.title ?? 'Notifikasi Praktikum'),
    body: String(raw.body ?? ''),
    type,
    relatedId: String(raw.relatedId ?? ''),
    ...(scheduleId ? { scheduleId } : {}),
    ...(fineId ? { fineId } : {}),
    ...(paymentId ? { paymentId } : {}),
    ...(eventKey ? { eventKey } : {}),
    createdAt: `${createdParsed.dateStr} · ${createdParsed.timeStr}`,
    rawCreatedAt: raw.createdAt ?? null,
    readAt: readParsed ? `${readParsed.dateStr} · ${readParsed.timeStr}` : null,
  };
}

/**
 * [CRUD: READ REAL-TIME — Koleksi `notifications`]
 * Berlangganan daftar notifikasi milik akun yang sedang login secara langsung (`onSnapshot`).
 * - Catatan teknis: Filter `where('recipientUid', '==', normalizedUid)` dijalankan di server Firestore,
 *   sedangkan pengurutan waktu terbaru (`sort`) dilakukan di memori client memakai `toMillis(rawCreatedAt)`
 *   agar aplikasi tidak bergantung pada pembuatan Composite Index manual di Firebase Console.
 */
export function subscribeToUserNotifications(
  uid: string,
  onData: (items: StoredNotificationItem[]) => void,
  onError?: (message: string) => void,
): () => void {
  const normalizedUid = uid.trim();
  if (!normalizedUid) {
    onData([]);
    return () => undefined;
  }

  const db = getSafeFirestoreDb();
  if (!db) {
    onData([]);
    return () => undefined;
  }

  const notificationsQuery = query(
    collection(db, NOTIFICATIONS_COLLECTION),
    where('recipientUid', '==', normalizedUid),
  );

  return onSnapshot(
    notificationsQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) =>
          mapFirestoreNotification(
            docSnap.id,
            docSnap.data() as Record<string, unknown>,
          ),
        )
        .filter((item) => item.recipientUid === normalizedUid)
        .sort((a, b) => toMillis(b.rawCreatedAt) - toMillis(a.rawCreatedAt));

      onData(items);
    },
    (error) => {
      onError?.(
        error.message || 'Gagal memuat riwayat notifikasi dari Firestore.',
      );
    },
  );
}

/**
 * [CRUD: UPDATE — Tandai Notifikasi Sudah Dibaca (`readAt`)]
 * Mengisi field `readAt: serverTimestamp()` pada `notifications/{notificationId}`.
 * - Keamanan di `firestore.rules`: Client dikunci hanya boleh meng-update 1 field `readAt` saja
 *   (tidak bisa memalsukan `create` atau `delete`, dan wajib dari `readAt == null` -> idempotent).
 */
export async function markNotificationAsRead(
  notificationId: string,
): Promise<boolean> {
  const normalizedId = notificationId.trim();
  if (!normalizedId) return false;

  const db = getSafeFirestoreDb();
  if (!db) return false;

  try {
    await updateDoc(doc(db, NOTIFICATIONS_COLLECTION, normalizedId), {
      readAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}
