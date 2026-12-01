import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Modal,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useFirestoreSchedules } from '@/hooks/useFirestoreSchedules';
import { useStudentLeaveForSchedule } from '@/hooks/useRealtimeLeaveRequests';
import { useStudentFeedback } from '@/hooks/useRealtimeFeedback';
import { useHasUnreadNotifications } from '@/hooks/useNotificationsFeed';
import { useStudentFines } from '@/hooks/useStudentFines';
import { formatIdrCurrency } from '@/services/paymentUiCore';
import {
  subscribeToStudentAttendanceForSchedule,
} from '@/services/attendanceService';
import type { AttendanceRecordItem } from '@/types/attendance';
import { FeedbackSection } from '@/components/FeedbackSection';
import { StatusBadge } from '@/components/StatusBadge';
import { CustomButton } from '@/components/CustomButton';
import { BottomNavigation } from '@/components/BottomNavigation';
import { EmptyState } from '@/components/EmptyState';
import { CalendarOutlineIcon } from '@/components/CalendarOutlineIcon';
import { RetroCanvasBackground } from '@/components/RetroCanvasBackground';
import { NavigationProp } from '@/navigation/navigationTypes';
import {
  formatNextPracticumLabel,
  formatShortIndonesianDate,
  partitionHomeSchedules,
} from '@/utils/scheduleDateUtils';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  APP_SHADOWS,
  getRetroShadow,
  type ThemeColors,
} from '@/constants/theme';

interface StudentHomeScreenProps {
  navigation: NavigationProp;
}

export const StudentHomeScreen: React.FC<StudentHomeScreenProps> = ({
  navigation,
}) => {
  const {
    activeUser,
    activeScheduleId,
    setActiveScheduleId,
  } = useApp();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { schedules, loading: schedulesLoading, error: schedulesError } =
    useFirestoreSchedules(activeUser.id, 'student');
  const hasUnreadNotifications = useHasUnreadNotifications();
  const { summary: finesSummary } = useStudentFines(activeUser?.id);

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

  const attendanceSubKey =
    currentTodaySchedule?.id && activeUser?.id
      ? `${currentTodaySchedule.id}_${activeUser.id}`
      : '';
  const [attendanceState, setAttendanceState] = useState<{
    key: string;
    record: AttendanceRecordItem | null;
  }>({ key: '', record: null });

  useEffect(() => {
    if (!attendanceSubKey || !currentTodaySchedule?.id || !activeUser?.id) {
      return undefined;
    }
    const activeKey = attendanceSubKey;
    const unsubscribe = subscribeToStudentAttendanceForSchedule(
      currentTodaySchedule.id,
      activeUser.id,
      (record) => setAttendanceState({ key: activeKey, record }),
      (err) => console.warn('Attendance listener error:', err),
    );
    return () => {
      unsubscribe();
    };
  }, [attendanceSubKey, currentTodaySchedule?.id, activeUser?.id]);

  const { leaveRequest: todayLeaveRequest } = useStudentLeaveForSchedule(
    currentTodaySchedule?.id,
    activeUser?.id,
  );

  const { feedback: todayFeedback } = useStudentFeedback(
    currentTodaySchedule?.id,
    activeUser?.id,
  );

  const [feedbackPopupVisible, setFeedbackPopupVisible] = useState(false);

  const [feedbackModal, setFeedbackModal] = useState<{
    visible: boolean;
    success: boolean;
    message: string;
    timestamp?: string;
  }>({
    visible: false,
    success: false,
    message: '',
  });

  const studentRecord =
    attendanceSubKey && attendanceState.key === attendanceSubKey
      ? attendanceState.record
      : null;

  const isPresent = studentRecord?.status === 'Hadir';
  const isExcused = studentRecord?.status === 'Izin';
  const isSessionOpen = currentTodaySchedule?.status === 'DIBUKA';

  const canShowLeaveButton =
    Boolean(currentTodaySchedule) &&
    !isPresent &&
    (Boolean(todayLeaveRequest) || currentTodaySchedule?.status !== 'SELESAI');

  const leaveButtonLabel = todayLeaveRequest
    ? todayLeaveRequest.status === 'DITERIMA'
      ? 'Izin Diterima (Lihat Detail)'
      : todayLeaveRequest.status === 'DITOLAK'
      ? 'Izin Ditolak (Lihat Detail)'
      : 'Izin Menunggu Review'
    : 'Ajukan Izin';

  const userInitials = (activeUser.name || 'M')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const handleAttendancePress = () => {
    if (!currentTodaySchedule) return;
    setActiveScheduleId(currentTodaySchedule.id);
    navigation.navigate('StudentAttendance', {
      scheduleId: currentTodaySchedule.id,
    });
  };

  const handleLeavePress = () => {
    if (!currentTodaySchedule) return;
    setActiveScheduleId(currentTodaySchedule.id);
    navigation.navigate('LeaveRequest', {
      scheduleId: currentTodaySchedule.id,
    });
  };

  const renderTopBar = () => (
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
            Praktikan · NIM {activeUser.nim || '-'}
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
          color={colors.inkPrimary}
        />
        {hasUnreadNotifications ? <View style={styles.notifDot} /> : null}
      </Pressable>
    </View>
  );

  if (schedulesLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <RetroCanvasBackground />
        <StatusBar style="dark" />
        <View style={styles.loadingScreen}>
          {renderTopBar()}
          <View style={styles.centeredState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.emptyTitle}>Memuat jadwal...</Text>
          </View>
        </View>
        <BottomNavigation
          role="student"
          activeTab="StudentHome"
          onTabChange={(tabKey) => navigation.navigate(tabKey)}
        />
      </SafeAreaView>
    );
  }

  if (schedulesError || schedules.length === 0) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <RetroCanvasBackground />
        <StatusBar style="dark" />
        <View style={styles.loadingScreen}>
          {renderTopBar()}
          <View style={styles.centeredState}>
            <EmptyState
              icon="calendar-outline"
              title={
                schedulesError
                  ? 'Jadwal Belum Tersedia'
                  : 'Belum Ada Jadwal'
              }
              description={
                schedulesError ||
                'Akun Anda belum didaftarkan ke jadwal praktikum.'
              }
            />
          </View>
        </View>
        <BottomNavigation
          role="student"
          activeTab="StudentHome"
          onTabChange={(tabKey) => navigation.navigate(tabKey)}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <RetroCanvasBackground />
      <StatusBar style="dark" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {renderTopBar()}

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
            <CalendarOutlineIcon size={20} color={colors.inkPrimary} />
          </Pressable>
        </View>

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

        {currentTodaySchedule ? (
          <>
            {/* Single Hero Card Sesi Hari Ini (#273287 + #D8E63C) */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroClassPill}>
                  <Text style={styles.heroClassText}>
                    {currentTodaySchedule.className}
                  </Text>
                </View>
                <StatusBadge status={currentTodaySchedule.status} size="sm" />
              </View>

              <Pressable
                onPress={() => {
                  setActiveScheduleId(currentTodaySchedule.id);
                  navigation.navigate('SessionDetail', {
                    scheduleId: currentTodaySchedule.id,
                  });
                }}>
                <Text style={styles.heroCourseTitle} numberOfLines={2}>
                  {currentTodaySchedule.courseName}
                </Text>

                <View style={styles.heroMetaRow}>
                  <Ionicons
                    name="time-outline"
                    size={14}
                    color={colors.heroTextMuted}
                  />
                  <Text style={styles.heroMetaText}>
                    {currentTodaySchedule.time} · {currentTodaySchedule.room}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.heroDivider} />

              {/* Kolom Aksi Terpadu: Presensi Sekarang + Pengajuan Izin (tanpa card tambahan) */}
              <View style={styles.heroActionColumn}>
                {isPresent ? (
                  <View style={styles.statusBoxPresent}>
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={colors.opened}
                    />
                    <Text style={styles.statusBoxPresentText}>
                      Hadir · {studentRecord?.timestamp}
                    </Text>
                  </View>
                ) : isExcused ? (
                  <View style={styles.statusBoxExcused}>
                    <Ionicons
                      name="document-text"
                      size={18}
                      color={colors.warning}
                    />
                    <Text style={styles.statusBoxExcusedText}>
                      Izin Disetujui · {studentRecord?.date}
                    </Text>
                  </View>
                ) : isSessionOpen ? (
                  <CustomButton
                    title="Presensi Sekarang"
                    variant="accent"
                    size="md"
                    leftIcon={
                      <Ionicons
                        name="checkmark-circle-outline"
                        size={18}
                        color={colors.accentInk}
                      />
                    }
                    onPress={handleAttendancePress}
                  />
                ) : (
                  <View style={styles.heroDisabledPill}>
                    <Ionicons
                      name="lock-closed-outline"
                      size={15}
                      color={colors.heroTextMuted}
                    />
                    <Text style={styles.heroDisabledText}>
                      {currentTodaySchedule.status === 'BELUM_DIBUKA'
                        ? 'Sesi belum dibuka asisten'
                        : 'Sesi presensi telah ditutup'}
                    </Text>
                  </View>
                )}

                {canShowLeaveButton && (
                  <Pressable
                    onPress={handleLeavePress}
                    accessibilityRole="button"
                    accessibilityLabel={leaveButtonLabel}
                    style={({ pressed }) => [
                      styles.heroLeaveBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Ionicons
                      name="document-text-outline"
                      size={17}
                      color={colors.white}
                    />
                    <Text style={styles.heroLeaveBtnText}>
                      {leaveButtonLabel}
                    </Text>
                  </Pressable>
                )}

                {currentTodaySchedule.status === 'SELESAI' &&
                  (todayFeedback ? (
                    <Pressable
                      onPress={() => setFeedbackPopupVisible(true)}
                      accessibilityRole="button"
                      accessibilityLabel="Lihat Pesan & Kesan"
                      style={({ pressed }) => [
                        styles.heroLeaveBtn,
                        pressed && styles.pressed,
                      ]}>
                      <Ionicons
                        name="checkmark-done-outline"
                        size={17}
                        color={colors.durantaYellow}
                      />
                      <Text style={styles.heroLeaveBtnText}>
                        Lihat Pesan & Kesan
                      </Text>
                    </Pressable>
                  ) : (
                    <CustomButton
                      title="Pesan & Kesan"
                      variant="accent"
                      size="md"
                      leftIcon={
                        <Ionicons
                          name="chatbubbles-outline"
                          size={17}
                          color={colors.accentInk}
                        />
                      }
                      onPress={() => setFeedbackPopupVisible(true)}
                    />
                  ))}
              </View>
            </View>
          </>
        ) : (
          <View style={styles.todayEmptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons
                name="sunny-outline"
                size={22}
                color={colors.primary}
              />
            </View>
            <Text style={styles.todayEmptyTitle}>
              Tidak ada praktikum hari ini
            </Text>
            <Text style={styles.todayEmptyDesc}>
              Jadwal terdekat ditampilkan di bawah. Buka kalender untuk melihat
              seluruh jadwal praktikum.
            </Text>
          </View>
        )}

        {finesSummary.unpaidCount > 0 ? (
          <Pressable
            onPress={() => navigation.navigate('FineList')}
            accessibilityRole="button"
            accessibilityLabel="Lihat tagihan denda belum dibayar"
            style={({ pressed }) => [
              styles.unpaidFineBanner,
              pressed && styles.pressed,
            ]}>
            <View style={styles.unpaidFineIconBox}>
              <Ionicons
                name="receipt-outline"
                size={18}
                color={colors.notOpened}
              />
            </View>
            <View style={styles.unpaidFineTextCol}>
              <Text style={styles.unpaidFineTitle}>
                {finesSummary.unpaidCount} Tagihan Denda Aktif
              </Text>
              <Text style={styles.unpaidFineSub} numberOfLines={1}>
                Total {formatIdrCurrency(finesSummary.totalUnpaidAmount)} · Ketuk untuk bayar
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.notOpened}
            />
          </Pressable>
        ) : null}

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

        {nextDaySchedules.length === 0 ? (
          <View style={styles.nextEmptyCard}>
            <Text style={styles.nextEmptyTitle}>
              Belum ada praktikum berikutnya
            </Text>
            <Text style={styles.nextEmptyDesc}>
              Periksa menu Jadwal untuk melihat kalender praktikum secara lengkap.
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
                  color={colors.inkPrimary}
                />
              }
              onPress={() => navigation.navigate('ScheduleList')}
            />
          </View>
        ) : (
          <View style={styles.scheduleList}>
            {nextDaySchedules.map((item, idx) => (
              <Pressable
                key={item.id}
                onPress={() => {
                  setActiveScheduleId(item.id);
                  navigation.navigate('SessionDetail', { scheduleId: item.id });
                }}
                style={({ pressed }) => [
                  styles.scheduleCard,
                  idx % 2 === 1 && styles.scheduleCardTint,
                  pressed && styles.pressed,
                ]}>
                <View style={styles.scheduleRowTop}>
                  <View style={styles.courseInfoCol}>
                    <Text style={styles.courseNameText} numberOfLines={1}>
                      {item.courseName}
                    </Text>
                    <Text style={styles.courseMetaText} numberOfLines={1}>
                      {item.className} · {item.room}
                    </Text>
                  </View>
                  <StatusBadge status={item.status} size="sm" />
                </View>

                <View style={styles.scheduleFooter}>
                  <Text style={styles.tapHint}>Ketuk untuk detail</Text>
                  <View style={styles.footerRightGroup}>
                    <View style={styles.timePill}>
                      <Text style={styles.timePillText}>{item.time}</Text>
                    </View>
                    <View style={styles.cardArrowCircle}>
                      <Ionicons
                        name="arrow-forward"
                        size={14}
                        color={colors.inkPrimary}
                      />
                    </View>
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Pop-up Pesan & Kesan di Tengah Layar */}
      {currentTodaySchedule ? (
        <Modal
          visible={feedbackPopupVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setFeedbackPopupVisible(false)}>
          <KeyboardAvoidingView
            style={styles.feedbackPopupOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <Pressable
              style={styles.feedbackPopupBackdrop}
              onPress={() => setFeedbackPopupVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Tutup pop-up pesan dan kesan"
            />
            <View style={styles.feedbackPopupContainer}>
              <FeedbackSection
                scheduleId={currentTodaySchedule.id}
                isSessionFinished={currentTodaySchedule.status === 'SELESAI'}
                studentId={activeUser.id}
                studentName={activeUser.name}
                onClose={() => setFeedbackPopupVisible(false)}
              />
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}

      {/* Feedback Modal Presensi */}
      <Modal
        visible={feedbackModal.visible}
        transparent
        animationType="fade"
        onRequestClose={() =>
          setFeedbackModal((prev) => ({ ...prev, visible: false }))
        }>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, APP_SHADOWS.modal]}>
            <View
              style={[
                styles.feedbackIconBox,
                feedbackModal.success
                  ? styles.feedbackSuccessBox
                  : styles.feedbackErrorBox,
              ]}>
              <Ionicons
                name={feedbackModal.success ? 'checkmark-circle' : 'alert-circle'}
                size={36}
                color={
                  feedbackModal.success ? colors.opened : colors.danger
                }
              />
            </View>
            <Text style={styles.modalFeedbackTitle}>
              {feedbackModal.success ? 'Presensi Berhasil' : 'Presensi Gagal'}
            </Text>
            <Text style={styles.modalFeedbackMessage}>
              {feedbackModal.message}
            </Text>
            {feedbackModal.timestamp ? (
              <View style={styles.modalTimeBox}>
                <Ionicons name="time-outline" size={15} color={colors.primary} />
                <Text style={styles.modalTimeText}>
                  {feedbackModal.timestamp}
                </Text>
              </View>
            ) : null}
            <CustomButton
              title="Tutup"
              variant="primary"
              size="md"
              onPress={() =>
                setFeedbackModal((prev) => ({ ...prev, visible: false }))
              }
            />
          </View>
        </View>
      </Modal>

      <BottomNavigation
        role="student"
        activeTab="StudentHome"
        onTabChange={(tabKey) => navigation.navigate(tabKey)}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    loadingScreen: {
      flex: 1,
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.sm,
    },
    centeredState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: APP_SPACING.md,
    },
    emptyTitle: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 15,
      color: colors.inkPrimary,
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
      backgroundColor: colors.secondaryAccent,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: APP_SPACING.md,
    },
    avatarInitials: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.secondaryAccentInk,
    },
    identityTextGroup: {
      flex: 1,
    },
    userName: {
      fontFamily: APP_FONTS.bold,
      fontSize: 16,
      lineHeight: 22,
      color: colors.inkPrimary,
    },
    userRole: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      lineHeight: 16,
      color: colors.textSecondary,
    },
    notifButton: {
      width: 44,
      height: 44,
      borderRadius: APP_RADIUS.hero,
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    notifDot: {
      position: 'absolute',
      top: 11,
      right: 11,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.danger,
      borderWidth: 1.5,
      borderColor: colors.white,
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
      fontFamily: APP_FONTS.extraBold,
      fontSize: 22,
      lineHeight: 28,
      color: colors.inkPrimary,
      letterSpacing: -0.3,
    },
    sectionDateSub: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 2,
    },
    sectionHeading: {
      fontFamily: APP_FONTS.extraBold,
      fontSize: 17,
      lineHeight: 22,
      color: colors.inkPrimary,
    },
    calendarLinkPill: {
      width: 44,
      height: 44,
      borderRadius: APP_RADIUS.hero,
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    linkActionText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.primary,
    },
    nextDateBadge: {
      backgroundColor: colors.accentAlt,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: APP_RADIUS.pill,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    nextDateBadgeText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 10,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.accentAltInk,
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
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      minWidth: 148,
    },
    scheduleChipActive: {
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    scheduleChipTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    scheduleChipTitleActive: {
      color: colors.white,
    },
    scheduleChipSub: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 10,
      color: colors.textSecondary,
      marginTop: 2,
    },
    scheduleChipSubActive: {
      color: colors.nordicBreeze,
    },
    heroCard: {
      backgroundColor: colors.heroBg,
      borderRadius: APP_RADIUS.hero,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      padding: APP_SPACING.xl,
      marginBottom: APP_SPACING.md,
      ...getRetroShadow(colors.inkPrimary, 4),
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: APP_SPACING.md,
    },
    heroClassPill: {
      backgroundColor: colors.heroSurfaceSoft,
      borderWidth: 1,
      borderColor: colors.heroBorderSoft,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: APP_RADIUS.pill,
    },
    heroClassText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 11,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.white,
    },
    heroCourseTitle: {
      fontFamily: APP_FONTS.extraBold,
      fontSize: 21,
      lineHeight: 27,
      color: colors.accent,
      marginBottom: 6,
    },
    heroMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    heroMetaText: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      color: colors.heroTextMuted,
      flex: 1,
    },
    heroDivider: {
      borderBottomWidth: 1.5,
      borderStyle: 'dashed',
      borderBottomColor: colors.heroBorderSoft,
      marginVertical: APP_SPACING.md,
    },
    heroActionColumn: {
      gap: 10,
    },
    heroLeaveBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 46,
      paddingHorizontal: APP_SPACING.md,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.heroSurfaceSoft,
      borderWidth: 1,
      borderColor: colors.heroBorderSoft,
    },
    heroLeaveBtnText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.white,
    },
    statusBoxPresent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.openedSoft,
      borderRadius: APP_RADIUS.md,
      minHeight: 46,
      paddingHorizontal: APP_SPACING.md,
    },
    statusBoxPresentText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.opened,
    },
    statusBoxExcused: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.warningBg,
      borderRadius: APP_RADIUS.md,
      minHeight: 46,
      paddingHorizontal: APP_SPACING.md,
    },
    statusBoxExcusedText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.warning,
    },
    heroDisabledPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.heroSurfaceSoft,
      borderRadius: APP_RADIUS.md,
      minHeight: 46,
      paddingHorizontal: APP_SPACING.md,
    },
    heroDisabledText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.heroTextMuted,
    },
    todayEmptyCard: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      padding: APP_SPACING.xl,
      alignItems: 'center',
      ...getRetroShadow(colors.inkPrimary, 3),
    },
    emptyIconCircle: {
      width: 44,
      height: 44,
      borderRadius: APP_RADIUS.hero,
      backgroundColor: colors.softBlue,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: APP_SPACING.sm,
    },
    todayEmptyTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.inkPrimary,
      textAlign: 'center',
      marginBottom: 4,
    },
    todayEmptyDesc: {
      fontFamily: APP_FONTS.regular,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    nextEmptyCard: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      padding: APP_SPACING.lg,
      alignItems: 'center',
      gap: APP_SPACING.sm,
      ...getRetroShadow(colors.inkPrimary, 3),
    },
    nextEmptyTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
      textAlign: 'center',
    },
    nextEmptyDesc: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: 4,
    },
    sectionDivider: {
      borderBottomWidth: 1.5,
      borderStyle: 'dashed',
      borderBottomColor: colors.border,
      marginVertical: APP_SPACING.lg,
    },
    scheduleList: {
      gap: APP_SPACING.md,
    },
    scheduleCard: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      padding: APP_SPACING.lg,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 3),
    },
    scheduleCardTint: {
      backgroundColor: colors.nordicBreeze,
      borderColor: colors.inkPrimary,
    },
    scheduleRowTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
      marginBottom: APP_SPACING.sm,
    },
    courseInfoCol: {
      flex: 1,
    },
    courseNameText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.inkPrimary,
      marginBottom: 2,
    },
    courseMetaText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
    },
    scheduleFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    tapHint: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      color: colors.textMuted,
    },
    footerRightGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    timePill: {
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: APP_RADIUS.pill,
    },
    timePillText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 10,
      color: colors.inkPrimary,
    },
    cardArrowCircle: {
      width: 30,
      height: 30,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    feedbackPopupOverlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: APP_SPACING.lg,
    },
    feedbackPopupBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    feedbackPopupContainer: {
      width: '100%',
      maxWidth: 400,
      zIndex: 1,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: APP_SPACING.xl,
    },
    modalCard: {
      width: '100%',
      maxWidth: 380,
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.modal,
      padding: APP_SPACING.xl,
      alignItems: 'center',
    },
    feedbackIconBox: {
      width: 60,
      height: 60,
      borderRadius: 30,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: APP_SPACING.md,
    },
    feedbackSuccessBox: {
      backgroundColor: colors.openedSoft,
    },
    feedbackErrorBox: {
      backgroundColor: colors.dangerSoft,
    },
    modalFeedbackTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 18,
      color: colors.inkPrimary,
      marginBottom: 6,
    },
    modalFeedbackMessage: {
      fontFamily: APP_FONTS.regular,
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 19,
      marginBottom: APP_SPACING.md,
    },
    modalTimeBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.softBlue,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: APP_RADIUS.sm,
      marginBottom: APP_SPACING.lg,
    },
    modalTimeText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.primary,
    },
    pressed: {
      opacity: 0.78,
    },
    unpaidFineBanner: {
      marginTop: APP_SPACING.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.sm,
      backgroundColor: colors.notOpenedSoft,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: APP_RADIUS.card,
      paddingHorizontal: APP_SPACING.md,
      paddingVertical: APP_SPACING.md,
    },
    unpaidFineIconBox: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.white,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unpaidFineTextCol: {
      flex: 1,
      gap: 2,
    },
    unpaidFineTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.notOpened,
    },
    unpaidFineSub: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.inkPrimary,
    },
  });

export default StudentHomeScreen;
