import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useFirestoreSchedules } from '@/hooks/useFirestoreSchedules';
import { useRealtimeAttendance } from '@/hooks/useRealtimeAttendance';
import { useStudentAttendanceHistory } from '@/hooks/useStudentAttendanceHistory';
import {
  subscribeToStudentAttendanceForSchedule,
} from '@/services/attendanceService';
import type { AttendanceRecordItem } from '@/types/attendance';
import { calculateStudentPracticumAttendance } from '@/utils/scheduleDateUtils';
import { FeedbackSection } from '@/components/FeedbackSection';
import { LeaveRequestSection } from '@/components/LeaveRequestSection';
import { Card } from '@/components/Card';
import { StatusBadge } from '@/components/StatusBadge';
import { CustomButton } from '@/components/CustomButton';
import { AppHeader } from '@/components/AppHeader';
import { BottomNavigation } from '@/components/BottomNavigation';
import { DonutChart } from '@/components/DonutChart';
import { EmptyState } from '@/components/EmptyState';
import { RetroCanvasBackground } from '@/components/RetroCanvasBackground';
import { NavigationProp } from '@/navigation/navigationTypes';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  getRetroShadow,
  type ThemeColors,
} from '@/constants/theme';

interface SessionDetailScreenProps {
  navigation: NavigationProp;
}

export const SessionDetailScreen: React.FC<SessionDetailScreenProps> = ({
  navigation,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const {
    activeScheduleId,
    activeRole,
    activeUser,
  } = useApp();
  const { schedules, loading: schedulesLoading, error: schedulesError } =
    useFirestoreSchedules(activeUser.id, activeRole);
  const targetScheduleId = navigation.params?.scheduleId || activeScheduleId;
  const currentSchedule =
    schedules.find((schedule) => schedule.id === targetScheduleId) || schedules[0];

  const isAssistant = activeRole === 'assistant';
  const isStudent = activeRole === 'student';

  const { stats: assistantSessionStats } = useRealtimeAttendance(
    isAssistant ? currentSchedule?.id : undefined,
    isAssistant ? (currentSchedule?.totalStudents ?? 0) : 0,
  );

  const { historyRecords } = useStudentAttendanceHistory(
    isStudent ? activeUser.id : undefined,
  );

  const studentPracticumStats = useMemo(() => {
    if (!isStudent || !currentSchedule) return null;
    return calculateStudentPracticumAttendance(
      currentSchedule,
      schedules,
      historyRecords,
    );
  }, [isStudent, currentSchedule, schedules, historyRecords]);

  const attendanceSubKey =
    currentSchedule?.id && activeRole === 'student' && activeUser?.id
      ? `${currentSchedule.id}_${activeUser.id}`
      : '';
  const [attendanceState, setAttendanceState] = useState<{
    key: string;
    record: AttendanceRecordItem | null;
  }>({ key: '', record: null });

  useEffect(() => {
    if (
      !attendanceSubKey ||
      !currentSchedule?.id ||
      activeRole !== 'student' ||
      !activeUser?.id
    ) {
      return undefined;
    }
    const activeKey = attendanceSubKey;
    const unsubscribe = subscribeToStudentAttendanceForSchedule(
      currentSchedule.id,
      activeUser.id,
      (record) => setAttendanceState({ key: activeKey, record }),
      (err) => console.warn('Attendance listener error:', err),
    );
    return () => unsubscribe();
  }, [attendanceSubKey, currentSchedule?.id, activeUser?.id, activeRole]);

  const studentAttendance =
    attendanceSubKey && attendanceState.key === attendanceSubKey
      ? attendanceState.record
      : null;
  const isPresent = studentAttendance?.status === 'Hadir';
  const isExcused = studentAttendance?.status === 'Izin';
  const hasAttendanceRecord = isPresent || isExcused;

  const handleStudentAttendance = () => {
    if (!currentSchedule) return;
    navigation.navigate('StudentAttendance', {
      scheduleId: currentSchedule.id,
    });
  };

  if (schedulesLoading || schedulesError || !currentSchedule) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <AppHeader title="Detail Sesi" onBack={() => navigation.goBack()} />
        <View style={styles.emptyState}>
          <EmptyState
            icon="calendar-outline"
            title={
              schedulesLoading
                ? 'Memuat Detail Sesi'
                : 'Detail Sesi Tidak Tersedia'
            }
            description={
              schedulesError ||
              'Jadwal tidak ditemukan atau akun Anda belum terdaftar.'
            }
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <RetroCanvasBackground />
      <AppHeader
        title="Detail Sesi"
        subtitle={`${currentSchedule.courseName} · ${currentSchedule.className}`}
        onBack={() => navigation.goBack()}
        onNotificationPress={() => navigation.navigate('Notifications')}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Hero Session Banner (#273287 + #D8E63C) */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroPillsRow}>
              <View style={styles.classPill}>
                <Text style={styles.classPillText}>
                  {currentSchedule.className}
                </Text>
              </View>
              {currentSchedule.sessionNumber &&
              currentSchedule.totalSessions &&
              currentSchedule.totalSessions > 1 ? (
                <View style={styles.classPill}>
                  <Text style={styles.classPillText}>
                    Sesi {currentSchedule.sessionNumber}/{currentSchedule.totalSessions}
                  </Text>
                </View>
              ) : null}
            </View>
            <StatusBadge status={currentSchedule.status} size="sm" />
          </View>
          <Text style={styles.courseName}>{currentSchedule.courseName}</Text>
          <Text style={styles.courseMeta}>
            {currentSchedule.date} · {currentSchedule.time}
          </Text>
        </View>

        {/* Info dalam 1 Panel Putih Bersekat Tipis */}
        <View style={styles.infoPanel}>
          <View style={[styles.infoRow, styles.infoRowDivider]}>
            <View style={styles.infoIconBox}>
              <Ionicons name="business-outline" size={18} color={colors.primary} />
            </View>
            <View style={styles.infoTextCol}>
              <Text style={styles.infoLabel}>Ruang</Text>
              <Text style={styles.infoValue}>{currentSchedule.room}</Text>
            </View>
          </View>

          <View style={[styles.infoRow, isAssistant && styles.infoRowDivider]}>
            <View style={styles.infoIconBox}>
              <Ionicons name="person-outline" size={18} color={colors.primary} />
            </View>
            <View style={styles.infoTextCol}>
              <Text style={styles.infoLabel}>
                {isAssistant ? 'Asisten' : 'Asisten Pengampu'}
              </Text>
              <Text style={styles.infoValue}>
                {currentSchedule.assistantName || '-'}
              </Text>
            </View>
          </View>

          {isAssistant && (
            <View style={styles.infoRow}>
              <View style={styles.infoIconBox}>
                <Ionicons name="people-outline" size={18} color={colors.primary} />
              </View>
              <View style={styles.infoTextCol}>
                <Text style={styles.infoLabel}>Jumlah Peserta</Text>
                <Text style={styles.infoValue}>
                  {assistantSessionStats.totalRegistered}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Persentase Kehadiran */}
        <View style={styles.statsSection}>
          <Text style={styles.sectionTitle}>
            {isStudent ? 'Kehadiran Praktikum' : 'Kehadiran Sesi'}
          </Text>
          <Card style={styles.chartCard}>
            {isStudent && studentPracticumStats ? (
              <DonutChart
                percentage={studentPracticumStats.hadirPercentage}
                hadir={studentPracticumStats.hadirCount}
                izin={studentPracticumStats.izinCount}
                alfa={studentPracticumStats.alfaCount}
                totalDenominator={studentPracticumStats.totalSessions}
                centerValue={`${studentPracticumStats.hadirCount}/${studentPracticumStats.totalSessions}`}
                centerSubLabel="Hadir"
              />
            ) : (
              <DonutChart
                percentage={assistantSessionStats.attendancePercentage}
                hadir={assistantSessionStats.hadirCount}
                izin={assistantSessionStats.izinCount}
                alfa={assistantSessionStats.alfaCount}
              />
            )}

            {/* Status Kehadiran Praktikan pada Sesi Ini (tergabung dalam card kehadiran) */}
            {isStudent && hasAttendanceRecord && studentAttendance && (
              <View style={styles.integratedStatusBox}>
                <View style={styles.attendanceStatusRow}>
                  <Ionicons
                    name={isPresent ? 'checkmark-circle' : 'document-text'}
                    size={19}
                    color={isPresent ? colors.opened : colors.warning}
                  />
                  <View style={styles.attendanceStatusTextCol}>
                    <Text
                      style={[
                        styles.attendanceStatusTitle,
                        { color: isPresent ? colors.opened : colors.warning },
                      ]}>
                      {isPresent ? 'Tercatat Hadir' : 'Tercatat Izin'}
                    </Text>
                    <Text style={styles.attendanceStatusSub}>
                      {studentAttendance.date} · {studentAttendance.timestamp}
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </Card>
        </View>

        {/* Pengajuan Izin (Praktikan) */}
        {activeRole === 'student' && (
          <LeaveRequestSection
            scheduleId={currentSchedule.id}
            courseName={currentSchedule.courseName}
            className={currentSchedule.className}
            sessionStatus={currentSchedule.status}
            studentId={activeUser.id}
            studentName={activeUser.name}
            nim={activeUser.nim}
            isAttended={isPresent}
            onNavigateToLeaveScreen={() =>
              navigation.navigate('LeaveRequest', {
                scheduleId: currentSchedule.id,
              })
            }
          />
        )}

        {/* Pesan & Kesan (Praktikan) */}
        {activeRole === 'student' && (
          <FeedbackSection
            scheduleId={currentSchedule.id}
            isSessionFinished={currentSchedule.status === 'SELESAI'}
            studentId={activeUser.id}
            studentName={activeUser.name}
          />
        )}

        {/* Action Buttons */}
        <View style={styles.actionButtonsContainer}>
          {activeRole === 'assistant' && (
            <>
              <CustomButton
                title="Daftar Mahasiswa"
                variant="primary"
                size="lg"
                onPress={() =>
                  navigation.navigate('StudentList', {
                    scheduleId: currentSchedule.id,
                  })
                }
              />
              <CustomButton
                title="Kontrol Sesi"
                variant="secondary"
                size="lg"
                onPress={() =>
                  navigation.navigate('SessionControl', {
                    scheduleId: currentSchedule.id,
                  })
                }
              />
              <CustomButton
                title="Review Pengajuan Izin"
                variant="outline"
                size="lg"
                onPress={() =>
                  navigation.navigate('LeaveApproval', {
                    scheduleId: currentSchedule.id,
                  })
                }
              />
            </>
          )}

          {activeRole === 'student' &&
            currentSchedule.status === 'DIBUKA' &&
            !hasAttendanceRecord && (
              <CustomButton
                title="Presensi Sekarang"
                variant="primary"
                size="lg"
                onPress={handleStudentAttendance}
              />
            )}
        </View>
      </ScrollView>

      <BottomNavigation
        role={activeRole}
        activeTab="ScheduleList"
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
    scrollContent: {
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.xs,
      paddingBottom: APP_SPACING.xxl,
    },
    heroCard: {
      padding: APP_SPACING.xl,
      borderRadius: APP_RADIUS.hero,
      backgroundColor: colors.heroBg,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      marginBottom: APP_SPACING.md,
      ...getRetroShadow(colors.inkPrimary, 4),
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: APP_SPACING.md,
    },
    heroPillsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
      flex: 1,
    },
    classPill: {
      backgroundColor: colors.heroSurfaceSoft,
      borderWidth: 1,
      borderColor: colors.heroBorderSoft,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: APP_RADIUS.pill,
    },
    classPillText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 11,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.white,
    },
    courseName: {
      fontFamily: APP_FONTS.extraBold,
      fontSize: 21,
      lineHeight: 27,
      color: colors.accent,
      marginBottom: 4,
    },
    courseMeta: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      color: colors.heroTextMuted,
    },
    infoPanel: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      marginBottom: APP_SPACING.lg,
      overflow: 'hidden',
      ...getRetroShadow(colors.inkPrimary, 3),
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: APP_SPACING.lg,
    },
    infoRowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    infoIconBox: {
      width: 34,
      height: 34,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.accent,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: APP_SPACING.md,
    },
    infoTextCol: {
      flex: 1,
    },
    infoLabel: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
    },
    infoValue: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
      marginTop: 1,
    },
    statsSection: {
      marginBottom: APP_SPACING.lg,
    },
    sectionTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 16,
      color: colors.inkPrimary,
      marginBottom: APP_SPACING.sm,
    },
    chartCard: {
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.xs,
    },
    actionButtonsContainer: {
      gap: APP_SPACING.sm,
      marginTop: APP_SPACING.xs,
    },
    integratedStatusBox: {
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      marginHorizontal: APP_SPACING.md,
      paddingVertical: APP_SPACING.md,
    },
    attendanceStatusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.sm,
    },
    attendanceStatusTextCol: {
      flex: 1,
    },
    attendanceStatusTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
    },
    attendanceStatusSub: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    emptyState: {
      flex: 1,
      justifyContent: 'center',
      padding: APP_SPACING.lg,
    },
  });

export default SessionDetailScreen;
