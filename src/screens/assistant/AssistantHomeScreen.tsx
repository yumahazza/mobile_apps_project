import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { useFirestoreSchedules } from '@/hooks/useFirestoreSchedules';
import { useRealtimeAttendance } from '@/hooks/useRealtimeAttendance';
import { subscribeToScheduleAttendances } from '@/services/attendanceService';
import { subscribeToScheduleLeaveRequests } from '@/services/leaveRequestService';
import {
  openPracticumSession,
  closePracticumSession,
} from '@/services/sessionControlService';
import type { LeaveRequestItem } from '@/types/leaveRequest';
import { LeaveClassificationBadge } from '@/components/LeaveClassificationBadge';
import { StatusBadge } from '@/components/StatusBadge';
import { ConfirmModal } from '@/components/ConfirmModal';
import { CustomButton } from '@/components/CustomButton';
import { BottomNavigation } from '@/components/BottomNavigation';
import { EmptyState } from '@/components/EmptyState';
import { NavigationProp } from '@/navigation/navigationTypes';
import {
  formatNextPracticumLabel,
  formatShortIndonesianDate,
  partitionHomeSchedules,
} from '@/utils/scheduleDateUtils';
import {
  APP_COLORS,
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
} from '@/constants/theme';

interface AssistantHomeScreenProps {
  navigation: NavigationProp;
}

interface BannerNotification {
  visible: boolean;
  type: 'success' | 'info';
  message: string;
}

export const AssistantHomeScreen: React.FC<AssistantHomeScreenProps> = ({
  navigation,
}) => {
  const {
    activeUser,
    activeScheduleId,
    setActiveScheduleId,
  } = useApp();
  const {
    schedules,
    loading: schedulesLoading,
    error: schedulesError,
  } = useFirestoreSchedules(activeUser.id, 'assistant');

  const {
    todayKey,
    todaySchedules,
    nextDateKey,
    nextDaySchedules,
    daysUntilNext,
  } = useMemo(() => partitionHomeSchedules(schedules), [schedules]);

  const currentTodaySchedule =
    todaySchedules.find((schedule) => schedule.id === activeScheduleId) ||
    todaySchedules[0] ||
    null;

  const fallbackSchedule = currentTodaySchedule || nextDaySchedules[0] || schedules[0];

  const [confirmModal, setConfirmModal] = useState<{
    visible: boolean;
    action: 'open' | 'close';
    scheduleId: string;
  }>({
    visible: false,
    action: 'open',
    scheduleId: '',
  });

  const [notification, setNotification] = useState<BannerNotification>({
    visible: false,
    type: 'success',
    message: '',
  });

  const [hadirCountsBySchedule, setHadirCountsBySchedule] = useState<
    Record<string, number>
  >({});

  const [leaveRequestsBySchedule, setLeaveRequestsBySchedule] = useState<
    Record<string, LeaveRequestItem[]>
  >({});

  const allScheduleIdsKey = useMemo(
    () => schedules.map((schedule) => schedule.id).join('|'),
    [schedules],
  );

  useEffect(() => {
    if (!allScheduleIdsKey) {
      return undefined;
    }

    const scheduleIds = allScheduleIdsKey.split('|').filter(Boolean);
    const unsubscribes = scheduleIds.map((scheduleId) =>
      subscribeToScheduleLeaveRequests(
        scheduleId,
        (records) => {
          setLeaveRequestsBySchedule((prev) => ({
            ...prev,
            [scheduleId]: records,
          }));
        },
        () => {
          // Abaikan error per jadwal agar ringkasan lain tetap tampil.
        },
      ),
    );

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [allScheduleIdsKey]);

  const allAssistantLeaves = useMemo(() => {
    const validScheduleIds = new Set(schedules.map((s) => s.id));
    const combined: LeaveRequestItem[] = [];
    Object.entries(leaveRequestsBySchedule).forEach(([scheduleId, items]) => {
      if (validScheduleIds.has(scheduleId)) {
        combined.push(...items);
      }
    });
    return combined.sort((a, b) => {
      if (a.status === 'MENUNGGU' && b.status !== 'MENUNGGU') return -1;
      if (a.status !== 'MENUNGGU' && b.status === 'MENUNGGU') return 1;
      const aMs = a.rawCreatedAt?.toMillis?.() ?? 0;
      const bMs = b.rawCreatedAt?.toMillis?.() ?? 0;
      return bMs - aMs;
    });
  }, [leaveRequestsBySchedule, schedules]);

  const pendingLeaveCount = useMemo(
    () => allAssistantLeaves.filter((item) => item.status === 'MENUNGGU').length,
    [allAssistantLeaves],
  );

  const visibleScheduleIdsKey = useMemo(
    () =>
      nextDaySchedules
        .map((schedule) => schedule.id)
        .join('|'),
    [nextDaySchedules],
  );

  useEffect(() => {
    if (!visibleScheduleIdsKey) {
      return undefined;
    }

    const scheduleIds = visibleScheduleIdsKey.split('|').filter(Boolean);
    const unsubscribes = scheduleIds.map((scheduleId) =>
      subscribeToScheduleAttendances(
        scheduleId,
        (records) => {
          const hadir = records.filter((item) => item.status === 'Hadir').length;
          setHadirCountsBySchedule((prev) =>
            prev[scheduleId] === hadir ? prev : { ...prev, [scheduleId]: hadir },
          );
        },
        () => {
          // Abaikan error per jadwal agar ringkasan lain tetap tampil.
        },
      ),
    );

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [visibleScheduleIdsKey]);

  const notificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }
    };
  }, []);

  const showNotification = (
    message: string,
    type: 'success' | 'info' = 'success',
  ) => {
    setNotification({ visible: true, type, message });
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
    }
    notificationTimerRef.current = setTimeout(() => {
      setNotification((prev) => ({ ...prev, visible: false }));
      notificationTimerRef.current = null;
    }, 4000);
  };

  const { stats } = useRealtimeAttendance(
    currentTodaySchedule?.id,
    currentTodaySchedule?.totalStudents ?? 0,
  );

  const targetScheduleForModal =
    schedules.find((s) => s.id === confirmModal.scheduleId) ||
    currentTodaySchedule;

  const handleOpenSessionModal = (scheduleId: string) => {
    setConfirmModal({
      visible: true,
      action: 'open',
      scheduleId,
    });
  };

  const handleCloseSessionModal = (scheduleId: string) => {
    setConfirmModal({
      visible: true,
      action: 'close',
      scheduleId,
    });
  };

  const handleConfirmAction = async () => {
    const { action, scheduleId } = confirmModal;
    const target =
      schedules.find((schedule) => schedule.id === scheduleId) ||
      currentTodaySchedule;
    try {
      if (action === 'open') {
        await openPracticumSession(scheduleId, activeUser.id);
      } else {
        await closePracticumSession(scheduleId, activeUser.id);
      }
      showNotification(
        `${target?.courseName} (${target?.className}) berhasil ${
          action === 'open' ? 'dibuka' : 'ditutup'
        }.`,
        action === 'open' ? 'success' : 'info',
      );
    } catch (error) {
      Alert.alert(
        'Gagal memperbarui sesi',
        error instanceof Error
          ? error.message
          : 'Periksa koneksi dan izin akses.',
      );
    } finally {
      setConfirmModal({ visible: false, action: 'open', scheduleId: '' });
    }
  };

  const attendancePercent = currentTodaySchedule ? stats.attendancePercentage : 0;
  const openSessions = schedules.filter(
    (schedule) => schedule.status === 'DIBUKA',
  ).length;
  const totalRegistered = currentTodaySchedule ? stats.totalRegistered : 0;
  const hadirCount = currentTodaySchedule ? stats.hadirCount : 0;
  const izinCount = currentTodaySchedule ? stats.izinCount : 0;
  const reviewIzinSummaryCount =
    pendingLeaveCount > 0
      ? pendingLeaveCount
      : allAssistantLeaves.length > 0
      ? allAssistantLeaves.length
      : izinCount;
  const leaveApprovalTargetScheduleId =
    allAssistantLeaves[0]?.scheduleId || fallbackSchedule?.id;

  const userInitials = (activeUser.name || 'A')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Top Bar Selaras dengan Layar Lain */}
        <View style={styles.topBar}>
          <Pressable
            onPress={() => navigation.navigate('Profile')}
            style={({ pressed }) => [
              styles.identityRow,
              pressed && styles.pressed,
            ]}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarInitials}>{userInitials}</Text>
            </View>
            <View style={styles.identityTextGroup}>
              <Text style={styles.userName} numberOfLines={1}>
                Halo, {activeUser.name.split(' ')[0]}
              </Text>
              <Text style={styles.userRole} numberOfLines={1}>
                Asisten Praktikum
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => navigation.navigate('Notifications')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Notifikasi"
            style={({ pressed }) => [
              styles.notifButton,
              pressed && styles.pressed,
            ]}>
            <Ionicons
              name="notifications-outline"
              size={20}
              color={APP_COLORS.inkPrimary}
            />
            <View style={styles.notifDot} />
          </Pressable>
        </View>

        {/* Banner Notifikasi Aksi */}
        {notification.visible && (
          <View
            style={[
              styles.notificationBanner,
              notification.type === 'success'
                ? styles.bannerSuccess
                : styles.bannerInfo,
            ]}>
            <Ionicons
              name={
                notification.type === 'success'
                  ? 'checkmark-circle'
                  : 'information-circle'
              }
              size={18}
              color={
                notification.type === 'success'
                  ? APP_COLORS.opened
                  : APP_COLORS.primary
              }
            />
            <Text style={styles.notificationText}>{notification.message}</Text>
            <Pressable
              onPress={() =>
                setNotification((prev) => ({ ...prev, visible: false }))
              }
              hitSlop={8}
              style={styles.closeNotification}>
              <Ionicons name="close" size={16} color={APP_COLORS.textSecondary} />
            </Pressable>
          </View>
        )}

        {/* Seksi 1: Jadwal Hari Ini */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleGroup}>
            <Text style={styles.screenTitle}>Jadwal Hari Ini</Text>
            <Text style={styles.sectionDateSub}>
              {formatShortIndonesianDate(todayKey)}
            </Text>
          </View>
          <Pressable
            onPress={() => navigation.navigate('ScheduleList')}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Buka kalender jadwal"
            style={({ pressed }) => [
              styles.calendarLinkPill,
              pressed && styles.pressed,
            ]}>
            <Ionicons
              name="calendar-outline"
              size={15}
              color={APP_COLORS.primary}
            />
            <Text style={styles.linkActionText}>Kalender</Text>
          </Pressable>
        </View>

        {schedulesLoading && (
          <View style={styles.stateBanner}>
            <Text style={styles.stateBannerText}>Memuat jadwal...</Text>
          </View>
        )}
        {!!schedulesError && (
          <View style={styles.stateBanner}>
            <Text style={styles.stateBannerText}>{schedulesError}</Text>
          </View>
        )}

        {/* Pemilih Sesi jika ada lebih dari 1 praktikum hari ini */}
        {todaySchedules.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.scheduleTabsRow}>
            {todaySchedules.map((item) => {
              const isSelected = item.id === currentTodaySchedule?.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setActiveScheduleId(item.id)}
                  style={[
                    styles.scheduleChip,
                    isSelected && styles.scheduleChipActive,
                  ]}>
                  <Text
                    style={[
                      styles.scheduleChipTitle,
                      isSelected && styles.scheduleChipTitleActive,
                    ]}
                    numberOfLines={1}>
                    {item.courseName}
                  </Text>
                  <Text
                    style={[
                      styles.scheduleChipSub,
                      isSelected && styles.scheduleChipSubActive,
                    ]}>
                    {item.className} · {item.time}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {/* Single Hero Card Sesi Hari Ini (#273287 + #D8E63C) */}
        {currentTodaySchedule ? (
          <View style={styles.heroCard}>
            <Pressable
              onPress={() => {
                setActiveScheduleId(currentTodaySchedule.id);
                navigation.navigate('SessionDetail', {
                  scheduleId: currentTodaySchedule.id,
                });
              }}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroClassPill}>
                  <Text style={styles.heroClassText}>
                    {currentTodaySchedule.className}
                  </Text>
                </View>
                <StatusBadge status={currentTodaySchedule.status} size="sm" />
              </View>

              <Text style={styles.heroCourseTitle} numberOfLines={2}>
                {currentTodaySchedule.courseName}
              </Text>

              <View style={styles.heroMetaRow}>
                <Ionicons
                  name="time-outline"
                  size={14}
                  color={APP_COLORS.heroTextMuted}
                />
                <Text style={styles.heroMetaText}>
                  {currentTodaySchedule.time} · {currentTodaySchedule.room}
                </Text>
              </View>
            </Pressable>

            <View style={styles.heroDivider} />

            {/* Progres Kehadiran Ringkas */}
            <View style={styles.progressSection}>
              <View style={styles.progressLabelRow}>
                <Text style={styles.progressLabelText}>
                  {hadirCount}/{totalRegistered} Hadir
                </Text>
                <Text style={styles.progressPercentText}>
                  {attendancePercent}%
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, Math.max(0, attendancePercent))}%`,
                    },
                  ]}
                />
              </View>
            </View>

            {/* Aksi Utama Sesi (tanpa tombol pengajuan izin) */}
            <View style={styles.heroActionRow}>
              {currentTodaySchedule.status !== 'SELESAI' ? (
                <Pressable
                  onPress={() => {
                    if (currentTodaySchedule.status === 'DIBUKA') {
                      handleCloseSessionModal(currentTodaySchedule.id);
                    } else {
                      handleOpenSessionModal(currentTodaySchedule.id);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.heroPrimaryBtn,
                    currentTodaySchedule.status === 'DIBUKA' &&
                      styles.heroDangerBtn,
                    pressed && styles.pressed,
                  ]}>
                  <Ionicons
                    name={
                      currentTodaySchedule.status === 'DIBUKA'
                        ? 'stop-circle-outline'
                        : 'play-circle-outline'
                    }
                    size={16}
                    color={
                      currentTodaySchedule.status === 'DIBUKA'
                        ? APP_COLORS.white
                        : APP_COLORS.tetsuKon
                    }
                  />
                  <Text
                    style={[
                      styles.heroPrimaryBtnText,
                      currentTodaySchedule.status === 'DIBUKA' &&
                        styles.heroDangerBtnText,
                    ]}>
                    {currentTodaySchedule.status === 'DIBUKA'
                      ? 'Tutup Sesi'
                      : 'Buka Sesi'}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() =>
                    navigation.navigate('SessionRecap', {
                      scheduleId: currentTodaySchedule.id,
                    })
                  }
                  style={({ pressed }) => [
                    styles.heroPrimaryBtn,
                    pressed && styles.pressed,
                  ]}>
                  <Ionicons
                    name="bar-chart-outline"
                    size={16}
                    color={APP_COLORS.tetsuKon}
                  />
                  <Text style={styles.heroPrimaryBtnText}>Lihat Rekap</Text>
                </Pressable>
              )}

              <Pressable
                onPress={() =>
                  navigation.navigate('StudentList', {
                    scheduleId: currentTodaySchedule.id,
                  })
                }
                style={({ pressed }) => [
                  styles.heroSecondaryBtn,
                  pressed && styles.pressed,
                ]}>
                <Ionicons
                  name="people-outline"
                  size={16}
                  color={APP_COLORS.white}
                />
                <Text style={styles.heroSecondaryBtnText}>Peserta</Text>
              </Pressable>
            </View>
          </View>
        ) : !schedulesLoading && !schedulesError ? (
          schedules.length === 0 ? (
            <EmptyState
              icon="calendar-outline"
              title="Belum Ada Jadwal"
              description="Tambahkan jadwal praktikum pertama melalui menu Jadwal."
              actionTitle="Kelola Jadwal"
              onActionPress={() => navigation.navigate('ScheduleList')}
            />
          ) : (
            <View style={styles.todayEmptyCard}>
              <View style={styles.emptyIconCircle}>
                <Ionicons
                  name="sunny-outline"
                  size={22}
                  color={APP_COLORS.primary}
                />
              </View>
              <Text style={styles.todayEmptyTitle}>
                Tidak ada praktikum hari ini
              </Text>
              <Text style={styles.todayEmptyDesc}>
                Jadwal terdekat ditampilkan di bawah. Buka kalender untuk
                mengelola seluruh jadwal.
              </Text>
            </View>
          )
        ) : null}

        {/* Ringkasan Singkat 1 Baris */}
        <View style={styles.summaryStrip}>
          <Pressable
            onPress={() => navigation.navigate('ScheduleList')}
            style={({ pressed }) => [
              styles.summaryCell,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.summaryNumber}>{schedules.length}</Text>
            <Text style={styles.summaryLabel}>Total Sesi</Text>
          </Pressable>

          <View style={styles.summaryDivider} />

          <Pressable
            onPress={() =>
              navigation.navigate(
                'SessionControl',
                fallbackSchedule ? { scheduleId: fallbackSchedule.id } : undefined,
              )
            }
            style={({ pressed }) => [
              styles.summaryCell,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.summaryNumber}>{openSessions}</Text>
            <Text style={styles.summaryLabel}>Dibuka</Text>
          </Pressable>

          <View style={styles.summaryDivider} />

          <Pressable
            onPress={() =>
              navigation.navigate(
                'LeaveApproval',
                leaveApprovalTargetScheduleId
                  ? { scheduleId: leaveApprovalTargetScheduleId }
                  : undefined,
              )
            }
            style={({ pressed }) => [
              styles.summaryCell,
              pressed && styles.pressed,
            ]}>
            <Text
              style={[
                styles.summaryNumber,
                pendingLeaveCount > 0 && { color: APP_COLORS.warning },
              ]}>
              {reviewIzinSummaryCount}
            </Text>
            <Text style={styles.summaryLabel}>Review Izin</Text>
          </Pressable>
        </View>

        {/* Pratinjau Pengajuan Izin & AI Klasifikasi */}
        {allAssistantLeaves.length > 0 && (
          <View style={styles.leavePreviewSection}>
            <View style={styles.leavePreviewHeader}>
              <View style={styles.leavePreviewTitleRow}>
                <Text style={styles.sectionHeading}>Pengajuan Izin</Text>
                <View style={styles.aiBadgePill}>
                  <Ionicons
                    name="sparkles"
                    size={11}
                    color={APP_COLORS.primary}
                  />
                  <Text style={styles.aiBadgePillText}>AI Klasifikasi</Text>
                </View>
              </View>
              <Pressable
                onPress={() =>
                  navigation.navigate(
                    'LeaveApproval',
                    leaveApprovalTargetScheduleId
                      ? { scheduleId: leaveApprovalTargetScheduleId }
                      : undefined,
                  )
                }
                style={({ pressed }) => pressed && styles.pressed}>
                <Text style={styles.linkActionText}>Lihat Semua</Text>
              </Pressable>
            </View>

            <View style={styles.leavePreviewList}>
              {allAssistantLeaves.slice(0, 2).map((leave) => {
                const matchedSchedule = schedules.find(
                  (s) => s.id === leave.scheduleId,
                );
                const courseLabel =
                  matchedSchedule?.courseName || leave.courseName || 'Praktikum';
                const classLabel =
                  matchedSchedule?.className || leave.className || '';

                return (
                  <Pressable
                    key={leave.id}
                    onPress={() => {
                      setActiveScheduleId(leave.scheduleId);
                      navigation.navigate('LeaveApproval', {
                        scheduleId: leave.scheduleId,
                      });
                    }}
                    style={({ pressed }) => [
                      styles.leavePreviewCard,
                      pressed && styles.pressed,
                    ]}>
                    <View style={styles.leavePreviewCardTop}>
                      <View style={styles.scheduleTitleCol}>
                        <Text
                          style={styles.leavePreviewStudent}
                          numberOfLines={1}>
                          {leave.studentName}
                        </Text>
                        <Text style={styles.scheduleMeta} numberOfLines={1}>
                          {courseLabel}
                          {classLabel ? ` · ${classLabel}` : ''}
                        </Text>
                      </View>
                      <StatusBadge status={leave.status} size="sm" />
                    </View>

                    <Text style={styles.leavePreviewReason} numberOfLines={1}>
                      “{leave.reason}”
                    </Text>

                    <View style={styles.leavePreviewBadgeRow}>
                      <LeaveClassificationBadge
                        classification={leave.aiClassification}
                        aiStatus={leave.aiStatus}
                        urgency={leave.aiUrgency}
                        size="sm"
                      />
                      <Ionicons
                        name="chevron-forward"
                        size={15}
                        color={APP_COLORS.textMuted}
                      />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View style={styles.sectionDivider} />

        {/* Seksi 2: Tepat Hari Praktikum Terdekat Berikutnya */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionHeading}>Jadwal Berikutnya</Text>
          {nextDateKey ? (
            <View style={styles.nextDateBadge}>
              <Text style={styles.nextDateBadgeText}>
                {formatNextPracticumLabel(nextDateKey, daysUntilNext)}
              </Text>
            </View>
          ) : null}
        </View>

        {!schedulesLoading && !schedulesError && nextDaySchedules.length === 0 ? (
          <View style={styles.nextEmptyCard}>
            <Text style={styles.nextEmptyTitle}>
              Belum ada praktikum berikutnya
            </Text>
            <Text style={styles.nextEmptyDesc}>
              Gunakan kalender jadwal untuk melihat atau menambahkan sesi baru.
            </Text>
            <CustomButton
              title="Buka Kalender Jadwal"
              variant="secondary"
              size="sm"
              fullWidth={false}
              leftIcon={
                <Ionicons
                  name="calendar-outline"
                  size={15}
                  color={APP_COLORS.tetsuKon}
                />
              }
              onPress={() => navigation.navigate('ScheduleList')}
            />
          </View>
        ) : (
          <View style={styles.scheduleList}>
            {nextDaySchedules.map((item, idx) => {
              const itemHadir = hadirCountsBySchedule[item.id] ?? 0;
              const itemTotal = item.totalStudents || 0;

              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    setActiveScheduleId(item.id);
                    navigation.navigate('SessionDetail', {
                      scheduleId: item.id,
                    });
                  }}
                  style={({ pressed }) => [
                    styles.scheduleCard,
                    idx % 2 === 1 && styles.scheduleCardTint,
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.scheduleCardTop}>
                    <View style={styles.scheduleTitleCol}>
                      <Text style={styles.scheduleCourseName} numberOfLines={1}>
                        {item.courseName}
                      </Text>
                      <Text style={styles.scheduleMeta} numberOfLines={1}>
                        {item.className} · {item.room}
                      </Text>
                    </View>
                    <StatusBadge status={item.status} size="sm" />
                  </View>

                  <View style={styles.scheduleCardFooter}>
                    <View style={styles.metaChip}>
                      <Ionicons
                        name="people-outline"
                        size={13}
                        color={APP_COLORS.inkPrimary}
                      />
                      <Text style={styles.metaChipText}>
                        {itemHadir}/{itemTotal} Hadir
                      </Text>
                    </View>

                    <View style={styles.footerRightGroup}>
                      <View style={styles.timePill}>
                        <Text style={styles.timePillText}>{item.time}</Text>
                      </View>
                      <View style={styles.cardArrowCircle}>
                        <Ionicons
                          name="arrow-forward"
                          size={14}
                          color={APP_COLORS.inkPrimary}
                        />
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Confirmation Modal */}
      <ConfirmModal
        visible={confirmModal.visible}
        title={confirmModal.action === 'open' ? 'Buka Sesi?' : 'Tutup Sesi?'}
        subtitle={
          confirmModal.action === 'open'
            ? 'Praktikan dapat langsung melakukan presensi.'
            : 'Presensi akan ditutup setelah sesi berakhir.'
        }
        details={{
          courseName: targetScheduleForModal?.courseName,
          className: targetScheduleForModal?.className,
          time: targetScheduleForModal?.time,
          room: targetScheduleForModal?.room,
        }}
        confirmText={confirmModal.action === 'open' ? 'Ya, Buka' : 'Tutup Sesi'}
        cancelText="Batal"
        confirmVariant={confirmModal.action === 'open' ? 'primary' : 'danger'}
        onConfirm={handleConfirmAction}
        onCancel={() =>
          setConfirmModal({ visible: false, action: 'open', scheduleId: '' })
        }
      />

      <BottomNavigation
        role="assistant"
        activeTab="AssistantHome"
        onTabChange={(tabKey) => navigation.navigate(tabKey)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: APP_COLORS.background,
  },
  scrollContent: {
    paddingHorizontal: APP_SPACING.lg,
    paddingTop: APP_SPACING.sm,
    paddingBottom: APP_SPACING.xxl,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: APP_SPACING.lg,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: APP_SPACING.sm,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: APP_COLORS.nordicBreeze,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: APP_SPACING.md,
  },
  avatarInitials: {
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
    color: APP_COLORS.tetsuKon,
  },
  identityTextGroup: {
    flex: 1,
  },
  userName: {
    fontFamily: APP_FONTS.bold,
    fontSize: 16,
    lineHeight: 22,
    color: APP_COLORS.inkPrimary,
  },
  userRole: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    lineHeight: 16,
    color: APP_COLORS.textSecondary,
  },
  notifButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: APP_COLORS.white,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifDot: {
    position: 'absolute',
    top: 11,
    right: 11,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: APP_COLORS.danger,
    borderWidth: 1.5,
    borderColor: APP_COLORS.white,
  },
  notificationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: APP_SPACING.md,
    borderRadius: APP_RADIUS.md,
    marginBottom: APP_SPACING.md,
    borderWidth: 1,
  },
  bannerSuccess: {
    backgroundColor: APP_COLORS.openedSoft,
    borderColor: APP_COLORS.openedBorder,
  },
  bannerInfo: {
    backgroundColor: APP_COLORS.softBlue,
    borderColor: APP_COLORS.infoBorder,
  },
  notificationText: {
    flex: 1,
    fontFamily: APP_FONTS.medium,
    fontSize: 13,
    color: APP_COLORS.inkPrimary,
    marginLeft: APP_SPACING.sm,
  },
  closeNotification: {
    padding: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
    marginBottom: APP_SPACING.md,
  },
  sectionTitleGroup: {
    flex: 1,
  },
  screenTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 22,
    lineHeight: 28,
    color: APP_COLORS.inkPrimary,
    letterSpacing: -0.3,
  },
  sectionDateSub: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
    marginTop: 2,
  },
  sectionHeading: {
    fontFamily: APP_FONTS.bold,
    fontSize: 17,
    lineHeight: 22,
    color: APP_COLORS.inkPrimary,
  },
  calendarLinkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: APP_RADIUS.pill,
    backgroundColor: APP_COLORS.white,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  linkActionText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 12,
    color: APP_COLORS.primary,
  },
  nextDateBadge: {
    backgroundColor: APP_COLORS.softBlue,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: APP_RADIUS.pill,
  },
  nextDateBadgeText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 11,
    color: APP_COLORS.primary,
  },
  scheduleTabsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: APP_SPACING.md,
  },
  scheduleChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: APP_RADIUS.card,
    backgroundColor: APP_COLORS.white,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    minWidth: 148,
  },
  scheduleChipActive: {
    backgroundColor: APP_COLORS.primary,
    borderColor: APP_COLORS.primary,
  },
  scheduleChipTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
    color: APP_COLORS.inkPrimary,
  },
  scheduleChipTitleActive: {
    color: APP_COLORS.white,
  },
  scheduleChipSub: {
    fontFamily: APP_FONTS.medium,
    fontSize: 11,
    color: APP_COLORS.textSecondary,
    marginTop: 2,
  },
  scheduleChipSubActive: {
    color: APP_COLORS.nordicBreeze,
  },
  heroCard: {
    backgroundColor: APP_COLORS.intergalactic,
    borderRadius: APP_RADIUS.hero,
    padding: APP_SPACING.xl,
    marginBottom: APP_SPACING.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: APP_SPACING.md,
  },
  heroClassPill: {
    backgroundColor: APP_COLORS.heroSurfaceSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: APP_RADIUS.pill,
  },
  heroClassText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 12,
    color: APP_COLORS.white,
  },
  heroCourseTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 20,
    lineHeight: 26,
    color: APP_COLORS.durantaYellow,
    marginBottom: 6,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroMetaText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    color: APP_COLORS.heroTextMuted,
    flex: 1,
  },
  heroDivider: {
    height: 1,
    backgroundColor: APP_COLORS.heroBorderSoft,
    marginVertical: APP_SPACING.md,
  },
  progressSection: {
    marginBottom: APP_SPACING.md,
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabelText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 12,
    color: APP_COLORS.white,
  },
  progressPercentText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
    color: APP_COLORS.durantaYellow,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: APP_COLORS.heroBorderSoft,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: APP_COLORS.durantaYellow,
  },
  heroActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  heroPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: APP_COLORS.durantaYellow,
    borderRadius: APP_RADIUS.md,
    minHeight: 46,
    paddingHorizontal: 14,
  },
  heroDangerBtn: {
    backgroundColor: APP_COLORS.danger,
  },
  heroPrimaryBtnText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
    color: APP_COLORS.tetsuKon,
  },
  heroDangerBtnText: {
    color: APP_COLORS.white,
  },
  heroSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: APP_COLORS.heroSurfaceSoft,
    borderWidth: 1,
    borderColor: APP_COLORS.heroBorderSoft,
    borderRadius: APP_RADIUS.md,
    minHeight: 46,
    paddingHorizontal: 14,
  },
  heroSecondaryBtnText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 13,
    color: APP_COLORS.white,
  },
  todayEmptyCard: {
    backgroundColor: APP_COLORS.white,
    borderRadius: APP_RADIUS.card,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    padding: APP_SPACING.xl,
    alignItems: 'center',
    marginBottom: APP_SPACING.md,
  },
  emptyIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: APP_COLORS.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: APP_SPACING.sm,
  },
  todayEmptyTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
    color: APP_COLORS.inkPrimary,
    textAlign: 'center',
    marginBottom: 4,
  },
  todayEmptyDesc: {
    fontFamily: APP_FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: APP_COLORS.textSecondary,
    textAlign: 'center',
  },
  nextEmptyCard: {
    backgroundColor: APP_COLORS.white,
    borderRadius: APP_RADIUS.card,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    padding: APP_SPACING.lg,
    alignItems: 'center',
    gap: APP_SPACING.sm,
  },
  nextEmptyTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
    color: APP_COLORS.inkPrimary,
    textAlign: 'center',
  },
  nextEmptyDesc: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    lineHeight: 18,
    color: APP_COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 4,
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: APP_COLORS.white,
    borderRadius: APP_RADIUS.card,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    paddingVertical: APP_SPACING.md,
  },
  summaryCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingVertical: 2,
  },
  summaryDivider: {
    width: 1,
    height: 28,
    backgroundColor: APP_COLORS.divider,
  },
  summaryNumber: {
    fontFamily: APP_FONTS.bold,
    fontSize: 18,
    color: APP_COLORS.inkPrimary,
  },
  summaryLabel: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
    marginTop: 2,
  },
  leavePreviewSection: {
    marginTop: APP_SPACING.lg,
  },
  leavePreviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
    marginBottom: APP_SPACING.sm,
  },
  leavePreviewTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  aiBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: APP_COLORS.softBlue,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: APP_RADIUS.pill,
  },
  aiBadgePillText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 11,
    color: APP_COLORS.primary,
  },
  leavePreviewList: {
    gap: APP_SPACING.sm,
  },
  leavePreviewCard: {
    backgroundColor: APP_COLORS.white,
    borderRadius: APP_RADIUS.card,
    padding: APP_SPACING.md,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  leavePreviewCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
    marginBottom: 4,
  },
  leavePreviewStudent: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
    color: APP_COLORS.inkPrimary,
  },
  leavePreviewReason: {
    fontFamily: APP_FONTS.regular,
    fontSize: 13,
    color: APP_COLORS.textSecondary,
    marginBottom: APP_SPACING.sm,
  },
  leavePreviewBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: APP_COLORS.border,
    marginVertical: APP_SPACING.lg,
  },
  stateBanner: {
    padding: APP_SPACING.md,
    backgroundColor: APP_COLORS.white,
    borderRadius: APP_RADIUS.md,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    marginBottom: APP_SPACING.md,
  },
  stateBannerText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 13,
    color: APP_COLORS.textSecondary,
  },
  scheduleList: {
    gap: APP_SPACING.sm,
  },
  scheduleCard: {
    backgroundColor: APP_COLORS.white,
    borderRadius: APP_RADIUS.card,
    padding: APP_SPACING.lg,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  scheduleCardTint: {
    backgroundColor: APP_COLORS.nordicBreeze,
    borderColor: APP_COLORS.nordicBreeze,
  },
  scheduleCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
    marginBottom: APP_SPACING.sm,
  },
  scheduleTitleCol: {
    flex: 1,
  },
  scheduleCourseName: {
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
    color: APP_COLORS.inkPrimary,
    marginBottom: 2,
  },
  scheduleMeta: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
  },
  scheduleCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaChipText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
  },
  footerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timePill: {
    backgroundColor: APP_COLORS.white,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: APP_RADIUS.pill,
  },
  timePillText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 11,
    color: APP_COLORS.inkPrimary,
  },
  cardArrowCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: APP_COLORS.white,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});

export default AssistantHomeScreen;
