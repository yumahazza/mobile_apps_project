import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useFirestoreSchedules } from '@/hooks/useFirestoreSchedules';
import { useStudentAttendanceHistory } from '@/hooks/useStudentAttendanceHistory';
import { useStudentFines } from '@/hooks/useStudentFines';
import { StatusBadge } from '@/components/StatusBadge';
import { EmptyState } from '@/components/EmptyState';
import { AppHeader } from '@/components/AppHeader';
import { BottomNavigation } from '@/components/BottomNavigation';
import { RetroCanvasBackground } from '@/components/RetroCanvasBackground';
import { NavigationProp } from '@/navigation/navigationTypes';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  getRetroShadow,
  type ThemeColors,
} from '@/constants/theme';

interface StudentHistoryScreenProps {
  navigation: NavigationProp;
}

export const StudentHistoryScreen: React.FC<StudentHistoryScreenProps> = ({
  navigation,
}) => {
  const { activeUser } = useApp();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const {
    historyRecords,
    loading: historyLoading,
    error: historyError,
  } = useStudentAttendanceHistory(activeUser.id);

  const { schedules } = useFirestoreSchedules(activeUser.id, 'student');
  const { summary: finesSummary } = useStudentFines(activeUser.id);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>('ALL');

  const enrichedLogs = useMemo(() => {
    return historyRecords.map((log) => {
      const schedule = schedules.find((s) => s.id === log.scheduleId);
      return {
        ...log,
        schedule,
      };
    });
  }, [historyRecords, schedules]);

  const uniqueCourses = useMemo(() => {
    const set = new Set<string>();
    enrichedLogs.forEach((log) => {
      if (log.schedule?.courseName) {
        set.add(log.schedule.courseName);
      }
    });
    return Array.from(set);
  }, [enrichedLogs]);

  const filteredLogs = useMemo(() => {
    return enrichedLogs.filter((log) => {
      const courseName = (log.schedule?.courseName || '').toLowerCase();
      const dateText = (log.date || '').toLowerCase();
      const timeText = (log.timestamp || '').toLowerCase();
      const query = searchQuery.toLowerCase().trim();

      const matchesSearch =
        !query ||
        courseName.includes(query) ||
        dateText.includes(query) ||
        timeText.includes(query);

      const matchesCourse =
        selectedCourseFilter === 'ALL' ||
        log.schedule?.courseName === selectedCourseFilter;

      return matchesSearch && matchesCourse;
    });
  }, [enrichedLogs, searchQuery, selectedCourseFilter]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <RetroCanvasBackground />
      <AppHeader
        title="Riwayat Kehadiran"
        subtitle={`${activeUser.name} · NIM ${activeUser.nim || '-'}`}
        onBack={() => navigation.goBack()}
        onNotificationPress={() => navigation.navigate('Notifications')}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Pintasan Tagihan Denda & Riwayat Pembayaran */}
        <View style={styles.financeQuickRow}>
          <Pressable
            onPress={() => navigation.navigate('FineList')}
            accessibilityRole="button"
            accessibilityLabel="Buka daftar tagihan denda"
            style={({ pressed }) => [
              styles.financeQuickBtn,
              finesSummary.unpaidCount > 0 && styles.financeQuickBtnAlert,
              pressed && styles.pressed,
            ]}>
            <Ionicons
              name="receipt-outline"
              size={16}
              color={
                finesSummary.unpaidCount > 0
                  ? colors.notOpened
                  : colors.primary
              }
            />
            <Text style={styles.financeQuickLabel} numberOfLines={1}>
              Tagihan Denda
            </Text>
            {finesSummary.unpaidCount > 0 ? (
              <View style={styles.financeBadge}>
                <Text style={styles.financeBadgeText}>
                  {finesSummary.unpaidCount}
                </Text>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => navigation.navigate('PaymentHistory')}
            accessibilityRole="button"
            accessibilityLabel="Buka riwayat pembayaran"
            style={({ pressed }) => [
              styles.financeQuickBtn,
              pressed && styles.pressed,
            ]}>
            <Ionicons
              name="card-outline"
              size={16}
              color={colors.primary}
            />
            <Text style={styles.financeQuickLabel} numberOfLines={1}>
              Riwayat Bayar
            </Text>
          </Pressable>
        </View>

        {/* Search Field */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari mata praktikum atau tanggal..."
            placeholderTextColor={colors.neutral400}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
          />
          {searchQuery.length > 0 && (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={16}
                color={colors.textSecondary}
              />
            </Pressable>
          )}
        </View>

        {/* Filter Chips */}
        {uniqueCourses.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsContainer}>
            <Pressable
              onPress={() => setSelectedCourseFilter('ALL')}
              style={[
                styles.chip,
                selectedCourseFilter === 'ALL' && styles.chipActive,
              ]}>
              <Text
                style={[
                  styles.chipText,
                  selectedCourseFilter === 'ALL' && styles.chipTextActive,
                ]}>
                Semua
              </Text>
            </Pressable>
            {uniqueCourses.map((c) => (
              <Pressable
                key={c}
                onPress={() => setSelectedCourseFilter(c)}
                style={[
                  styles.chip,
                  selectedCourseFilter === c && styles.chipActive,
                ]}>
                <Text
                  style={[
                    styles.chipText,
                    selectedCourseFilter === c && styles.chipTextActive,
                  ]}>
                  {c}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {historyLoading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Memuat riwayat...</Text>
          </View>
        )}

        {!!historyError && !historyLoading && (
          <EmptyState
            icon="alert-circle-outline"
            title="Gagal Memuat Riwayat"
            description={historyError}
          />
        )}

        {!historyLoading && !historyError && filteredLogs.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title={searchQuery.trim() ? 'Tidak Ada Hasil' : 'Belum Ada Riwayat'}
            description={
              searchQuery.trim()
                ? `Tidak ada catatan yang cocok dengan "${searchQuery}".`
                : 'Riwayat presensi Anda akan tampil di sini.'
            }
          />
        ) : (
          <View style={styles.historyList}>
            {filteredLogs.map((log, index) => {
              const isExcused = log.status === 'Izin';
              const isFirst = index === 0;
              const isLast = index === filteredLogs.length - 1;
              return (
                <View key={log.id} style={styles.timelineItem}>
                  <View style={styles.timelineRail}>
                    <View
                      style={[
                        styles.timelineDot,
                        {
                          backgroundColor: isExcused
                            ? colors.warningIndicator
                            : colors.opened,
                        },
                      ]}
                    />
                    {!isLast && <View style={styles.timelineLine} />}
                  </View>

                  <Pressable
                    onPress={() =>
                      navigation.navigate('AttendanceDetail', {
                        record: log,
                        schedule: log.schedule,
                      })
                    }
                    style={({ pressed }) => [
                      styles.historyCard,
                      isFirst && styles.historyCardLatest,
                      pressed && styles.pressed,
                    ]}>
                    <View style={styles.historyRow}>
                      <View style={styles.historyTextCol}>
                        <Text style={styles.courseTitle} numberOfLines={1}>
                          {log.schedule?.courseName || 'Praktikum'}
                        </Text>
                        <Text style={styles.historyMeta}>
                          {log.date} · {log.timestamp}
                        </Text>
                      </View>
                      <StatusBadge status={log.status} size="sm" />
                      <Ionicons
                        name="chevron-forward"
                        size={15}
                        color={colors.textMuted}
                      />
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <BottomNavigation
        role="student"
        activeTab="StudentHistory"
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
      paddingTop: APP_SPACING.sm,
      paddingBottom: APP_SPACING.xxl,
    },
    financeQuickRow: {
      flexDirection: 'row',
      gap: APP_SPACING.sm,
      marginBottom: APP_SPACING.md,
    },
    financeQuickBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      paddingHorizontal: APP_SPACING.md,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    financeQuickBtnAlert: {
      backgroundColor: colors.notOpenedSoft,
      borderColor: colors.inkPrimary,
    },
    financeQuickLabel: {
      fontFamily: APP_FONTS.bold,
      fontSize: 12,
      color: colors.inkPrimary,
    },
    financeBadge: {
      minWidth: 20,
      height: 20,
      borderRadius: APP_RADIUS.pill,
      paddingHorizontal: 5,
      backgroundColor: colors.notOpened,
      alignItems: 'center',
      justifyContent: 'center',
    },
    financeBadgeText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 10,
      color: colors.white,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.white,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      borderRadius: APP_RADIUS.md,
      paddingHorizontal: APP_SPACING.md,
      height: 48,
      marginBottom: APP_SPACING.md,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    searchInput: {
      flex: 1,
      height: '100%',
      marginLeft: APP_SPACING.sm,
      fontFamily: APP_FONTS.regular,
      fontSize: 14,
      color: colors.inkPrimary,
    },
    chipsContainer: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: APP_SPACING.md,
    },
    chip: {
      minHeight: 36,
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    chipText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.textSecondary,
    },
    chipTextActive: {
      color: colors.white,
    },
    historyList: {
      gap: APP_SPACING.sm,
    },
    timelineItem: {
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    timelineRail: {
      width: 18,
      alignItems: 'center',
      paddingTop: 18,
    },
    timelineDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    timelineLine: {
      width: 2,
      flex: 1,
      backgroundColor: colors.border,
      marginTop: 4,
    },
    historyCard: {
      flex: 1,
      marginLeft: 8,
      padding: APP_SPACING.lg,
      borderRadius: APP_RADIUS.card,
      backgroundColor: colors.white,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 3),
    },
    historyCardLatest: {
      borderColor: colors.inkPrimary,
    },
    historyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.sm,
    },
    historyTextCol: {
      flex: 1,
    },
    courseTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.inkPrimary,
      marginBottom: 2,
    },
    historyMeta: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      color: colors.textSecondary,
    },
    loadingContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: APP_SPACING.xxl,
      gap: APP_SPACING.sm,
    },
    loadingText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.textSecondary,
    },
    pressed: {
      opacity: 0.78,
    },
  });

export default StudentHistoryScreen;
