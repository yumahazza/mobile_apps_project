import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { InteractiveScheduleCalendar } from '@/components/InteractiveScheduleCalendar';
import {
  computeWeeklyEndDateKey,
  dateKeyToLocalDate,
  formatDurationLabel,
  formatFullIndonesianDate,
  formatMinutesToHHmm,
  formatTimeRange,
  getIndonesianWeekdayName,
  parseTimeRange,
  toLocalDateKey,
} from '@/utils/scheduleDateUtils';
import { useAppTheme } from '@/context/ThemeContext';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

interface ScheduleDateTimePickerProps {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm - HH:mm
  sessionCount: number;
  showSessionCount: boolean;
  onChangeDate: (nextDate: string) => void;
  onChangeTime: (nextTime: string) => void;
  onChangeSessionCount: (nextCount: number) => void;
}

const SESSION_PRESETS = [1, 4, 7, 10, 14] as const;
const MINUTE_PRESETS = [0, 15, 30, 45] as const;
const DURATION_PRESETS = [
  { label: '1 jam', minutes: 60 },
  { label: '1,5 jam', minutes: 90 },
  { label: '2 jam', minutes: 120 },
  { label: '3 jam', minutes: 180 },
] as const;

const MIN_SESSIONS = 1;
const MAX_SESSIONS = 24;
const MAX_DAY_MINUTES = 23 * 60 + 55;

export const ScheduleDateTimePicker: React.FC<ScheduleDateTimePickerProps> = ({
  date,
  time,
  sessionCount,
  showSessionCount,
  onChangeDate,
  onChangeTime,
  onChangeSessionCount,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const todayKey = useMemo(() => toLocalDateKey(), []);
  const activeDateKey = dateKeyToLocalDate(date) ? date : todayKey;

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [activeTimeField, setActiveTimeField] = useState<'start' | 'end' | null>(
    null,
  );
  const [calendarMonth, setCalendarMonth] = useState<{
    year: number;
    month: number;
  }>(() => {
    const initial = dateKeyToLocalDate(activeDateKey) ?? new Date();
    return { year: initial.getFullYear(), month: initial.getMonth() };
  });

  const { startMinutes, endMinutes } = useMemo(
    () => parseTimeRange(time),
    [time],
  );
  const durationMinutes = endMinutes - startMinutes;
  const isTimeRangeValid = durationMinutes > 0;

  const endDateKey = useMemo(
    () => computeWeeklyEndDateKey(activeDateKey, sessionCount),
    [activeDateKey, sessionCount],
  );
  const weekdayName = useMemo(
    () => getIndonesianWeekdayName(activeDateKey),
    [activeDateKey],
  );

  const handleToggleCalendar = () => {
    if (!calendarOpen) {
      const parsed = dateKeyToLocalDate(activeDateKey) ?? new Date();
      setCalendarMonth({ year: parsed.getFullYear(), month: parsed.getMonth() });
      setActiveTimeField(null);
    }
    setCalendarOpen((prev) => !prev);
  };

  const handleSelectDate = (nextDateKey: string) => {
    onChangeDate(nextDateKey);
    const parsed = dateKeyToLocalDate(nextDateKey);
    if (parsed) {
      setCalendarMonth({ year: parsed.getFullYear(), month: parsed.getMonth() });
    }
    setCalendarOpen(false);
  };

  const handlePrevMonth = () => {
    setCalendarMonth((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 },
    );
  };

  const handleNextMonth = () => {
    setCalendarMonth((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 },
    );
  };

  const handleToggleTimeField = (field: 'start' | 'end') => {
    setCalendarOpen(false);
    setActiveTimeField((prev) => (prev === field ? null : field));
  };

  const applyTimeUpdate = (field: 'start' | 'end', nextValue: number) => {
    const clamped = Math.max(0, Math.min(MAX_DAY_MINUTES, nextValue));
    if (field === 'start') {
      const keptDuration = durationMinutes > 0 ? durationMinutes : 120;
      const nextEnd = Math.min(MAX_DAY_MINUTES, clamped + keptDuration);
      onChangeTime(formatTimeRange(clamped, nextEnd));
    } else {
      onChangeTime(formatTimeRange(startMinutes, clamped));
    }
  };

  const activeMinutes =
    activeTimeField === 'end' ? endMinutes : startMinutes;
  const activeHour = Math.floor(activeMinutes / 60);
  const activeMinute = activeMinutes % 60;

  const adjustHour = (delta: number) => {
    if (!activeTimeField) return;
    const nextHour = (activeHour + delta + 24) % 24;
    applyTimeUpdate(activeTimeField, nextHour * 60 + activeMinute);
  };

  const adjustMinute = (delta: number) => {
    if (!activeTimeField) return;
    const total = activeHour * 60 + activeMinute + delta;
    applyTimeUpdate(activeTimeField, total);
  };

  const setExactMinute = (minute: number) => {
    if (!activeTimeField) return;
    applyTimeUpdate(activeTimeField, activeHour * 60 + minute);
  };

  const applyDurationPreset = (presetMinutes: number) => {
    const nextEnd = Math.min(MAX_DAY_MINUTES, startMinutes + presetMinutes);
    onChangeTime(formatTimeRange(startMinutes, nextEnd));
  };

  const clampSessionCount = (next: number) => {
    onChangeSessionCount(Math.max(MIN_SESSIONS, Math.min(MAX_SESSIONS, next)));
  };

  return (
    <View style={styles.wrapper}>
      {/* 1. Tanggal Mulai Praktikum (Kalender Interaktif) */}
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>
          {showSessionCount ? 'Tanggal Mulai Praktikum' : 'Tanggal Praktikum'}
        </Text>
        <Pressable
          onPress={handleToggleCalendar}
          accessibilityRole="button"
          accessibilityLabel="Pilih tanggal praktikum"
          style={({ pressed }) => [
            styles.selectorCard,
            calendarOpen && styles.selectorCardActive,
            pressed && styles.pressed,
          ]}>
          <View style={styles.selectorIconBox}>
            <Ionicons
              name="calendar-outline"
              size={18}
              color={colors.primary}
            />
          </View>
          <View style={styles.selectorTextCol}>
            <Text style={styles.selectorValue} numberOfLines={1}>
              {formatFullIndonesianDate(activeDateKey)}
            </Text>
            <Text style={styles.selectorSub}>
              Ketuk untuk memilih tanggal di kalender
            </Text>
          </View>
          <Ionicons
            name={calendarOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>

        {calendarOpen && (
          <View style={styles.inlineCalendarWrap}>
            <InteractiveScheduleCalendar
              displayedYear={calendarMonth.year}
              displayedMonth={calendarMonth.month}
              selectedDateKey={activeDateKey}
              todayKey={todayKey}
              scheduleCountByDate={{ [activeDateKey]: 1 }}
              onSelectDate={handleSelectDate}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
            />
          </View>
        )}
      </View>

      {/* 2. Jumlah Sesi & Tanggal Berakhir Otomatis */}
      {showSessionCount && (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Jumlah Sesi / Pertemuan</Text>
          <View style={styles.sessionStepperRow}>
            <Pressable
              onPress={() => clampSessionCount(sessionCount - 1)}
              disabled={sessionCount <= MIN_SESSIONS}
              accessibilityRole="button"
              accessibilityLabel="Kurangi jumlah sesi"
              style={({ pressed }) => [
                styles.stepperBtn,
                sessionCount <= MIN_SESSIONS && styles.stepperBtnDisabled,
                pressed && styles.pressed,
              ]}>
              <Ionicons
                name="remove"
                size={18}
                color={
                  sessionCount <= MIN_SESSIONS
                    ? colors.neutral400
                    : colors.inkPrimary
                }
              />
            </Pressable>

            <View style={styles.stepperValueBox}>
              <Text style={styles.stepperValueText}>{sessionCount} sesi</Text>
              <Text style={styles.stepperSubText}>
                {sessionCount === 1
                  ? 'Pertemuan tunggal'
                  : `Rutin mingguan tiap ${weekdayName}`}
              </Text>
            </View>

            <Pressable
              onPress={() => clampSessionCount(sessionCount + 1)}
              disabled={sessionCount >= MAX_SESSIONS}
              accessibilityRole="button"
              accessibilityLabel="Tambah jumlah sesi"
              style={({ pressed }) => [
                styles.stepperBtn,
                sessionCount >= MAX_SESSIONS && styles.stepperBtnDisabled,
                pressed && styles.pressed,
              ]}>
              <Ionicons
                name="add"
                size={18}
                color={
                  sessionCount >= MAX_SESSIONS
                    ? colors.neutral400
                    : colors.inkPrimary
                }
              />
            </Pressable>
          </View>

          <View style={styles.presetRow}>
            {SESSION_PRESETS.map((preset) => {
              const active = sessionCount === preset;
              return (
                <Pressable
                  key={preset}
                  onPress={() => clampSessionCount(preset)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [
                    styles.presetChip,
                    active && styles.presetChipActive,
                    pressed && styles.pressed,
                  ]}>
                  <Text
                    style={[
                      styles.presetChipText,
                      active && styles.presetChipTextActive,
                    ]}>
                    {preset} sesi
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Tanggal Berakhir Otomatis */}
          <View style={styles.endDateBanner}>
            <View style={styles.endDateIconBox}>
              <Ionicons
                name="flag-outline"
                size={17}
                color={colors.primary}
              />
            </View>
            <View style={styles.endDateCopy}>
              <Text style={styles.endDateLabel}>
                Tanggal Berakhir (Otomatis)
              </Text>
              <Text style={styles.endDateValue}>
                {formatFullIndonesianDate(endDateKey)}
              </Text>
              <Text style={styles.endDateHint}>
                {sessionCount === 1
                  ? 'Berakhir di tanggal yang sama (1 pertemuan).'
                  : `${sessionCount} pertemuan mingguan mulai ${formatFullIndonesianDate(
                      activeDateKey,
                    )}.`}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* 3. Waktu Mulai & Waktu Selesai Otomatis */}
      <View style={styles.fieldGroup}>
        <View style={styles.timeHeaderRow}>
          <Text style={styles.fieldLabel}>Waktu Praktikum</Text>
          <View
            style={[
              styles.durationPill,
              !isTimeRangeValid && styles.durationPillError,
            ]}>
            <Text
              style={[
                styles.durationPillText,
                !isTimeRangeValid && styles.durationPillTextError,
              ]}>
              {formatDurationLabel(durationMinutes)}
            </Text>
          </View>
        </View>

        <View style={styles.timeCardsRow}>
          <Pressable
            onPress={() => handleToggleTimeField('start')}
            accessibilityRole="button"
            accessibilityLabel="Atur waktu mulai"
            style={({ pressed }) => [
              styles.timeCard,
              activeTimeField === 'start' && styles.timeCardActive,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.timeCardCaption}>Waktu Mulai</Text>
            <View style={styles.timeValueRow}>
              <Ionicons
                name="time-outline"
                size={16}
                color={colors.primary}
              />
              <Text style={styles.timeCardValue}>
                {formatMinutesToHHmm(startMinutes)}
              </Text>
              <Text style={styles.timeUnit}>WIB</Text>
            </View>
          </Pressable>

          <View style={styles.timeSeparator}>
            <Ionicons
              name="arrow-forward"
              size={15}
              color={colors.textMuted}
            />
          </View>

          <Pressable
            onPress={() => handleToggleTimeField('end')}
            accessibilityRole="button"
            accessibilityLabel="Atur waktu selesai"
            style={({ pressed }) => [
              styles.timeCard,
              activeTimeField === 'end' && styles.timeCardActive,
              !isTimeRangeValid && styles.timeCardError,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.timeCardCaption}>Waktu Selesai</Text>
            <View style={styles.timeValueRow}>
              <Ionicons
                name="time-outline"
                size={16}
                color={isTimeRangeValid ? colors.primary : colors.danger}
              />
              <Text
                style={[
                  styles.timeCardValue,
                  !isTimeRangeValid && styles.timeCardValueError,
                ]}>
                {formatMinutesToHHmm(endMinutes)}
              </Text>
              <Text style={styles.timeUnit}>WIB</Text>
            </View>
          </Pressable>
        </View>

        {/* Panel Pemilih Jam & Menit */}
        {activeTimeField && (
          <View style={styles.timePickerPanel}>
            <View style={styles.timePickerPanelHead}>
              <Text style={styles.timePickerPanelTitle}>
                {activeTimeField === 'start'
                  ? 'Atur Waktu Mulai'
                  : 'Atur Waktu Selesai'}
              </Text>
              <Pressable
                onPress={() => setActiveTimeField(null)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Selesai mengatur waktu">
                <Text style={styles.timePickerDoneText}>Selesai</Text>
              </Pressable>
            </View>

            <View style={styles.dialRow}>
              {/* Kolom Jam */}
              <View style={styles.dialCol}>
                <Text style={styles.dialLabel}>Jam</Text>
                <View style={styles.dialControls}>
                  <Pressable
                    onPress={() => adjustHour(-1)}
                    accessibilityRole="button"
                    accessibilityLabel="Kurangi jam"
                    style={({ pressed }) => [
                      styles.dialStepBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Ionicons
                      name="remove"
                      size={18}
                      color={colors.inkPrimary}
                    />
                  </Pressable>
                  <Text style={styles.dialNumber}>
                    {String(activeHour).padStart(2, '0')}
                  </Text>
                  <Pressable
                    onPress={() => adjustHour(1)}
                    accessibilityRole="button"
                    accessibilityLabel="Tambah jam"
                    style={({ pressed }) => [
                      styles.dialStepBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Ionicons
                      name="add"
                      size={18}
                      color={colors.inkPrimary}
                    />
                  </Pressable>
                </View>
              </View>

              <Text style={styles.dialColon}>:</Text>

              {/* Kolom Menit */}
              <View style={styles.dialCol}>
                <Text style={styles.dialLabel}>Menit</Text>
                <View style={styles.dialControls}>
                  <Pressable
                    onPress={() => adjustMinute(-5)}
                    accessibilityRole="button"
                    accessibilityLabel="Kurangi 5 menit"
                    style={({ pressed }) => [
                      styles.dialStepBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Ionicons
                      name="remove"
                      size={18}
                      color={colors.inkPrimary}
                    />
                  </Pressable>
                  <Text style={styles.dialNumber}>
                    {String(activeMinute).padStart(2, '0')}
                  </Text>
                  <Pressable
                    onPress={() => adjustMinute(5)}
                    accessibilityRole="button"
                    accessibilityLabel="Tambah 5 menit"
                    style={({ pressed }) => [
                      styles.dialStepBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Ionicons
                      name="add"
                      size={18}
                      color={colors.inkPrimary}
                    />
                  </Pressable>
                </View>
              </View>
            </View>

            {/* Pilihan Cepat Menit */}
            <View style={styles.presetRow}>
              {MINUTE_PRESETS.map((min) => {
                const isSelected = activeMinute === min;
                return (
                  <Pressable
                    key={min}
                    onPress={() => setExactMinute(min)}
                    style={({ pressed }) => [
                      styles.presetChip,
                      isSelected && styles.presetChipActive,
                      pressed && styles.pressed,
                    ]}>
                    <Text
                      style={[
                        styles.presetChipText,
                        isSelected && styles.presetChipTextActive,
                      ]}>
                      :{String(min).padStart(2, '0')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* Pilihan Cepat Durasi (otomatis set waktu selesai) */}
        <View style={styles.durationPresetSection}>
          <Text style={styles.durationPresetLabel}>Durasi cepat:</Text>
          <View style={styles.presetRow}>
            {DURATION_PRESETS.map((preset) => {
              const active = durationMinutes === preset.minutes;
              return (
                <Pressable
                  key={preset.minutes}
                  onPress={() => applyDurationPreset(preset.minutes)}
                  style={({ pressed }) => [
                    styles.presetChip,
                    active && styles.presetChipActive,
                    pressed && styles.pressed,
                  ]}>
                  <Text
                    style={[
                      styles.presetChipText,
                      active && styles.presetChipTextActive,
                    ]}>
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      gap: 2,
    },
    fieldGroup: {
      marginBottom: 14,
    },
    fieldLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.inkPrimary,
      marginBottom: 6,
    },
    selectorCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 54,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
    },
    selectorCardActive: {
      borderColor: colors.primary,
      borderWidth: 1.5,
    },
    selectorIconBox: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.softBlue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    selectorTextCol: {
      flex: 1,
    },
    selectorValue: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
    },
    selectorSub: {
      fontFamily: APP_FONTS.regular,
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 1,
    },
    inlineCalendarWrap: {
      marginTop: 10,
    },
    sessionStepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: APP_RADIUS.md,
      padding: 8,
    },
    stepperBtn: {
      width: 44,
      height: 44,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.softBlue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepperBtnDisabled: {
      backgroundColor: colors.surfaceSubtle,
    },
    stepperValueBox: {
      flex: 1,
      alignItems: 'center',
    },
    stepperValueText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 16,
      color: colors.inkPrimary,
    },
    stepperSubText: {
      fontFamily: APP_FONTS.regular,
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 1,
      textAlign: 'center',
    },
    presetRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 8,
    },
    presetChip: {
      minHeight: 36,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    presetChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    presetChipText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.inkPrimary,
    },
    presetChipTextActive: {
      color: colors.white,
    },
    endDateBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      marginTop: 10,
      padding: 12,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.softBlue,
      borderWidth: 1,
      borderColor: colors.infoBorder,
    },
    endDateIconBox: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.white,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 2,
    },
    endDateCopy: {
      flex: 1,
    },
    endDateLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 11,
      color: colors.primary,
    },
    endDateValue: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
      marginTop: 2,
    },
    endDateHint: {
      fontFamily: APP_FONTS.regular,
      fontSize: 11,
      lineHeight: 16,
      color: colors.textSecondary,
      marginTop: 2,
    },
    timeHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 6,
    },
    durationPill: {
      backgroundColor: colors.softBlue,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: APP_RADIUS.pill,
    },
    durationPillError: {
      backgroundColor: colors.dangerSoft,
    },
    durationPillText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 11,
      color: colors.primary,
    },
    durationPillTextError: {
      color: colors.dangerText,
    },
    timeCardsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    timeCard: {
      flex: 1,
      minHeight: 62,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: APP_RADIUS.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      justifyContent: 'center',
    },
    timeCardActive: {
      borderColor: colors.primary,
      borderWidth: 1.5,
      backgroundColor: colors.surfaceSubtle,
    },
    timeCardError: {
      borderColor: colors.danger,
      backgroundColor: colors.inputErrorBg,
    },
    timeCardCaption: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textSecondary,
      marginBottom: 3,
    },
    timeValueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    timeCardValue: {
      fontFamily: APP_FONTS.bold,
      fontSize: 16,
      color: colors.inkPrimary,
    },
    timeCardValueError: {
      color: colors.dangerText,
    },
    timeUnit: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textMuted,
    },
    timeSeparator: {
      width: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    timePickerPanel: {
      marginTop: 10,
      padding: APP_SPACING.md,
      borderRadius: APP_RADIUS.card,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    timePickerPanelHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    timePickerPanelTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    timePickerDoneText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.primary,
    },
    dialRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    dialCol: {
      flex: 1,
      alignItems: 'center',
    },
    dialLabel: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textSecondary,
      marginBottom: 6,
    },
    dialControls: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    dialStepBtn: {
      width: 40,
      height: 40,
      borderRadius: 10,
      backgroundColor: colors.softBlue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dialNumber: {
      fontFamily: APP_FONTS.bold,
      fontSize: 20,
      color: colors.inkPrimary,
      minWidth: 32,
      textAlign: 'center',
    },
    dialColon: {
      fontFamily: APP_FONTS.bold,
      fontSize: 22,
      color: colors.inkPrimary,
      marginTop: 16,
    },
    durationPresetSection: {
      marginTop: 8,
    },
    durationPresetLabel: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textSecondary,
    },
    pressed: {
      opacity: 0.76,
    },
  });

export default ScheduleDateTimePicker;
