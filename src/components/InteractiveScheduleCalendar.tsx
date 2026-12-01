import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  buildMonthCalendarGrid,
  INDONESIAN_DAYS_SHORT,
  INDONESIAN_MONTHS_FULL,
} from '@/utils/scheduleDateUtils';
import { useAppTheme } from '@/context/ThemeContext';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  getRetroShadow,
  type ThemeColors,
} from '@/constants/theme';

interface InteractiveScheduleCalendarProps {
  displayedYear: number;
  displayedMonth: number; // 0-based (0 = Januari, 11 = Desember)
  selectedDateKey: string;
  todayKey: string;
  scheduleCountByDate: Readonly<Record<string, number>>;
  onSelectDate: (dateKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
}

export const InteractiveScheduleCalendar: React.FC<
  InteractiveScheduleCalendarProps
> = ({
  displayedYear,
  displayedMonth,
  selectedDateKey,
  todayKey,
  scheduleCountByDate,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const cells = useMemo(
    () => buildMonthCalendarGrid(displayedYear, displayedMonth),
    [displayedYear, displayedMonth],
  );

  const weeks = useMemo(() => {
    const rows = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cells]);

  const monthLabel = `${INDONESIAN_MONTHS_FULL[displayedMonth]} ${displayedYear}`;

  return (
    <View style={styles.card}>
      {/* Header Bulan & Navigasi Panah Bertema */}
      <View style={styles.headerRow}>
        <Pressable
          onPress={onPrevMonth}
          hitSlop={6}
          android_ripple={{ color: 'transparent' }}
          accessibilityRole="button"
          accessibilityLabel="Bulan sebelumnya"
          style={({ pressed }) => [
            styles.navBtn,
            pressed && styles.navBtnPressed,
          ]}>
          <Ionicons
            name="chevron-back"
            size={22}
            color={colors.white}
          />
        </Pressable>

        <Text style={styles.monthTitle} numberOfLines={1}>
          {monthLabel}
        </Text>

        <Pressable
          onPress={onNextMonth}
          hitSlop={6}
          android_ripple={{ color: 'transparent' }}
          accessibilityRole="button"
          accessibilityLabel="Bulan berikutnya"
          style={({ pressed }) => [
            styles.navBtn,
            pressed && styles.navBtnPressed,
          ]}>
          <Ionicons
            name="chevron-forward"
            size={22}
            color={colors.white}
          />
        </Pressable>
      </View>

      {/* Baris Nama Hari (Min - Sab) */}
      <View style={styles.weekdayRow}>
        {INDONESIAN_DAYS_SHORT.map((dayLabel) => (
          <View key={dayLabel} style={styles.weekdayCell}>
            <Text style={styles.weekdayText}>{dayLabel}</Text>
          </View>
        ))}
      </View>

      {/* Grid Tanggal Mingguan */}
      <View style={styles.grid}>
        {weeks.map((week, rowIdx) => (
          <View key={`week-${rowIdx}`} style={styles.weekRow}>
            {week.map((cell) => {
              const isSelected = cell.dateKey === selectedDateKey;
              const isToday = cell.dateKey === todayKey;
              const count = scheduleCountByDate[cell.dateKey] ?? 0;
              const hasSchedule = count > 0;

              return (
                <Pressable
                  key={cell.dateKey}
                  onPress={() => onSelectDate(cell.dateKey)}
                  android_ripple={{ color: 'transparent' }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${cell.dayNumber} ${monthLabel}, ${
                    hasSchedule ? `${count} praktikum` : 'tidak ada praktikum'
                  }`}
                  style={styles.dayCell}>
                  {({ pressed }) => (
                    <>
                      <View
                        style={[
                          styles.dayCircle,
                          pressed && !isSelected && styles.dayCirclePressed,
                          isToday && !isSelected && styles.dayCircleToday,
                          isSelected && styles.dayCircleSelected,
                        ]}>
                        <Text
                          style={[
                            styles.dayText,
                            !cell.inCurrentMonth && styles.dayTextOutside,
                            isToday && !isSelected && styles.dayTextToday,
                            isSelected && styles.dayTextSelected,
                          ]}>
                          {cell.dayNumber}
                        </Text>
                      </View>
                      <View style={styles.dotSlot}>
                        {hasSchedule && (
                          <View
                            style={[
                              styles.scheduleDot,
                              !cell.inCurrentMonth && styles.scheduleDotMuted,
                              isSelected && styles.scheduleDotSelected,
                            ]}
                          />
                        )}
                      </View>
                    </>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      overflow: 'hidden',
      paddingBottom: APP_SPACING.md,
      marginBottom: APP_SPACING.lg,
      ...getRetroShadow(colors.inkPrimary, 3),
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.primary,
      borderBottomWidth: 2,
      borderBottomColor: colors.inkPrimary,
      paddingHorizontal: APP_SPACING.md,
      paddingVertical: 10,
      marginBottom: APP_SPACING.md,
    },
    navBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
    },
    navBtnPressed: {
      backgroundColor: colors.heroSurfaceSoft,
      opacity: 0.85,
    },
    monthTitle: {
      flex: 1,
      fontFamily: APP_FONTS.bold,
      fontSize: 16,
      color: colors.white,
      textAlign: 'center',
      paddingHorizontal: APP_SPACING.sm,
    },
    weekdayRow: {
      flexDirection: 'row',
      paddingHorizontal: APP_SPACING.md,
      marginBottom: 4,
    },
    weekdayCell: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 4,
    },
    weekdayText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 10,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.textMuted,
    },
    grid: {
      paddingHorizontal: APP_SPACING.md,
      gap: 2,
    },
    weekRow: {
      flexDirection: 'row',
    },
    dayCell: {
      flex: 1,
      minHeight: 46,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 2,
    },
    dayCircle: {
      width: 34,
      height: 34,
      minWidth: 34,
      minHeight: 34,
      maxWidth: 34,
      maxHeight: 34,
      aspectRatio: 1,
      borderRadius: 17,
      borderWidth: 1.5,
      borderColor: 'transparent',
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCirclePressed: {
      backgroundColor: colors.softBlue,
    },
    dayCircleToday: {
      backgroundColor: colors.nordicBreeze,
      borderColor: colors.primary,
    },
    dayCircleSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    dayText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 12,
      lineHeight: 16,
      textAlign: 'center',
      includeFontPadding: false,
      fontVariant: ['tabular-nums'],
      color: colors.inkPrimary,
    },
    dayTextOutside: {
      fontFamily: APP_FONTS.monoRegular,
      color: colors.neutral400,
    },
    dayTextToday: {
      fontFamily: APP_FONTS.monoBold,
      color: colors.inkPrimary,
    },
    dayTextSelected: {
      fontFamily: APP_FONTS.monoBold,
      color: colors.white,
    },
    dotSlot: {
      height: 8,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    scheduleDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    scheduleDotMuted: {
      backgroundColor: colors.lightBlue,
    },
    scheduleDotSelected: {
      backgroundColor: colors.durantaYellow,
    },
    legendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: APP_SPACING.md,
      marginTop: APP_SPACING.sm,
      paddingTop: APP_SPACING.sm,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    legendDotActive: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: colors.primary,
    },
    legendTodaySwatch: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.nordicBreeze,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    legendText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textSecondary,
    },
  });

export default InteractiveScheduleCalendar;
