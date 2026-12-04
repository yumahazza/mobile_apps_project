/**
 * Yuma — Payment & Fine Pure UI Core (Sprint 4 — S4-Y03, S4-Y04)
 *
 * Modul logika murni tanpa dependensi React Native atau Firebase native SDK
 * sehingga dapat diuji langsung di Node.js maupun dipakai di app mobile/web.
 */

import type {
  FineRecordContract,
  FineStatus,
  PaymentApiErrorResponse,
  PaymentAttemptRecord,
  PaymentStatus,
} from '@/types/payment';

export type FineFilterOption = 'ALL' | FineStatus;
export type PaymentFilterOption = 'ALL' | PaymentStatus;
export type SemanticTone = 'warning' | 'success' | 'danger' | 'neutral';

export interface StudentFineItem extends FineRecordContract {
  createdAtLabel: string | null;
  updatedAtLabel: string | null;
  paidAtLabel: string | null;
  createdAtMillis: number;
  paidAtMillis: number;
  gracePeriodMinutes: number | null;
  lateMinutes: number | null;
  lastPaymentStatus: PaymentStatus | null;
  gatewayStatus: string | null;
  waivedReason: string | null;
}

export interface StudentPaymentAttemptItem extends PaymentAttemptRecord {
  createdAtMillis: number;
  updatedAtMillis: number;
  paidAtMillis: number;
}

export interface StudentFinesSummary {
  totalCount: number;
  unpaidCount: number;
  paidCount: number;
  waivedCount: number;
  totalUnpaidAmount: number;
  totalPaidAmount: number;
}

export interface FinePrimaryActionState {
  mode: 'pay' | 'continue_pending' | 'reconcile_pending' | 'retry' | 'paid' | 'waived';
  canPay: boolean;
  canRefresh: boolean;
  label: string;
  helperText: string;
  activePayment: StudentPaymentAttemptItem | null;
}

const INDONESIAN_MONTHS = [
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

function normalizeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeNullableString(value: unknown): string | null {
  return normalizeOptionalString(value) ?? null;
}

function normalizePositiveInt(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

function normalizeNullableInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round(num);
}

export function normalizeFineStatus(value: unknown): FineStatus {
  if (value === 'paid' || value === 'waived') {
    return value;
  }
  return 'unpaid';
}

export function normalizePaymentStatus(value: unknown): PaymentStatus {
  if (value === 'success' || value === 'failed') {
    return value;
  }
  return 'pending';
}

export function formatIdrCurrency(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  const formattedDigits = String(safeAmount).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp${formattedDigits}`;
}

export function parseTimestampMeta(rawTs: unknown): {
  millis: number;
  formatted: string | null;
} {
  if (rawTs === null || rawTs === undefined || rawTs === '') {
    return { millis: 0, formatted: null };
  }

  let dateObj: Date | null = null;

  if (
    typeof rawTs === 'object' &&
    rawTs !== null &&
    'toDate' in rawTs &&
    typeof (rawTs as { toDate?: unknown }).toDate === 'function'
  ) {
    dateObj = (rawTs as { toDate: () => Date }).toDate();
  } else if (
    typeof rawTs === 'object' &&
    rawTs !== null &&
    'toMillis' in rawTs &&
    typeof (rawTs as { toMillis?: unknown }).toMillis === 'function'
  ) {
    const ms = (rawTs as { toMillis: () => number }).toMillis();
    if (Number.isFinite(ms)) {
      dateObj = new Date(ms);
    }
  } else if (
    typeof rawTs === 'object' &&
    rawTs !== null &&
    'seconds' in rawTs &&
    typeof (rawTs as { seconds?: unknown }).seconds === 'number'
  ) {
    const seconds = (rawTs as { seconds: number }).seconds;
    const nanoseconds =
      'nanoseconds' in rawTs && typeof (rawTs as { nanoseconds?: unknown }).nanoseconds === 'number'
        ? (rawTs as { nanoseconds: number }).nanoseconds
        : 0;
    dateObj = new Date(seconds * 1000 + Math.floor(nanoseconds / 1_000_000));
  } else if (rawTs instanceof Date) {
    dateObj = rawTs;
  } else if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
    dateObj = new Date(rawTs);
  } else if (typeof rawTs === 'string') {
    const trimmed = rawTs.trim();
    const parsedMs = Date.parse(trimmed);
    if (!Number.isNaN(parsedMs)) {
      dateObj = new Date(parsedMs);
    } else {
      return { millis: 0, formatted: trimmed || null };
    }
  }

  if (!dateObj || Number.isNaN(dateObj.getTime())) {
    return { millis: 0, formatted: null };
  }

  const day = dateObj.getDate();
  const month = INDONESIAN_MONTHS[dateObj.getMonth()];
  const year = dateObj.getFullYear();
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');

  return {
    millis: dateObj.getTime(),
    formatted: `${day} ${month} ${year} · ${hh}:${mm} WIB`,
  };
}

export function normalizeFineDocument(
  docId: string,
  raw: Record<string, unknown>,
): StudentFineItem {
  const createdMeta = parseTimestampMeta(raw.createdAt);
  const updatedMeta = parseTimestampMeta(raw.updatedAt);
  const paidMeta = parseTimestampMeta(raw.paidAt);

  const scheduleId = normalizeString(raw.scheduleId);
  const studentId = normalizeString(raw.studentId);
  const lastStatusRaw = raw.lastPaymentStatus;
  const lastPaymentStatus =
    lastStatusRaw === 'pending' || lastStatusRaw === 'success' || lastStatusRaw === 'failed'
      ? lastStatusRaw
      : null;

  return {
    id: normalizeString(raw.id, docId) || docId,
    attendanceId: normalizeString(raw.attendanceId, docId) || docId,
    scheduleId,
    studentId,
    studentName: normalizeOptionalString(raw.studentName),
    nim: normalizeOptionalString(raw.nim),
    laboratoryId: normalizeString(raw.laboratoryId),
    laboratoryName: normalizeOptionalString(raw.laboratoryName),
    courseId: normalizeString(raw.courseId),
    courseName: normalizeOptionalString(raw.courseName),
    className: normalizeOptionalString(raw.className),
    sessionDate: normalizeOptionalString(raw.sessionDate),
    sessionTime: normalizeOptionalString(raw.sessionTime),
    amount: normalizePositiveInt(raw.amount),
    currency: 'IDR',
    status: normalizeFineStatus(raw.status),
    activePaymentId: normalizeNullableString(raw.activePaymentId),
    paidPaymentId: normalizeNullableString(raw.paidPaymentId),
    createdAt: raw.createdAt ?? null,
    updatedAt: raw.updatedAt ?? null,
    paidAt: raw.paidAt ?? null,
    createdAtLabel: createdMeta.formatted,
    updatedAtLabel: updatedMeta.formatted,
    paidAtLabel: paidMeta.formatted,
    createdAtMillis: createdMeta.millis,
    paidAtMillis: paidMeta.millis,
    gracePeriodMinutes: normalizeNullableInt(raw.gracePeriodMinutes),
    lateMinutes: normalizeNullableInt(raw.lateMinutes),
    lastPaymentStatus,
    gatewayStatus: normalizeNullableString(raw.gatewayStatus),
    waivedReason: normalizeNullableString(raw.waivedReason),
  };
}

export function normalizePaymentAttemptDocument(
  docId: string,
  raw: Record<string, unknown>,
): StudentPaymentAttemptItem {
  const createdMeta = parseTimestampMeta(raw.createdAt);
  const updatedMeta = parseTimestampMeta(raw.updatedAt);
  const paidMeta = parseTimestampMeta(raw.paidAt);

  return {
    id: normalizeString(raw.id, docId) || docId,
    fineId: normalizeString(raw.fineId),
    orderId: normalizeString(raw.orderId),
    studentId: normalizeString(raw.studentId),
    studentName: normalizeOptionalString(raw.studentName),
    nim: normalizeOptionalString(raw.nim),
    scheduleId: normalizeString(raw.scheduleId),
    laboratoryId: normalizeString(raw.laboratoryId),
    laboratoryName: normalizeOptionalString(raw.laboratoryName),
    courseId: normalizeString(raw.courseId),
    courseName: normalizeOptionalString(raw.courseName),
    className: normalizeOptionalString(raw.className),
    amount: normalizePositiveInt(raw.amount),
    currency: 'IDR',
    status: normalizePaymentStatus(raw.status),
    gatewayStatus: normalizeNullableString(raw.gatewayStatus),
    redirectUrl: normalizeNullableString(raw.redirectUrl),
    reconciliationRequired: Boolean(raw.reconciliationRequired),
    requiresAction: Boolean(raw.requiresAction),
    createdAt: createdMeta.formatted,
    updatedAt: updatedMeta.formatted,
    paidAt: paidMeta.formatted,
    rawCreatedAt: raw.createdAt ?? null,
    rawUpdatedAt: raw.updatedAt ?? null,
    rawPaidAt: raw.paidAt ?? null,
    createdAtMillis: createdMeta.millis,
    updatedAtMillis: updatedMeta.millis,
    paidAtMillis: paidMeta.millis,
  };
}

const FINE_STATUS_ORDER: Record<FineStatus, number> = {
  unpaid: 0,
  paid: 1,
  waived: 2,
};

export function sortFinesForStudent(
  fines: readonly StudentFineItem[],
): StudentFineItem[] {
  return [...fines].sort((a, b) => {
    const rankDiff = FINE_STATUS_ORDER[a.status] - FINE_STATUS_ORDER[b.status];
    if (rankDiff !== 0) return rankDiff;
    const timeDiff = b.createdAtMillis - a.createdAtMillis;
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  });
}

export function sortPaymentAttemptsNewestFirst(
  attempts: readonly StudentPaymentAttemptItem[],
): StudentPaymentAttemptItem[] {
  return [...attempts].sort((a, b) => {
    const timeDiff =
      (b.updatedAtMillis || b.createdAtMillis) -
      (a.updatedAtMillis || a.createdAtMillis);
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  });
}

export function summarizeStudentFines(
  fines: readonly StudentFineItem[],
): StudentFinesSummary {
  let unpaidCount = 0;
  let paidCount = 0;
  let waivedCount = 0;
  let totalUnpaidAmount = 0;
  let totalPaidAmount = 0;

  fines.forEach((fine) => {
    if (fine.status === 'unpaid') {
      unpaidCount += 1;
      totalUnpaidAmount += fine.amount;
    } else if (fine.status === 'paid') {
      paidCount += 1;
      totalPaidAmount += fine.amount;
    } else if (fine.status === 'waived') {
      waivedCount += 1;
    }
  });

  return {
    totalCount: fines.length,
    unpaidCount,
    paidCount,
    waivedCount,
    totalUnpaidAmount,
    totalPaidAmount,
  };
}

export function filterFinesByStatus(
  fines: readonly StudentFineItem[],
  filter: FineFilterOption,
): StudentFineItem[] {
  if (filter === 'ALL') return [...fines];
  return fines.filter((item) => item.status === filter);
}

export function filterPaymentsByStatus(
  payments: readonly StudentPaymentAttemptItem[],
  filter: PaymentFilterOption,
): StudentPaymentAttemptItem[] {
  if (filter === 'ALL') return [...payments];
  return payments.filter((item) => item.status === filter);
}

export function getFineStatusMeta(status: FineStatus): {
  label: string;
  tone: SemanticTone;
  description: string;
} {
  switch (status) {
    case 'paid':
      return {
        label: 'Lunas',
        tone: 'success',
        description: 'Pembayaran telah diverifikasi melalui Midtrans.',
      };
    case 'waived':
      return {
        label: 'Dibebaskan',
        tone: 'neutral',
        description: 'Tagihan dibebaskan dan tidak perlu dibayar.',
      };
    case 'unpaid':
    default:
      return {
        label: 'Belum Bayar',
        tone: 'warning',
        description: 'Tagihan menunggu penyelesaian pembayaran.',
      };
  }
}

export function getPaymentStatusMeta(
  status: PaymentStatus,
  gatewayStatus?: string | null,
): {
  label: string;
  tone: Exclude<SemanticTone, 'neutral'>;
  hint: string;
} {
  if (status === 'success') {
    return {
      label: 'Berhasil',
      tone: 'success',
      hint: 'Pembayaran diterima dan diverifikasi server.',
    };
  }
  if (status === 'failed') {
    const expired = gatewayStatus === 'expire' || gatewayStatus === 'cancel';
    return {
      label: expired ? 'Kedaluwarsa / Batal' : 'Gagal',
      tone: 'danger',
      hint: expired
        ? 'Batas waktu pembayaran habis atau dibatalkan.'
        : 'Pembayaran gagal diproses oleh gateway.',
    };
  }
  return {
    label: 'Menunggu Pembayaran',
    tone: 'warning',
    hint: 'Selesaikan transaksi pada halaman Midtrans Snap Sandbox.',
  };
}

export function deriveFinePrimaryAction(
  fine: StudentFineItem,
  relatedAttempts: readonly StudentPaymentAttemptItem[] = [],
): FinePrimaryActionState {
  if (fine.status === 'paid') {
    const paidAttempt =
      relatedAttempts.find((item) => item.id === fine.paidPaymentId) ??
      relatedAttempts.find((item) => item.status === 'success') ??
      null;
    return {
      mode: 'paid',
      canPay: false,
      canRefresh: false,
      label: 'Tagihan Lunas',
      helperText: fine.paidAtLabel
        ? `Dibayar pada ${fine.paidAtLabel}`
        : 'Pembayaran sudah diverifikasi server.',
      activePayment: paidAttempt,
    };
  }

  if (fine.status === 'waived') {
    return {
      mode: 'waived',
      canPay: false,
      canRefresh: false,
      label: 'Denda Dibebaskan',
      helperText: fine.waivedReason || 'Tagihan ini dibebaskan oleh pengelola laboratorium.',
      activePayment: null,
    };
  }

  const orderedAttempts = sortPaymentAttemptsNewestFirst(relatedAttempts);
  const activeAttempt =
    (fine.activePaymentId
      ? orderedAttempts.find((item) => item.id === fine.activePaymentId)
      : undefined) ??
    orderedAttempts.find((item) => item.status === 'pending') ??
    null;

  if (activeAttempt && activeAttempt.status === 'pending') {
    if (activeAttempt.reconciliationRequired || !activeAttempt.redirectUrl) {
      return {
        mode: 'reconcile_pending',
        canPay: false,
        canRefresh: true,
        label: 'Periksa Status Transaksi',
        helperText:
          'Transaksi sebelumnya sedang menunggu sinkronisasi status dari Midtrans.',
        activePayment: activeAttempt,
      };
    }

    return {
      mode: 'continue_pending',
      canPay: true,
      canRefresh: true,
      label: 'Lanjutkan Pembayaran',
      helperText: `Terdapat transaksi aktif (${activeAttempt.orderId}).`,
      activePayment: activeAttempt,
    };
  }

  const hasFailedAttempt =
    fine.lastPaymentStatus === 'failed' ||
    orderedAttempts.some((item) => item.status === 'failed');

  if (hasFailedAttempt) {
    return {
      mode: 'retry',
      canPay: true,
      canRefresh: Boolean(fine.activePaymentId),
      label: 'Bayar Ulang',
      helperText: 'Percobaan sebelumnya gagal/kedaluwarsa. Anda dapat membuat transaksi baru.',
      activePayment: orderedAttempts[0] ?? null,
    };
  }

  return {
    mode: 'pay',
    canPay: true,
    canRefresh: false,
    label: 'Bayar Sekarang',
    helperText: 'Anda akan diarahkan ke halaman checkout Midtrans Sandbox.',
    activePayment: null,
  };
}

export function isSafeExternalPaymentUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^https:\/\/[^\s]+$/i.test(trimmed);
}

export function buildFinePaymentIdempotencyKey(fineId: string): string {
  const cleanId = fineId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return `pay_${cleanId}_${Date.now().toString(36)}`;
}

export function mapPaymentApiErrorMessage(status: number, body: unknown): string {
  const errorObj =
    typeof body === 'object' && body !== null && 'error' in body
      ? (body as PaymentApiErrorResponse).error
      : undefined;

  const code = errorObj?.code;
  const rawMessage =
    typeof errorObj?.message === 'string' && errorObj.message.trim()
      ? errorObj.message.trim()
      : typeof (body as { message?: unknown })?.message === 'string'
        ? String((body as { message: string }).message).trim()
        : '';

  switch (code) {
    case 'UNAUTHENTICATED':
      return 'Sesi login tidak valid. Silakan login kembali.';
    case 'FORBIDDEN':
      return 'Anda tidak memiliki akses ke tagihan atau transaksi ini.';
    case 'FINE_NOT_FOUND':
      return 'Data tagihan denda tidak ditemukan.';
    case 'PAYMENT_NOT_FOUND':
      return 'Data transaksi pembayaran tidak ditemukan.';
    case 'FINE_ALREADY_PAID':
      return 'Tagihan denda ini sudah lunas.';
    case 'FINE_WAIVED':
      return 'Tagihan ini sudah dibebaskan dan tidak perlu dibayar.';
    case 'INVALID_FINE_STATE':
      return rawMessage || 'Status tagihan saat ini tidak dapat diproses.';
    case 'GATEWAY_ERROR':
      return rawMessage || 'Koneksi ke Midtrans Sandbox sedang bermasalah. Coba sesaat lagi.';
    case 'AMOUNT_MISMATCH':
      return 'Nominal transaksi tidak cocok dengan tagihan. Hubungi pengelola lab.';
    default:
      if (rawMessage) return rawMessage;
      if (status === 401) return 'Autentikasi dibutuhkan. Silakan login ulang.';
      if (status === 403) return 'Akses ke data pembayaran ditolak.';
      if (status === 404) return 'Data pembayaran tidak ditemukan.';
      if (status >= 500) return 'Server pembayaran mengalami gangguan sementara.';
      return `Permintaan pembayaran gagal (${status}).`;
  }
}
