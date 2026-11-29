/**
 * Yuma — Payment & Fine Client Service (Sprint 4 — S4-Y03, S4-Y04)
 *
 * Layanan sisi klien untuk Praktikan:
 * - Berlangganan koleksi `fines` & `payments` di Cloud Firestore (`studentId == uid`)
 * - Memanggil backend Fritz (`POST /payments/create`, `GET /payments/:paymentId`) dengan Firebase ID Token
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
} from '@react-native-firebase/firestore';
import {
  getSafeFirebaseAuth,
  getSafeFirestoreDb,
} from '@/services/firebaseClient';
import type {
  CreatePaymentRequest,
  CreatePaymentResponse,
  GetPaymentStatusResponse,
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
const PAYMENTS_COLLECTION = 'payments';

export function getPaymentApiBaseUrl(): string {
  const configured =
    process.env.EXPO_PUBLIC_PAYMENT_API_BASE_URL ||
    process.env.EXPO_PUBLIC_API_BASE_URL ||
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

export function subscribeToStudentFines(
  studentUid: string,
  onUpdate: (fines: StudentFineItem[]) => void,
  onError?: (message: string) => void,
): () => void {
  const uid = studentUid.trim();
  const db = getSafeFirestoreDb();
  if (!uid || !db) {
    onUpdate([]);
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
  const db = getSafeFirestoreDb();
  if (!uid || !db) {
    onUpdate([]);
    return () => {};
  }

  const paymentsQuery = query(
    collection(db, PAYMENTS_COLLECTION),
    where('studentId', '==', uid),
  );

  return onSnapshot(
    paymentsQuery,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        normalizePaymentAttemptDocument(
          docSnap.id,
          (docSnap.data() || {}) as Record<string, unknown>,
        ),
      );
      onUpdate(sortPaymentAttemptsNewestFirst(items));
    },
    (err) => {
      onError?.(mapFirestoreReadError(err, 'riwayat pembayaran'));
    },
  );
}

async function requestPaymentApi<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const baseUrl = getPaymentApiBaseUrl();
  if (!baseUrl) {
    throw new Error(
      'Endpoint backend pembayaran belum dikonfigurasi (EXPO_PUBLIC_PAYMENT_API_BASE_URL / EXPO_PUBLIC_API_BASE_URL).',
    );
  }

  const user = getSafeFirebaseAuth()?.currentUser;
  if (!user) {
    throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');
  }

  const token = await user.getIdToken();
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(mapPaymentApiErrorMessage(response.status, body));
  }

  return body as T;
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

  return requestPaymentApi<CreatePaymentResponse>('/payments/create', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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
  return requestPaymentApi<GetPaymentStatusResponse>(
    `/payments/${encodeURIComponent(cleanPaymentId)}?refresh=${queryFlag}`,
    { method: 'GET' },
  );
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
