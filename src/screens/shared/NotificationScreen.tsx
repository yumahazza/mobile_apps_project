import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  View,
  Text,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import {
  useNotificationsFeed,
  type FeedNotificationItem,
} from '@/hooks/useNotificationsFeed';
import { openAppNotificationSettings } from '@/services/pushNotificationService';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { AppHeader } from '@/components/AppHeader';
import { BottomNavigation } from '@/components/BottomNavigation';

import { NavigationProp } from '@/navigation/navigationTypes';

import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

interface NotificationScreenProps {
  navigation: NavigationProp;
}

export const NotificationScreen: React.FC<NotificationScreenProps> = ({
  navigation,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const {
    activeRole,
    setActiveScheduleId,
    pushRegistration,
    refreshPushRegistration,
  } = useApp();

  // PEMISAHAN ROLE
  const isStudent = activeRole === 'student';
  const isAssistant = activeRole === 'assistant';
  const isAslab = activeRole === 'aslab';

  // NOTIFIKASI FIRESTORE
  const {
    notifications,
    unreadCount,
    hasUnreadNotifications,
    isLoading,
    schedulesError,
    markingAllRead,
    markItemAsRead,
    markAllAsRead,
  } = useNotificationsFeed();

  const handleNotificationPress = (item: FeedNotificationItem) => {
    void markItemAsRead(item);
    if (item.targetParams?.scheduleId) {
      setActiveScheduleId(item.targetParams.scheduleId);
    }
<<<<<<< HEAD
    if (item.targetScreen) {
      navigation.navigate(item.targetScreen, item.targetParams);
=======

    const scheduleIds = scheduleIdsKey
      .split('|')
      .filter(Boolean);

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

  // MEMBANGUN DAFTAR NOTIFIKASI BERDASARKAN ROLE
  const notifications = useMemo<NotificationItem[]>(() => {
    const items: NotificationItem[] = [];

    // 1. NOTIFIKASI PUSH DARI FIRESTORE
    storedNotifications.forEach((entry) => {
      const styleMeta = getPushNotificationStyle(entry.type);

      items.push({
        id: `push-${entry.id}`,
        iconName: styleMeta.iconName,
        iconBgColor: styleMeta.iconBgColor,
        iconColor: styleMeta.iconColor,
        title: entry.title,
        message: entry.body,
        meta: entry.createdAt,
        unread: !entry.readAt,

        onPress: () => {
          if (!entry.readAt) {
            void markNotificationAsRead(entry.id);
          }

          const isScheduleBasedType =
            entry.type === 'SESSION_OPENED' ||
            entry.type === 'SCHEDULE_UPDATED' ||
            entry.type === 'LEAVE_APPROVED' ||
            entry.type === 'LEAVE_REJECTED';

          const target = resolveNotificationNavigation(
            {
              type: entry.type,
              relatedId: entry.relatedId,
              scheduleId:
                entry.scheduleId || (isScheduleBasedType ? entry.relatedId : undefined),
              fineId: entry.fineId,
              paymentId: entry.paymentId,
            },
            activeRole,
            { availableScreens: ['FineList', 'FineDetail', 'PaymentHistory'] },
          );

          if (target.params?.scheduleId) {
            setActiveScheduleId(target.params.scheduleId);
          }

          if (target.screen !== 'Notifications') {
            navigation.navigate(
              target.screen,
              target.params,
            );
          }
        },
      });
    });

    // 2. NOTIFIKASI KHUSUS ASPRAK
    if (isAssistant) {
      schedules.forEach((schedule) => {
        const leaves =
          assistantLeavesBySchedule[schedule.id] ?? [];

        leaves
          .filter((req) => req.status === 'MENUNGGU')
          .forEach((req) => {
            items.push({
              id: `leave-pending-${req.id}`,
              iconName: 'document-text-outline',
              iconBgColor: APP_COLORS.notOpenedSoft,
              iconColor: APP_COLORS.notOpened,
              title: 'Pengajuan Izin Menunggu',
              message: `${req.studentName} · ${schedule.courseName} (${schedule.className})`,
              meta: req.createdAt,

              onPress: () => {
                setActiveScheduleId(schedule.id);

                navigation.navigate(
                  'LeaveApproval',
                  { scheduleId: schedule.id },
                );
              },
            });
          });
      });

      schedules
        .filter((s) => s.status === 'DIBUKA')
        .forEach((s) => {
          items.push({
            id: `open-${s.id}`,
            iconName: 'radio-outline',
            iconBgColor: APP_COLORS.openedSoft,
            iconColor: APP_COLORS.opened,
            title: 'Sesi Sedang Dibuka',
            message: `${s.courseName} (${s.className}) · ${s.room}`,
            meta: `${s.date} · ${s.time}`,

            onPress: () => {
              setActiveScheduleId(s.id);

              navigation.navigate(
                'SessionControl',
                { scheduleId: s.id },
              );
            },
          });
        });

      schedules
        .filter((s) => s.status === 'BELUM_DIBUKA')
        .forEach((s) => {
          items.push({
            id: `upcoming-${s.id}`,
            iconName: 'calendar-outline',
            iconBgColor: APP_COLORS.softBlue,
            iconColor: APP_COLORS.primary,
            title: 'Jadwal Menunggu Dibuka',
            message: `${s.courseName} (${s.className}) · ${s.room}`,
            meta: `${s.date} · ${s.time}`,

            onPress: () => {
              setActiveScheduleId(s.id);

              navigation.navigate(
                'SessionControl',
                { scheduleId: s.id },
              );
            },
          });
        });

      schedules
        .filter((s) => s.status === 'SELESAI')
        .slice(0, 5)
        .forEach((s) => {
          items.push({
            id: `recap-${s.id}`,
            iconName: 'stats-chart-outline',
            iconBgColor: APP_COLORS.finishedSoft,
            iconColor: APP_COLORS.finished,
            title: 'Rekap & Ulasan Tersedia',
            message: `${s.courseName} (${s.className})`,
            meta: `${s.date} · ${s.time}`,

            onPress: () => {
              setActiveScheduleId(s.id);

              navigation.navigate(
                'SessionRecap',
                { scheduleId: s.id },
              );
            },
          });
        });

      return items;
>>>>>>> a52c0cc82fd07484f9e4625f67133d7bbb5f8f68
    }
  };

  // PERINGATAN PUSH NOTIFICATION
  const showPushWarning =
    !pushRegistration.isRegistering &&
    (
      pushRegistration.permissionStatus === 'denied' ||
      Boolean(pushRegistration.error)
    );

  // TAB ASLAB MENGIKUTI HALAMAN ASAL
  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={['top', 'left', 'right']}
    >
      <AppHeader
        title="Notifikasi"
        onBack={() => navigation.goBack()}
        hasUnreadNotifications={hasUnreadNotifications}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {showPushWarning ? (
          <View style={styles.pushStatusBanner}>
            <View style={styles.pushStatusHeader}>
                <Ionicons
                  name="notifications-off-outline"
                  size={18}
                  color={colors.dangerText}
                />
                <Text style={styles.pushStatusTitle}>
                  {pushRegistration.permissionStatus === 'denied'
                    ? 'Izin Notifikasi Belum Aktif'
                    : 'Push Notification Belum Tersinkron'}
                </Text>
              </View>
              <Text style={styles.pushStatusDesc}>
                {pushRegistration.error ||
                  'Aktifkan izin notifikasi agar pemberitahuan pembukaan sesi, perubahan jadwal, dan keputusan izin dapat diterima.'}
              </Text>
              <View style={styles.pushStatusActions}>
                {pushRegistration.permissionStatus === 'denied' ? (
                  <Pressable
                    onPress={() => {
                      void openAppNotificationSettings();
                    }}
                    style={({ pressed }) => [
                      styles.pushActionPrimary,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={styles.pushActionPrimaryText}>
                      Buka Pengaturan
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={refreshPushRegistration}
                  style={({ pressed }) => [
                    styles.pushActionSecondary,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.pushActionSecondaryText}>Coba Lagi</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {isLoading ? (
            <View style={styles.stateContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.stateText}>Memuat aktivitas...</Text>
            </View>
          ) : (isAssistant || isStudent) && schedulesError ? (
            <EmptyState
              icon="alert-circle-outline"
              title="Gagal Memuat Notifikasi"
              description={schedulesError}
            />
          ) : notifications.length === 0 ? (
            <EmptyState
              icon="notifications-off-outline"
              title="Belum Ada Aktivitas"
              description="Pembaruan sesi, presensi, dan izin akan tampil di sini."
            />
          ) : (
            <>
              <View style={styles.toolbarRow}>
                <Text style={styles.toolbarSummary}>
                  {unreadCount > 0
                    ? `${unreadCount} notifikasi belum dibaca`
                    : 'Semua notifikasi sudah dibaca'}
                </Text>

                <Pressable
                  onPress={() => {
                    void markAllAsRead();
                  }}
                  disabled={unreadCount === 0 || markingAllRead}
                  accessibilityRole="button"
                  accessibilityLabel="Baca semua notifikasi"
                  accessibilityState={{
                    disabled: unreadCount === 0 || markingAllRead,
                  }}
                  style={({ pressed }) => [
                    styles.markAllBtn,
                    (unreadCount === 0 || markingAllRead) &&
                      styles.markAllBtnDisabled,
                    pressed && unreadCount > 0 && !markingAllRead && styles.pressed,
                  ]}>
                  {markingAllRead ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Ionicons
                      name="checkmark-done-outline"
                      size={16}
                      color={
                        unreadCount > 0
                          ? colors.primary
                          : colors.textMuted
                      }
                    />
                  )}
                  <Text
                    style={[
                      styles.markAllBtnText,
                      unreadCount === 0 && styles.markAllBtnTextDisabled,
                    ]}>
                    {markingAllRead ? 'Menandai...' : 'Baca Semua'}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.listContainer}>
                {notifications.map((item) => (
                  <Card
                    key={item.id}
                    onPress={() => handleNotificationPress(item)}
                    style={[
                      styles.notifCard,
                      item.unread && styles.notifCardUnread,
                    ]}>
                    <View style={styles.notifRow}>
                      <View
                        style={[
                          styles.iconBox,
                          { backgroundColor: item.iconBgColor },
                        ]}>
                        <Ionicons
                          name={item.iconName}
                          size={19}
                          color={item.iconColor}
                        />
                      </View>
                      <View style={styles.textContent}>
                        <View style={styles.titleRow}>
                          <Text style={styles.notifTitle} numberOfLines={1}>
                            {item.title}
                          </Text>
                          {item.unread ? <View style={styles.unreadDot} /> : null}
                        </View>
                        <Text style={styles.notifMessage} numberOfLines={2}>
                          {item.message}
                        </Text>
                        <Text style={styles.notifTime}>{item.meta}</Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={colors.textMuted}
                      />
                  </View>
                </Card>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      {/* NAVBAR UNTUK ASPRAK DAN PRAKTIKAN */}
      {/* ASLAB MENGGUNAKAN NAVBAR DARI ASLABSTACK */}
      {!isAslab ? (
        <BottomNavigation
          role={activeRole}
          activeTab={
            isAssistant
              ? 'AssistantHome'
              : 'StudentHome'
          }
          onTabChange={(tabKey) =>
            navigation.navigate(tabKey)
          }
        />
      ) : null}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.xs,
      paddingBottom: APP_SPACING.xxl,
    },
    stateContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: APP_SPACING.xxxl,
      gap: APP_SPACING.sm,
    },
    stateText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.textSecondary,
    },
    toolbarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
      marginBottom: APP_SPACING.md,
    },
    toolbarSummary: {
      flex: 1,
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
    },
    markAllBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 40,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    markAllBtnDisabled: {
      borderColor: colors.border,
      backgroundColor: colors.surfaceSubtle,
      opacity: 0.72,
    },
    markAllBtnText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.primary,
    },
    markAllBtnTextDisabled: {
      color: colors.textMuted,
    },
    listContainer: {
      gap: APP_SPACING.sm,
    },
    notifCard: {
      padding: APP_SPACING.md,
      borderRadius: APP_RADIUS.card,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
    },
    notifCardUnread: {
      backgroundColor: colors.softBlue,
      borderColor: colors.infoBorder,
    },
    notifRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    iconBox: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: APP_SPACING.md,
    },
    textContent: {
      flex: 1,
      paddingRight: APP_SPACING.sm,
    },
    notifTitle: {
      flexShrink: 1,
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
      marginBottom: 2,
    },
    notifMessage: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 17,
      marginBottom: 3,
    },
    notifTime: {
      fontFamily: APP_FONTS.regular,
      fontSize: 11,
      color: colors.textMuted,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    unreadDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.danger,
    },
    pushStatusBanner: {
      backgroundColor: colors.dangerSoft,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: APP_RADIUS.card,
      padding: APP_SPACING.md,
      marginBottom: APP_SPACING.md,
    },
    pushStatusHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 4,
    },
    pushStatusTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.dangerText,
    },
    pushStatusDesc: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      color: colors.inkPrimary,
      lineHeight: 17,
    },
    pushStatusActions: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 10,
    },
    pushActionPrimary: {
      backgroundColor: colors.primary,
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: APP_RADIUS.sm,
    },
    pushActionPrimaryText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.white,
    },
    pushActionSecondary: {
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: APP_RADIUS.sm,
    },
    pushActionSecondaryText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.inkPrimary,
    },
    pressed: {
      opacity: 0.78,
    },
  });

export default NotificationScreen;
