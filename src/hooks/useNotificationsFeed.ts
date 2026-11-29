import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { useFirestoreSchedules } from '@/hooks/useFirestoreSchedules';
import { useStudentLeaveRequests } from '@/hooks/useRealtimeLeaveRequests';
import { useStudentAttendanceHistory } from '@/hooks/useStudentAttendanceHistory';
import { useUserNotifications } from '@/hooks/useUserNotifications';
import { subscribeToScheduleLeaveRequests } from '@/services/leaveRequestService';
import {
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '@/services/notificationHistoryService';
import {
  getReadNotificationIdsSnapshot,
  hydrateReadNotificationIds,
  markNotificationIdsReadLocally,
  subscribeReadNotificationState,
} from '@/services/notificationReadStore';
import { resolveNotificationNavigation } from '@/services/notificationTriggerRules';
import type { LeaveRequestItem } from '@/types/leaveRequest';
import type { NotificationType } from '@/types/notification';
import { APP_COLORS } from '@/constants/theme';

export interface FeedNotificationItem {
  id: string;
  source: 'stored' | 'derived';
  storedId?: string;
  iconName: keyof typeof Ionicons.glyphMap;
  iconBgColor: string;
  iconColor: string;
  title: string;
  message: string;
  meta: string;
  unread: boolean;
  targetScreen?: string;
  targetParams?: Record<string, any>;
}

function getPushNotificationStyle(type: NotificationType): {
  iconName: keyof typeof Ionicons.glyphMap;
  iconBgColor: string;
  iconColor: string;
} {
  switch (type) {
    case 'SESSION_OPENED':
      return {
        iconName: 'notifications-outline',
        iconBgColor: APP_COLORS.openedSoft,
        iconColor: APP_COLORS.opened,
      };
    case 'SCHEDULE_UPDATED':
      return {
        iconName: 'calendar-outline',
        iconBgColor: APP_COLORS.softBlue,
        iconColor: APP_COLORS.primary,
      };
    case 'LEAVE_APPROVED':
      return {
        iconName: 'checkmark-circle-outline',
        iconBgColor: APP_COLORS.openedSoft,
        iconColor: APP_COLORS.opened,
      };
    case 'LEAVE_REJECTED':
      return {
        iconName: 'close-circle-outline',
        iconBgColor: APP_COLORS.dangerSoft,
        iconColor: APP_COLORS.dangerText,
      };
    case 'FINE_CREATED':
      return {
        iconName: 'receipt-outline',
        iconBgColor: APP_COLORS.notOpenedSoft,
        iconColor: APP_COLORS.notOpened,
      };
    case 'PAYMENT_ACTION_REQUIRED':
      return {
        iconName: 'card-outline',
        iconBgColor: APP_COLORS.notOpenedSoft,
        iconColor: APP_COLORS.notOpened,
      };
    case 'PAYMENT_SUCCESS':
      return {
        iconName: 'checkmark-circle-outline',
        iconBgColor: APP_COLORS.openedSoft,
        iconColor: APP_COLORS.opened,
      };
    case 'PAYMENT_FAILED':
      return {
        iconName: 'alert-circle-outline',
        iconBgColor: APP_COLORS.dangerSoft,
        iconColor: APP_COLORS.dangerText,
      };
  }
}

export function useNotificationsFeed() {
  const { activeRole, activeUser, isAuthenticated } = useApp();
  const activeUid = isAuthenticated ? activeUser.id : '';
  const isStudent = activeRole === 'student';

  const readIdsArray = useSyncExternalStore(
    useCallback(
      (onStoreChange) =>
        subscribeReadNotificationState(activeUid, onStoreChange),
      [activeUid],
    ),
    () => getReadNotificationIdsSnapshot(activeUid),
    () => getReadNotificationIdsSnapshot(activeUid),
  );

  useEffect(() => {
    if (!activeUid) return;
    void hydrateReadNotificationIds(activeUid);
  }, [activeUid]);

  const readIdSet = useMemo(() => new Set(readIdsArray), [readIdsArray]);

  const {
    notifications: storedNotifications,
    loading: storedNotifLoading,
  } = useUserNotifications(activeUid || undefined);

  const {
    schedules,
    loading: schedulesLoading,
    error: schedulesError,
  } = useFirestoreSchedules(activeUser.id, activeRole);

  const {
    leaveRequests: studentLeaves,
    loading: studentLeavesLoading,
  } = useStudentLeaveRequests(isStudent && activeUid ? activeUid : undefined);

  const {
    historyRecords,
    loading: historyLoading,
  } = useStudentAttendanceHistory(isStudent && activeUid ? activeUid : undefined);

  const [assistantLeavesBySchedule, setAssistantLeavesBySchedule] = useState<
    Record<string, LeaveRequestItem[]>
  >({});

  const scheduleIdsKey =
    !isStudent && activeUid
      ? schedules.map((schedule) => schedule.id).join('|')
      : '';

  useEffect(() => {
    if (!scheduleIdsKey) {
      return undefined;
    }

    const scheduleIds = scheduleIdsKey.split('|').filter(Boolean);
    const unsubscribes = scheduleIds.map((scheduleId) =>
      subscribeToScheduleLeaveRequests(
        scheduleId,
        (items) => {
          setAssistantLeavesBySchedule((prev) => ({
            ...prev,
            [scheduleId]: items,
          }));
        },
        () => {
          // Abaikan error per jadwal agar notifikasi lain tetap tampil.
        },
      ),
    );

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [scheduleIdsKey]);

  const [markingAllRead, setMarkingAllRead] = useState(false);

  const notifications = useMemo<FeedNotificationItem[]>(() => {
    const items: FeedNotificationItem[] = [];

    // 1. Riwayat push notification dari koleksi `notifications` Firestore
    storedNotifications.forEach((entry) => {
      const styleMeta = getPushNotificationStyle(entry.type);
      const id = `push-${entry.id}`;
      const target = resolveNotificationNavigation(
        {
          type: entry.type,
          relatedId: entry.relatedId,
          scheduleId: entry.scheduleId ?? entry.relatedId,
          fineId: entry.fineId,
          paymentId: entry.paymentId,
        },
        activeRole,
        isStudent
          ? { availableScreens: ['FineList', 'FineDetail', 'PaymentHistory'] }
          : undefined,
      );

      items.push({
        id,
        source: 'stored',
        storedId: entry.id,
        iconName: styleMeta.iconName,
        iconBgColor: styleMeta.iconBgColor,
        iconColor: styleMeta.iconColor,
        title: entry.title,
        message: entry.body,
        meta: entry.createdAt,
        unread: !entry.readAt && !readIdSet.has(id),
        targetScreen:
          target.screen !== 'Notifications' ? target.screen : undefined,
        targetParams: target.params,
      });
    });

    if (!isStudent) {
      schedules.forEach((schedule) => {
        const leaves = assistantLeavesBySchedule[schedule.id] ?? [];
        leaves
          .filter((req) => req.status === 'MENUNGGU')
          .forEach((req) => {
            const id = `leave-pending-${req.id}`;
            items.push({
              id,
              source: 'derived',
              iconName: 'document-text-outline',
              iconBgColor: APP_COLORS.notOpenedSoft,
              iconColor: APP_COLORS.notOpened,
              title: 'Pengajuan Izin Menunggu',
              message: `${req.studentName} · ${schedule.courseName} (${schedule.className})`,
              meta: req.createdAt,
              unread: !readIdSet.has(id),
              targetScreen: 'LeaveApproval',
              targetParams: { scheduleId: schedule.id },
            });
          });
      });

      schedules
        .filter((s) => s.status === 'DIBUKA')
        .forEach((s) => {
          const id = `open-${s.id}`;
          items.push({
            id,
            source: 'derived',
            iconName: 'radio-outline',
            iconBgColor: APP_COLORS.openedSoft,
            iconColor: APP_COLORS.opened,
            title: 'Sesi Sedang Dibuka',
            message: `${s.courseName} (${s.className}) · ${s.room}`,
            meta: `${s.date} · ${s.time}`,
            unread: !readIdSet.has(id),
            targetScreen: 'SessionControl',
            targetParams: { scheduleId: s.id },
          });
        });

      schedules
        .filter((s) => s.status === 'BELUM_DIBUKA')
        .forEach((s) => {
          const id = `upcoming-${s.id}`;
          items.push({
            id,
            source: 'derived',
            iconName: 'calendar-outline',
            iconBgColor: APP_COLORS.softBlue,
            iconColor: APP_COLORS.primary,
            title: 'Jadwal Menunggu Dibuka',
            message: `${s.courseName} (${s.className}) · ${s.room}`,
            meta: `${s.date} · ${s.time}`,
            unread: !readIdSet.has(id),
            targetScreen: 'SessionControl',
            targetParams: { scheduleId: s.id },
          });
        });

      schedules
        .filter((s) => s.status === 'SELESAI')
        .slice(0, 5)
        .forEach((s) => {
          const id = `recap-${s.id}`;
          items.push({
            id,
            source: 'derived',
            iconName: 'stats-chart-outline',
            iconBgColor: APP_COLORS.finishedSoft,
            iconColor: APP_COLORS.finished,
            title: 'Rekap & Ulasan Tersedia',
            message: `${s.courseName} (${s.className})`,
            meta: `${s.date} · ${s.time}`,
            unread: !readIdSet.has(id),
            targetScreen: 'SessionRecap',
            targetParams: { scheduleId: s.id },
          });
        });

      return items;
    }

    const attendedScheduleIds = new Set(historyRecords.map((r) => r.scheduleId));

    schedules
      .filter((s) => s.status === 'DIBUKA' && !attendedScheduleIds.has(s.id))
      .forEach((s) => {
        const id = `stu-open-${s.id}`;
        items.push({
          id,
          source: 'derived',
          iconName: 'notifications-outline',
          iconBgColor: APP_COLORS.openedSoft,
          iconColor: APP_COLORS.opened,
          title: 'Presensi Dibuka',
          message: `${s.courseName} (${s.className}) · ${s.room}`,
          meta: `${s.date} · ${s.time}`,
          unread: !readIdSet.has(id),
          targetScreen: 'SessionDetail',
          targetParams: { scheduleId: s.id },
        });
      });

    studentLeaves.forEach((req) => {
      const matchedSchedule = schedules.find((s) => s.id === req.scheduleId);
      const courseLabel =
        matchedSchedule?.courseName || req.courseName || 'Praktikum';
      const classLabel = matchedSchedule?.className || req.className || '';
      const isApproved = req.status === 'DITERIMA';
      const isRejected = req.status === 'DITOLAK';
      const id = `stu-leave-${req.id}-${req.status}`;

      items.push({
        id,
        source: 'derived',
        iconName: isApproved
          ? 'checkmark-circle-outline'
          : isRejected
          ? 'close-circle-outline'
          : 'time-outline',
        iconBgColor: isApproved
          ? APP_COLORS.openedSoft
          : isRejected
          ? APP_COLORS.dangerSoft
          : APP_COLORS.notOpenedSoft,
        iconColor: isApproved
          ? APP_COLORS.opened
          : isRejected
          ? APP_COLORS.dangerText
          : APP_COLORS.notOpened,
        title: isApproved
          ? 'Izin Diterima'
          : isRejected
          ? 'Izin Ditolak'
          : 'Izin Menunggu Review',
        message: `${courseLabel}${classLabel ? ` · ${classLabel}` : ''}`,
        meta: req.reviewedAt || req.createdAt,
        unread: !readIdSet.has(id),
        targetScreen: 'LeaveRequest',
        targetParams: { scheduleId: req.scheduleId },
      });
    });

    schedules
      .filter((s) => s.status === 'SELESAI')
      .slice(0, 5)
      .forEach((s) => {
        const id = `stu-finished-${s.id}`;
        items.push({
          id,
          source: 'derived',
          iconName: 'chatbubbles-outline',
          iconBgColor: APP_COLORS.softBlue,
          iconColor: APP_COLORS.primary,
          title: 'Sesi Selesai · Kirim Ulasan',
          message: `${s.courseName} (${s.className})`,
          meta: `${s.date} · ${s.time}`,
          unread: !readIdSet.has(id),
          targetScreen: 'SessionDetail',
          targetParams: { scheduleId: s.id },
        });
      });

    historyRecords.slice(0, 5).forEach((rec) => {
      const matchedSchedule = schedules.find((s) => s.id === rec.scheduleId);
      const id = `stu-att-${rec.id}`;
      items.push({
        id,
        source: 'derived',
        iconName:
          rec.status === 'Izin'
            ? 'document-text-outline'
            : 'checkmark-circle-outline',
        iconBgColor:
          rec.status === 'Izin'
            ? APP_COLORS.notOpenedSoft
            : APP_COLORS.openedSoft,
        iconColor:
          rec.status === 'Izin' ? APP_COLORS.notOpened : APP_COLORS.opened,
        title: `Kehadiran: ${rec.status}`,
        message: `${matchedSchedule?.courseName || 'Praktikum'} · ${rec.timestamp}`,
        meta: rec.date,
        unread: !readIdSet.has(id),
        targetScreen: 'AttendanceDetail',
        targetParams: {
          record: rec,
          schedule: matchedSchedule,
        },
      });
    });

    schedules
      .filter((s) => s.status === 'BELUM_DIBUKA')
      .forEach((s) => {
        const id = `stu-upcoming-${s.id}`;
        items.push({
          id,
          source: 'derived',
          iconName: 'calendar-outline',
          iconBgColor: APP_COLORS.softBlue,
          iconColor: APP_COLORS.primary,
          title: 'Jadwal Terdaftar',
          message: `${s.courseName} (${s.className}) · ${s.room}`,
          meta: `${s.date} · ${s.time}`,
          unread: !readIdSet.has(id),
          targetScreen: 'SessionDetail',
          targetParams: { scheduleId: s.id },
        });
      });

    return items;
  }, [
    storedNotifications,
    activeRole,
    isStudent,
    schedules,
    assistantLeavesBySchedule,
    historyRecords,
    studentLeaves,
    readIdSet,
  ]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => item.unread).length,
    [notifications],
  );

  const hasUnreadNotifications = unreadCount > 0;

  const isLoading =
    storedNotifLoading ||
    schedulesLoading ||
    (isStudent && (studentLeavesLoading || historyLoading));

  const markItemAsRead = useCallback(
    async (item: FeedNotificationItem) => {
      if (!item.unread || !activeUid) return;
      await markNotificationIdsReadLocally(activeUid, [item.id]);
      if (item.source === 'stored' && item.storedId) {
        await markNotificationAsRead(item.storedId);
      }
    },
    [activeUid],
  );

  const markAllAsRead = useCallback(async () => {
    if (!activeUid || markingAllRead) return;
    const unreadItems = notifications.filter((item) => item.unread);
    if (unreadItems.length === 0) return;

    setMarkingAllRead(true);
    try {
      await markNotificationIdsReadLocally(
        activeUid,
        unreadItems.map((item) => item.id),
      );
      const unreadStoredIds = unreadItems
        .map((item) => item.storedId)
        .filter((id): id is string => Boolean(id));
      if (unreadStoredIds.length > 0) {
        await markAllNotificationsAsRead(unreadStoredIds);
      }
    } finally {
      setMarkingAllRead(false);
    }
  }, [activeUid, markingAllRead, notifications]);

  return {
    notifications,
    unreadCount,
    hasUnreadNotifications,
    isLoading,
    schedulesError,
    markingAllRead,
    markItemAsRead,
    markAllAsRead,
  };
}

export function useHasUnreadNotifications(): boolean {
  const { hasUnreadNotifications } = useNotificationsFeed();
  return hasUnreadNotifications;
}
