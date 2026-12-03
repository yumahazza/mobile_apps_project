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
import { useAppTheme } from '@/context/ThemeContext';
import type { ThemeColors } from '@/constants/theme';
import { INDONESIAN_MONTHS_SHORT } from '@/utils/scheduleDateUtils';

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
  timestampMs: number;
  unread: boolean;
  targetScreen?: string;
  targetParams?: Record<string, any>;
}

const INDONESIAN_MONTH_INDEX: Record<string, number> = {
  jan: 0,
  januari: 0,
  feb: 1,
  februari: 1,
  mar: 2,
  maret: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  jul: 6,
  juli: 6,
  agu: 7,
  agustus: 7,
  aug: 7,
  sep: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
};

function toTimestampMillis(raw: unknown): number {
  if (!raw) return 0;
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'toMillis' in raw &&
    typeof (raw as { toMillis?: unknown }).toMillis === 'function'
  ) {
    const ms = (raw as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === 'string') {
    return parseNotificationDateTimeMs(raw);
  }
  return 0;
}

function parseNotificationDateTimeMs(value?: string | null): number {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return 0;

  // Format jadwal: "YYYY-MM-DD" atau "YYYY-MM-DD · HH:mm - HH:mm"
  const isoMatch =
    /^(\d{4})-(\d{2})-(\d{2})(?:\D+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(
      trimmed,
    );
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const hour = isoMatch[4] ? Number(isoMatch[4]) : 0;
    const minute = isoMatch[5] ? Number(isoMatch[5]) : 0;
    const second = isoMatch[6] ? Number(isoMatch[6]) : 0;
    const ms = new Date(year, month, day, hour, minute, second).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }

  // Format Indonesia: "16 Nov 2026" atau "16 Nov 2026 · 10:15:30 WIB"
  const idMatch =
    /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:\D+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/i.exec(
      trimmed,
    );
  if (idMatch) {
    const day = Number(idMatch[1]);
    const monthKey = idMatch[2].toLowerCase();
    const month = INDONESIAN_MONTH_INDEX[monthKey];
    const year = Number(idMatch[3]);
    if (month !== undefined) {
      const hour = idMatch[4] ? Number(idMatch[4]) : 0;
      const minute = idMatch[5] ? Number(idMatch[5]) : 0;
      const second = idMatch[6] ? Number(idMatch[6]) : 0;
      const ms = new Date(year, month, day, hour, minute, second).getTime();
      return Number.isFinite(ms) ? ms : 0;
    }
  }

  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function formatNotificationDate(
  timestampMs: number,
  fallbackDate?: string,
): string {
  if (timestampMs > 0) {
    const d = new Date(timestampMs);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const month = INDONESIAN_MONTHS_SHORT[d.getMonth()];
      const yyyy = d.getFullYear();
      return `${dd} ${month} ${yyyy}`;
    }
  }
  return fallbackDate ?? '';
}

function formatScheduleNotificationMeta(
  dateStr: string,
  timeStr: string,
): string {
  const ms = parseNotificationDateTimeMs(dateStr);
  const formattedDate = formatNotificationDate(ms, dateStr);
  return timeStr ? `${formattedDate} · ${timeStr}` : formattedDate;
}

function formatEventNotificationMeta(
  rawTs: unknown,
  dateAndTimeText?: string | null,
): string {
  const rawMs = toTimestampMillis(rawTs);
  const parsedMs = parseNotificationDateTimeMs(dateAndTimeText);
  const ms = rawMs || parsedMs;
  const text = String(dateAndTimeText ?? '').trim();
  const parts = text.split(/\s*[·•]\s*/);
  const timePart = parts.length > 1 ? parts.slice(1).join(' · ').trim() : '';

  if (ms > 0) {
    const datePart = formatNotificationDate(ms);
    if (timePart) {
      return `${datePart} · ${timePart}`;
    }
    const d = new Date(ms);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${datePart} · ${hh}:${mm}:${ss} WIB`;
  }

  return text;
}

function sortFeedNotificationsNewestFirst(
  items: FeedNotificationItem[],
): FeedNotificationItem[] {
  return items.sort((a, b) => b.timestampMs - a.timestampMs);
}

function getPushNotificationStyle(
  type: NotificationType,
  colors: ThemeColors,
): {
  iconName: keyof typeof Ionicons.glyphMap;
  iconBgColor: string;
  iconColor: string;
} {
  switch (type) {
    case 'SESSION_OPENED':
      return {
        iconName: 'notifications-outline',
        iconBgColor: colors.openedSoft,
        iconColor: colors.opened,
      };
    case 'SCHEDULE_UPDATED':
      return {
        iconName: 'calendar-outline',
        iconBgColor: colors.softBlue,
        iconColor: colors.primary,
      };
    case 'LEAVE_APPROVED':
      return {
        iconName: 'checkmark-circle-outline',
        iconBgColor: colors.openedSoft,
        iconColor: colors.opened,
      };
    case 'LEAVE_REJECTED':
      return {
        iconName: 'close-circle-outline',
        iconBgColor: colors.dangerSoft,
        iconColor: colors.dangerText,
      };
    case 'FINE_CREATED':
      return {
        iconName: 'receipt-outline',
        iconBgColor: colors.notOpenedSoft,
        iconColor: colors.notOpened,
      };
    case 'PAYMENT_ACTION_REQUIRED':
      return {
        iconName: 'card-outline',
        iconBgColor: colors.notOpenedSoft,
        iconColor: colors.notOpened,
      };
    case 'PAYMENT_SUCCESS':
      return {
        iconName: 'checkmark-circle-outline',
        iconBgColor: colors.openedSoft,
        iconColor: colors.opened,
      };
    case 'PAYMENT_FAILED':
      return {
        iconName: 'alert-circle-outline',
        iconBgColor: colors.dangerSoft,
        iconColor: colors.dangerText,
      };
  }
}

export function useNotificationsFeed() {
  const { activeRole, activeUser, isAuthenticated } = useApp();
  const { colors } = useAppTheme();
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
      const styleMeta = getPushNotificationStyle(entry.type, colors);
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
        meta: formatEventNotificationMeta(entry.rawCreatedAt, entry.createdAt),
        timestampMs:
          toTimestampMillis(entry.rawCreatedAt) ||
          parseNotificationDateTimeMs(entry.createdAt),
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
              iconBgColor: colors.notOpenedSoft,
              iconColor: colors.notOpened,
              title: 'Pengajuan Izin Menunggu',
              message: `${req.studentName} · ${schedule.courseName} (${schedule.className})`,
              meta: formatEventNotificationMeta(req.rawCreatedAt, req.createdAt),
              timestampMs:
                toTimestampMillis(req.rawCreatedAt) ||
                parseNotificationDateTimeMs(req.createdAt),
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
            iconBgColor: colors.openedSoft,
            iconColor: colors.opened,
            title: 'Sesi Sedang Dibuka',
            message: `${s.courseName} (${s.className}) · ${s.room}`,
            meta: formatScheduleNotificationMeta(s.date, s.time),
            timestampMs: parseNotificationDateTimeMs(`${s.date} · ${s.time}`),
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
            iconBgColor: colors.softBlue,
            iconColor: colors.primary,
            title: 'Jadwal Menunggu Dibuka',
            message: `${s.courseName} (${s.className}) · ${s.room}`,
            meta: formatScheduleNotificationMeta(s.date, s.time),
            timestampMs: parseNotificationDateTimeMs(`${s.date} · ${s.time}`),
            unread: !readIdSet.has(id),
            targetScreen: 'SessionControl',
            targetParams: { scheduleId: s.id },
          });
        });

      schedules
        .filter((s) => s.status === 'SELESAI')
        .sort(
          (a, b) =>
            parseNotificationDateTimeMs(`${b.date} · ${b.time}`) -
            parseNotificationDateTimeMs(`${a.date} · ${a.time}`),
        )
        .slice(0, 5)
        .forEach((s) => {
          const id = `recap-${s.id}`;
          items.push({
            id,
            source: 'derived',
            iconName: 'stats-chart-outline',
            iconBgColor: colors.finishedSoft,
            iconColor: colors.finished,
            title: 'Rekap & Ulasan Tersedia',
            message: `${s.courseName} (${s.className})`,
            meta: formatScheduleNotificationMeta(s.date, s.time),
            timestampMs: parseNotificationDateTimeMs(`${s.date} · ${s.time}`),
            unread: !readIdSet.has(id),
            targetScreen: 'SessionRecap',
            targetParams: { scheduleId: s.id },
          });
        });

      return sortFeedNotificationsNewestFirst(items);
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
          iconBgColor: colors.openedSoft,
          iconColor: colors.opened,
          title: 'Presensi Dibuka',
          message: `${s.courseName} (${s.className}) · ${s.room}`,
          meta: formatScheduleNotificationMeta(s.date, s.time),
          timestampMs: parseNotificationDateTimeMs(`${s.date} · ${s.time}`),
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
      const meta = req.reviewedAt
        ? formatEventNotificationMeta(null, req.reviewedAt)
        : formatEventNotificationMeta(req.rawCreatedAt, req.createdAt);
      const timestampMs = req.reviewedAt
        ? parseNotificationDateTimeMs(req.reviewedAt)
        : toTimestampMillis(req.rawCreatedAt) ||
          parseNotificationDateTimeMs(req.createdAt);

      items.push({
        id,
        source: 'derived',
        iconName: isApproved
          ? 'checkmark-circle-outline'
          : isRejected
          ? 'close-circle-outline'
          : 'time-outline',
        iconBgColor: isApproved
          ? colors.openedSoft
          : isRejected
          ? colors.dangerSoft
          : colors.notOpenedSoft,
        iconColor: isApproved
          ? colors.opened
          : isRejected
          ? colors.dangerText
          : colors.notOpened,
        title: isApproved
          ? 'Izin Diterima'
          : isRejected
          ? 'Izin Ditolak'
          : 'Izin Menunggu Review',
        message: `${courseLabel}${classLabel ? ` · ${classLabel}` : ''}`,
        meta,
        timestampMs,
        unread: !readIdSet.has(id),
        targetScreen: 'LeaveRequest',
        targetParams: { scheduleId: req.scheduleId },
      });
    });

    schedules
      .filter((s) => s.status === 'SELESAI')
      .sort(
        (a, b) =>
          parseNotificationDateTimeMs(`${b.date} · ${b.time}`) -
          parseNotificationDateTimeMs(`${a.date} · ${a.time}`),
      )
      .slice(0, 5)
      .forEach((s) => {
        const id = `stu-finished-${s.id}`;
        items.push({
          id,
          source: 'derived',
          iconName: 'chatbubbles-outline',
          iconBgColor: colors.softBlue,
          iconColor: colors.primary,
          title: 'Sesi Selesai · Kirim Ulasan',
          message: `${s.courseName} (${s.className})`,
          meta: formatScheduleNotificationMeta(s.date, s.time),
          timestampMs: parseNotificationDateTimeMs(`${s.date} · ${s.time}`),
          unread: !readIdSet.has(id),
          targetScreen: 'SessionDetail',
          targetParams: { scheduleId: s.id },
        });
      });

    historyRecords.slice(0, 5).forEach((rec) => {
      const matchedSchedule = schedules.find((s) => s.id === rec.scheduleId);
      const id = `stu-att-${rec.id}`;
      const rawMeta = rec.timestamp
        ? `${rec.date} · ${rec.timestamp}`
        : rec.date;
      items.push({
        id,
        source: 'derived',
        iconName:
          rec.status === 'Izin'
            ? 'document-text-outline'
            : 'checkmark-circle-outline',
        iconBgColor:
          rec.status === 'Izin'
            ? colors.notOpenedSoft
            : colors.openedSoft,
        iconColor:
          rec.status === 'Izin' ? colors.notOpened : colors.opened,
        title: `Kehadiran: ${rec.status}`,
        message: `${matchedSchedule?.courseName || 'Praktikum'} · ${rec.timestamp}`,
        meta: formatEventNotificationMeta(rec.rawTimestamp, rawMeta),
        timestampMs:
          toTimestampMillis(rec.rawTimestamp) ||
          parseNotificationDateTimeMs(rawMeta),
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
          iconBgColor: colors.softBlue,
          iconColor: colors.primary,
          title: 'Jadwal Terdaftar',
          message: `${s.courseName} (${s.className}) · ${s.room}`,
          meta: formatScheduleNotificationMeta(s.date, s.time),
          timestampMs: parseNotificationDateTimeMs(`${s.date} · ${s.time}`),
          unread: !readIdSet.has(id),
          targetScreen: 'SessionDetail',
          targetParams: { scheduleId: s.id },
        });
      });

    return sortFeedNotificationsNewestFirst(items);
  }, [
    storedNotifications,
    activeRole,
    isStudent,
    schedules,
    assistantLeavesBySchedule,
    historyRecords,
    studentLeaves,
    readIdSet,
    colors,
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
