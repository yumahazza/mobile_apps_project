/**
 * Yuma — Client payment service (Sprint 4: S4-Y03 & S4-Y04).
 * Client hanya memanggil endpoint HTTPS yang memverifikasi Firebase ID Token.
 * Tidak ada Midtrans Server Key atau penulisan status payment dari aplikasi.
 */
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Timestamp,
} from '@react-native-firebase/firestore';
import {
  getSafeFirebaseAuth,
  getSafeFirestoreDb,
} from '@/services/firebaseClient';
import { PAYMENTS_API_URL } from '@/services/firebaseEndpoints';
import type {
  CreatePaymentResponse,
  FineRecordContract,
  GetPaymentStatusResponse,
  PaymentAttemptRecord,
  StudentPaymentHistoryItem,
} from '@/types/payment';

const FINES_COLLECTION = 'fines';
const PAYMENT_REQUEST_TIMEOUT_MS = 25_000;

function timestampMillis(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as Timestamp).toMillis === 'function'
  ) {
    return (value as Timestamp).toMillis();
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return 0;
}

async function paymentRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!PAYMENTS_API_URL) {
    throw new Error('Endpoint pembayaran belum dikonfigurasi. Periksa EXPO_PUBLIC_PAYMENTS_API_URL.');
  }

  const user = getSafeFirebaseAuth()?.currentUser;
  if (!user) throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');

  const token = await user.getIdToken();
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), PAYMENT_REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${PAYMENTS_API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    throw new Error(
      isAbort
        ? 'Permintaan ke layanan pembayaran melebihi batas waktu. Periksa koneksi lalu coba lagi.'
        : 'Tidak dapat terhubung ke layanan pembayaran. Pastikan server backend aktif lalu coba lagi.',
    );
  } finally {
    clearTimeout(timeoutHandle);
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof body?.error?.message === 'string'
        ? body.error.message
        : typeof body?.message === 'string'
          ? body.message
          : `Layanan pembayaran gagal (${response.status}).`;
    throw new Error(message);
  }
  return body as T;
}

export async function createPaymentTransaction(
  fineId: string,
  idempotencyKey?: string,
): Promise<CreatePaymentResponse> {
  const normalizedFineId = fineId.trim();
  if (!normalizedFineId) throw new Error('ID tagihan tidak valid.');

  return paymentRequest<CreatePaymentResponse>('/payments/create', {
    method: 'POST',
    body: JSON.stringify({
      fineId: normalizedFineId,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    }),
  });
}

export async function getPaymentStatus(
  paymentId: string,
  refresh = true,
): Promise<GetPaymentStatusResponse> {
  const normalizedId = paymentId.trim();
  if (!normalizedId) throw new Error('ID transaksi tidak valid.');
  return paymentRequest<GetPaymentStatusResponse>(
    `/payments/${encodeURIComponent(normalizedId)}?refresh=${refresh ? 'true' : 'false'}`,
  );
}

export async function listStudentPaymentHistory(): Promise<PaymentAttemptRecord[]> {
  const result = await paymentRequest<{ payments: StudentPaymentHistoryItem[] }>(
    '/payments/history',
  );
  return (Array.isArray(result.payments) ? result.payments : []).map((item) => ({
    ...item,
    id: item.paymentId,
    gatewayStatus: item.gatewayStatus,
    reconciliationRequired: item.reconciliationRequired,
    requiresAction: item.requiresAction,
    rawCreatedAt: item.createdAt,
    rawUpdatedAt: item.updatedAt,
    rawPaidAt: item.paidAt,
  }));
}

export function subscribeToStudentFines(
  studentUid: string,
  onData: (items: FineRecordContract[]) => void,
  onError?: (message: string) => void,
): () => void {
  const uid = studentUid.trim();
  const db = getSafeFirestoreDb();
  if (!uid || !db) {
    onData([]);
    if (!db) onError?.('Cloud Firestore belum siap.');
    return () => undefined;
  }

  const finesQuery = query(
    collection(db, FINES_COLLECTION),
    where('studentId', '==', uid),
  );

  return onSnapshot(
    finesQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((item) => ({
          id: item.id,
          ...(item.data() as Omit<FineRecordContract, 'id'>),
        }))
        .filter((item) => item.studentId === uid)
        .sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt));
      onData(items);
    },
    (error) => onError?.(error.message || 'Gagal memuat tagihan.'),
  );
}

export function subscribeToFine(
  fineId: string,
  studentUid: string,
  onData: (item: FineRecordContract | null) => void,
  onError?: (message: string) => void,
): () => void {
  const id = fineId.trim();
  const uid = studentUid.trim();
  const db = getSafeFirestoreDb();
  if (!id || !uid || !db) {
    onData(null);
    if (!db) onError?.('Cloud Firestore belum siap.');
    return () => undefined;
  }

  return onSnapshot(
    doc(db, FINES_COLLECTION, id),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const item = {
        id: snapshot.id,
        ...(snapshot.data() as Omit<FineRecordContract, 'id'>),
      };
      if (item.studentId !== uid) {
        onData(null);
        onError?.('Tagihan tidak ditemukan pada akun ini.');
        return;
      }
      onData(item);
    },
    (error) => onError?.(error.message || 'Gagal memuat detail tagihan.'),
  );
}

export function formatPaymentRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatPaymentDate(value: unknown): string {
  const millis = timestampMillis(value);
  if (!millis) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(millis));
}
