/**
 * Pure date parsing, partitioning, and calendar grid utilities for practicum schedules.
 * Uses local calendar dates (YYYY-MM-DD) so WIB (+07:00) users never hit UTC day-shift bugs.
 */

const INDONESIAN_MONTH_MAP: Record<string, number> = {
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
  agt: 7,
  agustus: 7,
  aug: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oct: 9,
  oktober: 9,
  nov: 10,
  november: 10,
  des: 11,
  dec: 11,
  desember: 11,
};

export const INDONESIAN_MONTHS_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const INDONESIAN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export const INDONESIAN_DAYS_FULL = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export const INDONESIAN_DAYS_SHORT = [
  'Min',
  'Sen',
  'Sel',
  'Rab',
  'Kam',
  'Jum',
  'Sab',
] as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toLocalDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function dateKeyToLocalDate(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Parses schedule.date in ISO (YYYY-MM-DD), Indonesian text ("29 Nov 2026", "2 Desember 2026"),
 * or slash/dash DD/MM/YYYY format into a normalized YYYY-MM-DD key.
 */
export function parseScheduleDateKey(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  // ISO: YYYY-MM-DD (optionally with trailing timestamp)
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const candidate = new Date(year, month, day);
    if (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month &&
      candidate.getDate() === day
    ) {
      return toLocalDateKey(candidate);
    }
    return null;
  }

  // Indonesian / English textual: "29 Nov 2026" or "2 Desember 2026"
  const textMatch = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(trimmed);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const monthIdx = INDONESIAN_MONTH_MAP[textMatch[2].toLowerCase()];
    const year = Number(textMatch[3]);
    if (monthIdx !== undefined) {
      const candidate = new Date(year, monthIdx, day);
      if (
        candidate.getFullYear() === year &&
        candidate.getMonth() === monthIdx &&
        candidate.getDate() === day
      ) {
        return toLocalDateKey(candidate);
      }
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    const year = Number(dmyMatch[3]);
    const candidate = new Date(year, month, day);
    if (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month &&
      candidate.getDate() === day
    ) {
      return toLocalDateKey(candidate);
    }
  }

  return null;
}

export function diffCalendarDays(fromDateKey: string, toDateKey: string): number {
  const from = dateKeyToLocalDate(fromDateKey);
  const to = dateKeyToLocalDate(toDateKey);
  if (!from || !to) return 0;
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function formatShortIndonesianDate(dateKey: string): string {
  const date = dateKeyToLocalDate(dateKey);
  if (!date) return dateKey;
  return `${date.getDate()} ${INDONESIAN_MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatFullIndonesianDate(dateKey: string): string {
  const date = dateKeyToLocalDate(dateKey);
  if (!date) return dateKey;
  const dayName = INDONESIAN_DAYS_FULL[date.getDay()];
  const monthName = INDONESIAN_MONTHS_FULL[date.getMonth()];
  return `${dayName}, ${date.getDate()} ${monthName} ${date.getFullYear()}`;
}

export function formatNextPracticumLabel(
  nextDateKey: string,
  daysUntilNext: number,
): string {
  const shortDate = formatShortIndonesianDate(nextDateKey);
  if (daysUntilNext === 1) {
    return `Besok, ${shortDate}`;
  }
  if (daysUntilNext > 1) {
    return `${daysUntilNext} hari lagi · ${shortDate}`;
  }
  return shortDate;
}

export interface HomeSchedulePartition<T> {
  todayKey: string;
  todaySchedules: T[];
  nextDateKey: string | null;
  nextDaySchedules: T[];
  daysUntilNext: number;
}

/**
 * Splits schedules for Home screen:
 * 1. `todaySchedules`: only practicums scheduled on `referenceDate` (today).
 * 2. `nextDaySchedules`: only practicums on the single nearest future date that has at least one practicum.
 *    Later dates (e.g. next week / next month) are intentionally excluded from Home.
 */
export function partitionHomeSchedules<
  T extends { date: string; time: string },
>(schedules: readonly T[], referenceDate: Date = new Date()): HomeSchedulePartition<T> {
  const todayKey = toLocalDateKey(referenceDate);
  const todaySchedules: T[] = [];
  const futureByDate = new Map<string, T[]>();

  for (const item of schedules) {
    const key = parseScheduleDateKey(item.date);
    if (!key) continue;

    if (key === todayKey) {
      todaySchedules.push(item);
    } else if (key > todayKey) {
      const existing = futureByDate.get(key);
      if (existing) {
        existing.push(item);
      } else {
        futureByDate.set(key, [item]);
      }
    }
  }

  const sortByTime = (a: T, b: T) => a.time.localeCompare(b.time);
  todaySchedules.sort(sortByTime);

  const sortedFutureDates = Array.from(futureByDate.keys()).sort();
  const nextDateKey = sortedFutureDates[0] ?? null;
  const nextDaySchedules = nextDateKey
    ? [...(futureByDate.get(nextDateKey) ?? [])].sort(sortByTime)
    : [];
  const daysUntilNext = nextDateKey ? diffCalendarDays(todayKey, nextDateKey) : 0;

  return {
    todayKey,
    todaySchedules,
    nextDateKey,
    nextDaySchedules,
    daysUntilNext,
  };
}

export interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

/**
 * Builds a complete week-aligned month grid (Sunday to Saturday) for the given year & 0-based month.
 */
export function buildMonthCalendarGrid(
  year: number,
  monthIndex: number,
): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startWeekday = firstOfMonth.getDay(); // 0 = Sun ... 6 = Sat
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, monthIndex, 1 - startWeekday + i);
    cells.push({
      dateKey: toLocalDateKey(cellDate),
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function addCalendarDays(dateKey: string, deltaDays: number): string {
  const base = dateKeyToLocalDate(dateKey);
  if (!base) return dateKey;
  const shifted = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + deltaDays,
  );
  return toLocalDateKey(shifted);
}

/**
 * Generates weekly practicum dates starting from `startDateKey` for `sessionCount` sessions.
 * Example: start 2026-12-01 + 7 sessions -> 2026-12-01, 2026-12-08, ..., 2027-01-12.
 */
export function computeWeeklySessionDates(
  startDateKey: string,
  sessionCount: number,
): string[] {
  const safeCount = Math.max(1, Math.min(52, Math.floor(sessionCount || 1)));
  if (!dateKeyToLocalDate(startDateKey)) return [];
  const dates: string[] = [];
  for (let i = 0; i < safeCount; i++) {
    dates.push(addCalendarDays(startDateKey, i * 7));
  }
  return dates;
}

export function computeWeeklyEndDateKey(
  startDateKey: string,
  sessionCount: number,
): string {
  const safeCount = Math.max(1, Math.min(52, Math.floor(sessionCount || 1)));
  return addCalendarDays(startDateKey, (safeCount - 1) * 7);
}

export function getIndonesianWeekdayName(dateKey: string): string {
  const date = dateKeyToLocalDate(dateKey);
  if (!date) return '';
  return INDONESIAN_DAYS_FULL[date.getDay()];
}

export function formatMinutesToHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${pad2(hours)}:${pad2(minutes)}`;
}

export function parseTimeRange(rawTime?: string | null): {
  startMinutes: number;
  endMinutes: number;
} {
  const fallback = { startMinutes: 8 * 60, endMinutes: 10 * 60 };
  if (!rawTime) return fallback;
  const match =
    /^([01]\d|2[0-3]):([0-5]\d)\s*[-–]\s*([01]\d|2[0-3]):([0-5]\d)$/.exec(
      rawTime.trim(),
    );
  if (!match) return fallback;
  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const endMinutes = Number(match[3]) * 60 + Number(match[4]);
  return { startMinutes, endMinutes };
}

export function formatTimeRange(
  startMinutes: number,
  endMinutes: number,
): string {
  return `${formatMinutesToHHmm(startMinutes)} - ${formatMinutesToHHmm(endMinutes)}`;
}

export function formatDurationLabel(durationMinutes: number): string {
  if (durationMinutes <= 0) return 'Waktu selesai harus setelah waktu mulai';
  const hours = Math.floor(durationMinutes / 60);
  const mins = durationMinutes % 60;
  if (hours > 0 && mins > 0) return `${hours} jam ${mins} menit`;
  if (hours > 0) return `${hours} jam`;
  return `${mins} menit`;
}

export interface PracticumSessionLike {
  id: string;
  courseName: string;
  className: string;
  assistantId?: string;
  status: string;
  seriesId?: string | null;
  totalSessions?: number | null;
}

export interface StudentAttendanceLike {
  scheduleId: string;
  status: 'Hadir' | 'Izin' | 'Alfa';
}

export interface StudentPracticumAttendanceStats {
  totalSessions: number;
  hadirCount: number;
  izinCount: number;
  alfaCount: number;
  upcomingCount: number;
  hadirPercentage: number;
  izinPercentage: number;
  alfaPercentage: number;
}

function normalizeTextKey(value?: string | null): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Computes a student's attendance breakdown (Hadir, Izin, Alfa & percentages) across
 * all sessions belonging to the same practicum as `targetSchedule`.
 * - Groups by `seriesId` when present; otherwise falls back to matching courseName + className + assistantId.
 * - Percentages of Hadir, Izin, and Alfa are always calculated against the practicum's total session count.
 * - Upcoming sessions (`BELUM_DIBUKA` / `DIBUKA` without a record) are tracked separately in `upcomingCount`
 *   so they are not falsely counted as Alfa before the session finishes.
 */
export function calculateStudentPracticumAttendance(
  targetSchedule: PracticumSessionLike,
  allEnrolledSchedules: readonly PracticumSessionLike[],
  studentHistory: readonly StudentAttendanceLike[],
): StudentPracticumAttendanceStats {
  const targetSeriesId = targetSchedule.seriesId?.trim() || '';
  const targetCourse = normalizeTextKey(targetSchedule.courseName);
  const targetClass = normalizeTextKey(targetSchedule.className);
  const targetAssistant = (targetSchedule.assistantId ?? '').trim();

  const matchedSessions = allEnrolledSchedules.filter((item) => {
    if (targetSeriesId) {
      return (item.seriesId?.trim() || '') === targetSeriesId;
    }
    const sameCourse = normalizeTextKey(item.courseName) === targetCourse;
    const sameClass = normalizeTextKey(item.className) === targetClass;
    const sameAssistant =
      !targetAssistant || (item.assistantId ?? '').trim() === targetAssistant;
    return sameCourse && sameClass && sameAssistant;
  });

  const sessions = matchedSessions.some((s) => s.id === targetSchedule.id)
    ? matchedSessions
    : [targetSchedule, ...matchedSessions];

  const declaredTotal =
    typeof targetSchedule.totalSessions === 'number' &&
    targetSchedule.totalSessions > 0
      ? Math.floor(targetSchedule.totalSessions)
      : 0;
  const totalSessions = Math.max(sessions.length, declaredTotal, 1);

  const statusByScheduleId = new Map<string, 'Hadir' | 'Izin' | 'Alfa'>();
  for (const record of studentHistory) {
    if (!statusByScheduleId.has(record.scheduleId)) {
      statusByScheduleId.set(record.scheduleId, record.status);
    }
  }

  let hadirCount = 0;
  let izinCount = 0;
  let alfaCount = 0;
  let upcomingCount = 0;

  for (const session of sessions) {
    const recordStatus = statusByScheduleId.get(session.id);
    if (recordStatus === 'Hadir') {
      hadirCount += 1;
    } else if (recordStatus === 'Izin') {
      izinCount += 1;
    } else if (recordStatus === 'Alfa' || session.status === 'SELESAI') {
      alfaCount += 1;
    } else {
      upcomingCount += 1;
    }
  }

  // Account for any declared sessions not yet present in matched list as upcoming.
  const remainingDeclared = Math.max(
    0,
    totalSessions - (hadirCount + izinCount + alfaCount + upcomingCount),
  );
  upcomingCount += remainingDeclared;

  const toPct = (count: number) => Math.round((count / totalSessions) * 100);

  return {
    totalSessions,
    hadirCount,
    izinCount,
    alfaCount,
    upcomingCount,
    hadirPercentage: toPct(hadirCount),
    izinPercentage: toPct(izinCount),
    alfaPercentage: toPct(alfaCount),
  };
}
