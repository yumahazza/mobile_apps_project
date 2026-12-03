/**
 * Fritz — Payment Gateway (Midtrans Sandbox) & Fine Verification Contracts (Sprint 4)
 *
 * Kontrak bersama untuk:
 * - Yuma (`S4-Y03`, `S4-Y04`): `paymentClientService.ts`, `FineListScreen`, `FineDetailScreen`, `PaymentHistoryScreen`
 * - Sela (`S4-S05`): `AslabFinanceScreen` & rekap keuangan pada `getAslabDashboard`
 * - Hana (`S4-H04`): integrasi dokumen `fines/{scheduleId_studentId}` yang dibuat saat presensi terlambat
 *
 * CATATAN KEAMANAN:
 * - `MIDTRANS_SERVER_KEY` HANYA berada di server (`functions/`), tidak pernah dikirim ke client.
 * - Setiap endpoint client wajib mengirim header `Authorization: Bearer <Firebase ID Token>`.
 * - UID pemanggil selalu diambil dari verifikasi token di server, bukan dari body request.
 * - Nominal pembayaran selalu diambil dari `fines.amount` di Firestore (integer IDR positif).
 */

export type FineStatus = 'unpaid' | 'paid' | 'waived';

export type PaymentStatus = 'pending' | 'success' | 'failed';

export type PaymentCurrency = 'IDR';

/**
 * Kontrak dokumen `fines/{scheduleId_studentId}` di Cloud Firestore.
 * Dibuat oleh modul presensi Hana (`S4-H04`) dengan status awal `'unpaid'`,
 * dan diperbarui menjadi `'paid'` hanya setelah verifikasi server-to-server Midtrans oleh Fritz (`S4-F03`).
 */
export interface FineRecordContract {
  id: string; // `${scheduleId}_${studentId}`
  attendanceId: string;
  scheduleId: string;
  studentId: string;
  studentName?: string;
  nim?: string;
  laboratoryId: string;
  laboratoryName?: string;
  courseId: string;
  courseName?: string;
  className?: string;
  sessionDate?: string;
  sessionTime?: string;
  amount: number; // integer IDR positif
  currency: PaymentCurrency;
  status: FineStatus;
  activePaymentId?: string | null;
  paidPaymentId: string | null;
  createdAt: unknown;
  updatedAt?: unknown;
  paidAt: unknown | null;
}

/**
 * Kontrak dokumen `payments/{paymentId}` di Cloud Firestore (satu dokumen per payment attempt).
 * Satu `fine` dapat memiliki beberapa attempt historis (`failed`/`expired` lalu retry),
 * tetapi maksimal satu attempt aktif (`pending`) pada satu waktu.
 */
export interface PaymentAttemptRecord {
  id: string;
  fineId: string;
  orderId: string;
  studentId: string;
  studentName?: string;
  nim?: string;
  scheduleId: string;
  laboratoryId: string;
  laboratoryName?: string;
  courseId: string;
  courseName?: string;
  className?: string;
  amount: number; // snapshot integer IDR positif dari `fines.amount`
  currency: PaymentCurrency;
  status: PaymentStatus;
  gatewayStatus: string | null;
  redirectUrl: string | null;
  reconciliationRequired: boolean;
  requiresAction: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  paidAt: string | null;
  rawCreatedAt?: unknown;
  rawUpdatedAt?: unknown;
  rawPaidAt?: unknown;
}

/**
 * Request body untuk `POST /payments/create`
 * Header wajib: `Authorization: Bearer <Firebase ID Token>`
 */
export interface CreatePaymentRequest {
  fineId: string;
  /** Opsional: key idempotensi client untuk mencegah pembuatan transaksi ganda saat double-tap / retry. */
  idempotencyKey?: string;
}

/**
 * Response sukses `POST /payments/create` (200 OK / 201 Created)
 */
export interface CreatePaymentResponse {
  paymentId: string;
  fineId: string;
  orderId: string;
  amount: number;
  currency: PaymentCurrency;
  redirectUrl: string;
  snapToken?: string;
  status: PaymentStatus;
  reusedActiveAttempt: boolean;
}

/**
 * Response sukses `GET /payments/:paymentId` (200 OK)
 * Hanya dapat diakses oleh `studentId` pemilik atau `aslab` yang memegang `courseId` terkait.
 */
export interface GetPaymentStatusResponse {
  paymentId: string;
  fineId: string;
  orderId: string;
  studentId: string;
  scheduleId: string;
  laboratoryId: string;
  courseId: string;
  amount: number;
  currency: PaymentCurrency;
  status: PaymentStatus;
  fineStatus: FineStatus;
  gatewayStatus: string | null;
  redirectUrl: string | null;
  reconciliationRequired: boolean;
  requiresAction: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  paidAt: string | null;
}

/** Safe history item returned by GET /payments/history for the authenticated student. */
export interface StudentPaymentHistoryItem extends GetPaymentStatusResponse {
  courseName?: string;
  className?: string;
  laboratoryName?: string;
  sessionDate?: string;
  sessionTime?: string;
}

/**
 * Format standar error JSON dari endpoint pembayaran (`/payments/*`).
 */
export interface PaymentApiErrorResponse {
  error: {
    code:
      | 'UNAUTHENTICATED'
      | 'FORBIDDEN'
      | 'INVALID_INPUT'
      | 'FINE_NOT_FOUND'
      | 'PAYMENT_NOT_FOUND'
      | 'FINE_ALREADY_PAID'
      | 'FINE_WAIVED'
      | 'INVALID_FINE_STATE'
      | 'GATEWAY_ERROR'
      | 'INVALID_SIGNATURE'
      | 'AMOUNT_MISMATCH'
      | 'ENVIRONMENT_MISMATCH'
      | 'METHOD_NOT_ALLOWED'
      | 'INTERNAL_ERROR';
    message: string;
  };
}

/**
 * Ringkasan keuangan terverifikasi untuk integrasi dashboard Aslab (`S4-S05` milik Sela).
 * Pemasukan (`paidTotal`) dihitung tepat satu kali per `fine` yang berstatus `'paid'`
 * (`paidPaymentId != null`), tidak pernah menjumlah ulang attempt retry.
 */
export interface VerifiedCourseFinanceSummary {
  courseId: string;
  totalBilledAmount: number;
  paidTotal: number;
  outstandingTotal: number;
  paidCount: number;
  unpaidCount: number;
  waivedCount: number;
}
