/**
 * Fritz — Notification & FCM Types (Sprint 3 & Sprint 4)
 * Kontrak data untuk push notification FCM dan riwayat koleksi `notifications` di Firestore.
 */

export type NotificationType =
  | 'SESSION_OPENED'
  | 'SCHEDULE_UPDATED'
  | 'LEAVE_APPROVED'
  | 'LEAVE_REJECTED'
  | 'FINE_CREATED'
  | 'PAYMENT_SUCCESS'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_ACTION_REQUIRED';

export type NotificationPermissionStatus =
  | 'granted'
  | 'denied'
  | 'provisional'
  | 'not_determined'
  | 'unsupported';

export interface StoredNotificationItem {
  id: string;
  recipientUid: string;
  title: string;
  body: string;
  type: NotificationType;
  relatedId: string;
  scheduleId?: string;
  fineId?: string;
  paymentId?: string;
  eventKey?: string;
  createdAt: string;
  rawCreatedAt?: unknown;
  readAt: string | null;
}

export interface PushNotificationPayload {
  id?: string;
  title: string;
  body: string;
  type: NotificationType;
  relatedId: string;
  scheduleId?: string;
  fineId?: string;
  paymentId?: string;
  eventKey?: string;
  recipientUid?: string;
}

export type NotificationTargetScreen =
  | 'SessionDetail'
  | 'LeaveRequest'
  | 'Notifications'
  | 'FineList'
  | 'FineDetail'
  | 'PaymentHistory';

export interface NotificationNavigationTarget {
  screen: NotificationTargetScreen;
  params?: {
    scheduleId?: string;
    fineId?: string;
    paymentId?: string;
  };
}

export interface PushRegistrationState {
  permissionStatus: NotificationPermissionStatus;
  fcmToken: string | null;
  tokenSynced: boolean;
  error: string | null;
  isRegistering: boolean;
}
