import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  buildMonthCalendarGrid,
  INDONESIAN_DAYS_SHORT,
  INDONESIAN_MONTHS_FULL,
} from '@/utils/scheduleDateUtils';
import {
  APP_COLORS,
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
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
  onJumpToday: () => void;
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
  onJumpToday,
}) => {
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
  const isTodayVisibleAndSelected =
    selectedDateKey === todayKey &&
    todayKey.startsWith(
      `${displayedYear}-${String(displayedMonth + 1).padStart(2, '0')}`,
    );

  return (
    <View style={styles.card}>
      {/* Header Bulan & Navigasi */}
      <View style={styles.headerRow}>
        <Pressable
          onPress={onPrevMonth}
          accessibilityRole="button"
          accessibilityLabel="Bulan sebelumnya"
          style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}>
          <Ionicons
            name="chevron-back"
            size={18}
            color={APP_COLORS.inkPrimary}
          />
        </Pressable>

        <View style={styles.monthTitleCol}>
          <Text style={styles.monthTitle}>{monthLabel}</Text>
          {!isTodayVisibleAndSelected && (
            <Pressable
              onPress={onJumpToday}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Kembali ke hari ini"
              style={({ pressed }) => [
                styles.todayJumpPill,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.todayJumpText}>Hari Ini</Text>
            </Pressable>
          )}
        </View>

        <Pressable
          onPress={onNextMonth}
          accessibilityRole="button"
          accessibilityLabel="Bulan berikutnya"
          style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={APP_COLORS.inkPrimary}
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
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${cell.dayNumber} ${monthLabel}, ${
                    hasSchedule ? `${count} praktikum` : 'tidak ada praktikum'
                  }`}
                  style={({ pressed }) => [
                    styles.dayCell,
                    pressed && styles.pressed,
                  ]}>
                  <View
                    style={[
                      styles.dayCircle,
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
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {/* Legenda Ringkas */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={styles.legendDotActive} />
          <Text style={styles.legendText}>Ada praktikum</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={styles.legendTodaySwatch} />
          <Text style={styles.legendText}>Hari ini</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: APP_COLORS.white,
    borderRadius: APP_RADIUS.card,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    padding: APP_SPACING.md,
    marginBottom: APP_SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: APP_SPACING.md,
  },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: APP_COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitleCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: APP_SPACING.sm,
    gap: 4,
  },
  monthTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 16,
    color: APP_COLORS.inkPrimary,
    textAlign: 'center',
  },
  todayJumpPill: {
    backgroundColor: APP_COLORS.softBlue,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: APP_RADIUS.pill,
  },
  todayJumpText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 11,
    color: APP_COLORS.primary,
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  weekdayText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 11,
    color: APP_COLORS.textMuted,
  },
  grid: {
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
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleToday: {
    backgroundColor: APP_COLORS.nordicBreeze,
    borderWidth: 1,
    borderColor: APP_COLORS.primary,
  },
  dayCircleSelected: {
    backgroundColor: APP_COLORS.primary,
  },
  dayText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 13,
    color: APP_COLORS.inkPrimary,
  },
  dayTextOutside: {
    fontFamily: APP_FONTS.regular,
    color: APP_COLORS.neutral400,
  },
  dayTextToday: {
    fontFamily: APP_FONTS.bold,
    color: APP_COLORS.tetsuKon,
  },
  dayTextSelected: {
    fontFamily: APP_FONTS.bold,
    color: APP_COLORS.white,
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
    backgroundColor: APP_COLORS.primary,
  },
  scheduleDotMuted: {
    backgroundColor: APP_COLORS.lightBlue,
  },
  scheduleDotSelected: {
    backgroundColor: APP_COLORS.durantaYellow,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: APP_SPACING.md,
    marginTop: APP_SPACING.sm,
    paddingTop: APP_SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: APP_COLORS.divider,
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
    backgroundColor: APP_COLORS.primary,
  },
  legendTodaySwatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: APP_COLORS.nordicBreeze,
    borderWidth: 1,
    borderColor: APP_COLORS.primary,
  },
  legendText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 11,
    color: APP_COLORS.textSecondary,
  },
  pressed: {
    opacity: 0.72,
  },
});

export default InteractiveScheduleCalendar;
