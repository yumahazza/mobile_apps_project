/**
 * Yuma — Payment & Fine Client Service (Sprint 4 — S4-Y03, S4-Y04)
 *
 * Layanan sisi klien untuk Praktikan:
 * - Berlangganan koleksi `fines` di Cloud Firestore (`studentId == uid`)
 * - Mengambil riwayat pembayaran via endpoint HTTPS `GET /payments/history` (verifikasi ID Token)
 * - Memanggil backend (`POST /payments/create`, `GET /payments/:paymentId`) dengan Firebase ID Token
 * - Membuka URL Midtrans Snap Sandbox melalui `expo-web-browser`
 */

import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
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
  CreatePaymentRequest,
  CreatePaymentResponse,
  FineRecordContract,
  GetPaymentStatusResponse,
  PaymentAttemptRecord,
  StudentPaymentHistoryItem,
} from '@/types/payment';
import {
  isSafeExternalPaymentUrl,
  mapPaymentApiErrorMessage,
  normalizeFineDocument,
  normalizePaymentAttemptDocument,
  sortFinesForStudent,
  sortPaymentAttemptsNewestFirst,
  type StudentFineItem,
  type StudentPaymentAttemptItem,
} from '@/services/paymentUiCore';

const FINES_COLLECTION = 'fines';
const PAYMENT_REQUEST_TIMEOUT_MS = 25_000;

const paymentHistoryRefreshListeners = new Set<() => void>();

function notifyPaymentHistorySubscribers(): void {
  paymentHistoryRefreshListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore listener error
    }
  });
}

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

export function getPaymentApiBaseUrl(): string {
  const configured =
    process.env.EXPO_PUBLIC_PAYMENT_API_BASE_URL ||
    PAYMENTS_API_URL ||
    '';
  return String(configured).trim().replace(/\/+$/, '');
}

function mapFirestoreReadError(err: unknown, resourceLabel: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  if (code.includes('permission-denied')) {
    return `Akses ke koleksi ${resourceLabel} ditolak oleh Firestore Rules. Pastikan aturan Sprint 4 sudah diterapkan.`;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return `Gagal memuat data ${resourceLabel}.`;
}

async function requestPaymentApi<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const baseUrl = getPaymentApiBaseUrl();
  if (!baseUrl) {
    throw new Error(
      'Endpoint backend pembayaran belum dikonfigurasi (EXPO_PUBLIC_PAYMENTS_API_URL).',
    );
  }

  const user = getSafeFirebaseAuth()?.currentUser;
  if (!user) {
    throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');
  }

  const token = await user.getIdToken();
<<<<<<< HEAD
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
=======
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
>>>>>>> a52c0cc82fd07484f9e4625f67133d7bbb5f8f68

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(mapPaymentApiErrorMessage(response.status, body));
  }

  return body as T;
}

export async function listStudentPaymentHistory(): Promise<PaymentAttemptRecord[]> {
  const result = await requestPaymentApi<{ payments: StudentPaymentHistoryItem[] }>(
    '/payments/history',
    { method: 'GET' },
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
  onUpdate: (fines: StudentFineItem[]) => void,
  onError?: (message: string) => void,
): () => void {
  const uid = studentUid.trim();
  const db = getSafeFirestoreDb();
  if (!uid || !db) {
    onUpdate([]);
    if (!db) onError?.('Cloud Firestore belum siap.');
    return () => {};
  }

  const finesQuery = query(
    collection(db, FINES_COLLECTION),
    where('studentId', '==', uid),
  );

  return onSnapshot(
    finesQuery,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        normalizeFineDocument(
          docSnap.id,
          (docSnap.data() || {}) as Record<string, unknown>,
        ),
      );
      onUpdate(sortFinesForStudent(items));
    },
    (err) => {
      onError?.(mapFirestoreReadError(err, 'tagihan denda'));
    },
  );
}

export function subscribeToFineById(
  fineId: string,
  studentUid: string,
  onUpdate: (fine: StudentFineItem | null) => void,
  onError?: (message: string) => void,
): () => void {
  const cleanFineId = fineId.trim();
  const uid = studentUid.trim();
  const db = getSafeFirestoreDb();
  if (!cleanFineId || !uid || !db) {
    onUpdate(null);
    if (!db) onError?.('Cloud Firestore belum siap.');
    return () => {};
  }

  const fineRef = doc(db, FINES_COLLECTION, cleanFineId);

  return onSnapshot(
    fineRef,
    (docSnap) => {
      if (!docSnap.exists()) {
        onUpdate(null);
        return;
      }
      const data = (docSnap.data() || {}) as Record<string, unknown>;
      const mapped = normalizeFineDocument(docSnap.id, data);
      if (mapped.studentId && mapped.studentId !== uid) {
        onError?.('Tagihan ini bukan milik akun yang sedang login.');
        onUpdate(null);
        return;
      }
      onUpdate(mapped);
    },
    (err) => {
      onError?.(mapFirestoreReadError(err, 'detail tagihan'));
    },
  );
}

export function subscribeToStudentPayments(
  studentUid: string,
  onUpdate: (payments: StudentPaymentAttemptItem[]) => void,
  onError?: (message: string) => void,
): () => void {
  const uid = studentUid.trim();
  if (!uid) {
    onUpdate([]);
    return () => {};
  }

  let disposed = false;

  const loadHistory = async () => {
    try {
      const records = await listStudentPaymentHistory();
      if (disposed) return;
      const normalized = records.map((item) =>
        normalizePaymentAttemptDocument(
          item.id,
          item as unknown as Record<string, unknown>,
        ),
      );
      onUpdate(sortPaymentAttemptsNewestFirst(normalized));
    } catch (err) {
      if (disposed) return;
      onError?.(mapFirestoreReadError(err, 'riwayat pembayaran'));
    }
  };

  void loadHistory();

  const onRefreshEvent = () => {
    void loadHistory();
  };
  paymentHistoryRefreshListeners.add(onRefreshEvent);

  const db = getSafeFirestoreDb();
  const unsubscribeFines = db
    ? onSnapshot(
        query(collection(db, FINES_COLLECTION), where('studentId', '==', uid)),
        () => {
          void loadHistory();
        },
        () => {
          // ignore fine watcher error here; main fine hook handles fine errors
        },
      )
    : () => {};

  return () => {
    disposed = true;
    paymentHistoryRefreshListeners.delete(onRefreshEvent);
    unsubscribeFines();
  };
}

export async function createPaymentAttempt(
  fineId: string,
  idempotencyKey?: string,
): Promise<CreatePaymentResponse> {
  const cleanFineId = fineId.trim();
  if (!cleanFineId) {
    throw new Error('ID tagihan tidak valid.');
  }

  const payload: CreatePaymentRequest = {
    fineId: cleanFineId,
    ...(idempotencyKey?.trim() ? { idempotencyKey: idempotencyKey.trim() } : {}),
  };

  const result = await requestPaymentApi<CreatePaymentResponse>('/payments/create', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  notifyPaymentHistorySubscribers();
  return result;
}

export async function fetchPaymentStatus(
  paymentId: string,
  refresh = true,
): Promise<GetPaymentStatusResponse> {
  const cleanPaymentId = paymentId.trim();
  if (!cleanPaymentId) {
    throw new Error('ID transaksi pembayaran tidak valid.');
  }

  const queryFlag = refresh ? 'true' : 'false';
  const result = await requestPaymentApi<GetPaymentStatusResponse>(
    `/payments/${encodeURIComponent(cleanPaymentId)}?refresh=${queryFlag}`,
    { method: 'GET' },
  );
  notifyPaymentHistorySubscribers();
  return result;
}

export const createPaymentTransaction = createPaymentAttempt;
export const getPaymentStatus = fetchPaymentStatus;

export function subscribeToFine(
  fineId: string,
  studentUid: string,
  onData: (item: FineRecordContract | null) => void,
  onError?: (message: string) => void,
): () => void {
  return subscribeToFineById(fineId, studentUid, onData, onError);
}

export async function openMidtransCheckoutUrl(redirectUrl: string): Promise<void> {
  if (!isSafeExternalPaymentUrl(redirectUrl)) {
    throw new Error('URL checkout Midtrans tidak valid atau tidak menggunakan HTTPS.');
  }

  try {
    await WebBrowser.openBrowserAsync(redirectUrl.trim(), {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      enableBarCollapsing: true,
      showTitle: true,
    });
  } catch {
    const supported = await Linking.canOpenURL(redirectUrl.trim());
    if (!supported) {
      throw new Error('Perangkat tidak dapat membuka halaman checkout Midtrans.');
    }
    await Linking.openURL(redirectUrl.trim());
  }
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
