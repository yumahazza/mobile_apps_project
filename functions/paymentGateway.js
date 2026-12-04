/**
 * Fritz — Midtrans Sandbox Gateway Adapter (Sprint 4 — S4-F01, S4-F02, S4-F03)
 *
 * Mengelola komunikasi server-to-server yang aman dengan Midtrans Sandbox:
 * - Penjagaan lingkungan Sandbox (`*.sandbox.midtrans.com`, menolak mode production)
 * - Autentikasi HTTP Basic menggunakan Server Key dari environment server
 * - Pembuatan transaksi Snap Sandbox (`POST /snap/v1/transactions`)
 * - Pengecekan status transaksi Core API v2 (`GET /v2/{orderId}/status`)
 * - Verifikasi `signature_key` SHA-512 secara timing-safe (`crypto.timingSafeEqual`)
 * - Pemetaan `transaction_status` + `fraud_status` ke status aplikasi (`pending | success | failed`)
 */

const { Buffer } = require('buffer');
const crypto = require('crypto');

const DEFAULT_SNAP_SANDBOX_BASE_URL = 'https://app.sandbox.midtrans.com';
const DEFAULT_API_SANDBOX_BASE_URL = 'https://api.sandbox.midtrans.com';
const DEFAULT_TIMEOUT_MS = 15000;

class GatewayError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'GatewayError';
    this.code = options.code || 'GATEWAY_ERROR';
    this.httpStatus = options.httpStatus || 502;
    this.isTimeout = Boolean(options.isTimeout);
    this.gatewayStatusCode = options.gatewayStatusCode || null;
  }
}

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isSandboxMidtransUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'app.sandbox.midtrans.com' ||
        parsed.hostname === 'api.sandbox.midtrans.com' ||
        parsed.hostname.endsWith('.sandbox.midtrans.com'))
    );
  } catch {
    return false;
  }
}

/**
 * Membaca dan memvalidasi konfigurasi Midtrans Sandbox dari environment server.
 * Menolak konfigurasi jika Server Key kosong atau mengarah ke environment production.
 */
function resolveGatewayConfig(env = process.env) {
  const isProductionFlag = normalizeString(env.MIDTRANS_IS_PRODUCTION).toLowerCase();
  if (isProductionFlag === 'true' || isProductionFlag === '1') {
    throw new GatewayError(
      'Mode production Midtrans ditolak: Sprint 4 wajib menggunakan Midtrans Sandbox.',
      { code: 'ENVIRONMENT_MISMATCH', httpStatus: 500 },
    );
  }

  const serverKey = normalizeString(env.MIDTRANS_SERVER_KEY);
  if (!serverKey) {
    throw new GatewayError(
      'MIDTRANS_SERVER_KEY belum dikonfigurasi di environment server.',
      { code: 'GATEWAY_ERROR', httpStatus: 500 },
    );
  }
  if (serverKey.startsWith('Mid-server-')) {
    throw new GatewayError(
      'Server Key Production Midtrans ditolak: gunakan Server Key Sandbox (SB-Mid-server-...).',
      { code: 'ENVIRONMENT_MISMATCH', httpStatus: 500 },
    );
  }

  const snapBaseUrl = (
    normalizeString(env.MIDTRANS_SNAP_BASE_URL) || DEFAULT_SNAP_SANDBOX_BASE_URL
  ).replace(/\/+$/, '');
  const apiBaseUrl = (
    normalizeString(env.MIDTRANS_API_BASE_URL) || DEFAULT_API_SANDBOX_BASE_URL
  ).replace(/\/+$/, '');

  if (!isSandboxMidtransUrl(snapBaseUrl) || !isSandboxMidtransUrl(apiBaseUrl)) {
    throw new GatewayError(
      'URL Midtrans harus menggunakan domain resmi HTTPS *.sandbox.midtrans.com.',
      { code: 'ENVIRONMENT_MISMATCH', httpStatus: 500 },
    );
  }

  const rawTimeout = Number.parseInt(String(env.MIDTRANS_HTTP_TIMEOUT_MS || ''), 10);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout >= 1000 && rawTimeout <= 60000
      ? rawTimeout
      : DEFAULT_TIMEOUT_MS;

  return {
    serverKey,
    snapBaseUrl,
    apiBaseUrl,
    timeoutMs,
    environment: 'sandbox',
  };
}

function buildBasicAuthHeader(serverKey) {
  const token = Buffer.from(`${serverKey}:`, 'utf8').toString('base64');
  return `Basic ${token}`;
}

/**
 * Menghitung signature SHA-512 sesuai rumus resmi Midtrans:
 * SHA512(order_id + status_code + gross_amount + server_key)
 */
function computeMidtransSignature({ orderId, statusCode, grossAmount, serverKey }) {
  const raw = `${String(orderId ?? '')}${String(statusCode ?? '')}${String(
    grossAmount ?? '',
  )}${String(serverKey ?? '')}`;
  return crypto.createHash('sha512').update(raw, 'utf8').digest('hex');
}

/**
 * Memverifikasi `signature_key` webhook Midtrans menggunakan perbandingan waktu konstan.
 */
function verifyMidtransSignature(payload, serverKey) {
  if (!payload || typeof payload !== 'object') return false;

  const orderId = normalizeString(payload.order_id);
  const statusCode = normalizeString(String(payload.status_code ?? ''));
  const grossAmount = normalizeString(String(payload.gross_amount ?? ''));
  const providedSig = normalizeString(payload.signature_key).toLowerCase();
  const cleanKey = normalizeString(serverKey);

  if (!orderId || !statusCode || !grossAmount || !providedSig || !cleanKey) {
    return false;
  }

  if (!/^[0-9a-f]{128}$/.test(providedSig)) {
    return false;
  }

  const expectedSig = computeMidtransSignature({
    orderId,
    statusCode,
    grossAmount,
    serverKey: cleanKey,
  }).toLowerCase();

  const expectedBuf = Buffer.from(expectedSig, 'hex');
  const providedBuf = Buffer.from(providedSig, 'hex');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Mengonversi nilai `gross_amount` Midtrans (mis. "5000.00" atau 5000) menjadi integer IDR positif.
 * Mengembalikan `null` jika terdapat pecahan sen non-nol atau nilai tidak valid.
 */
function parseGrossAmountToInt(grossAmount) {
  if (typeof grossAmount === 'number') {
    return Number.isInteger(grossAmount) && grossAmount > 0 ? grossAmount : null;
  }

  if (typeof grossAmount !== 'string') {
    return null;
  }

  const trimmed = grossAmount.trim();
  const match = trimmed.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) {
    return null;
  }

  const whole = Number.parseInt(match[1], 10);
  const decimals = match[2] ? Number.parseInt(match[2], 10) : 0;
  if (!Number.isSafeInteger(whole) || whole <= 0 || decimals !== 0) {
    return null;
  }

  return whole;
}

/**
 * Memetakan `transaction_status` dan `fraud_status` Midtrans ke status internal aplikasi (`S4-F03`):
 * - `settlement` (fraud accept/kosong) atau `capture` + `accept` -> `success`
 * - `pending` -> `pending`
 * - `deny` / `cancel` / `expire` / `failure` (atau `fraud_status === 'deny'`) -> `failed`
 * - `capture` + `challenge` atau status lain/ambigu (`refund`, dll.) -> ditahan sebagai `pending`
 *   dengan `holdForReconciliation: true` (TIDAK pernah otomatis dianggap `success`!).
 */
function mapMidtransStatusToAppStatus(transactionStatus, fraudStatus) {
  const txStatus = normalizeString(transactionStatus).toLowerCase();
  const fStatus = normalizeString(fraudStatus).toLowerCase();

  if (fStatus === 'deny') {
    return {
      appStatus: 'failed',
      gatewayStatus: `${txStatus || 'unknown'}:deny`,
      isTerminal: true,
      holdForReconciliation: false,
      requiresAction: false,
    };
  }

  if (txStatus === 'settlement') {
    if (!fStatus || fStatus === 'accept') {
      return {
        appStatus: 'success',
        gatewayStatus: 'settlement',
        isTerminal: true,
        holdForReconciliation: false,
        requiresAction: false,
      };
    }
    return {
      appStatus: 'pending',
      gatewayStatus: `settlement:${fStatus}`,
      isTerminal: false,
      holdForReconciliation: true,
      requiresAction: fStatus === 'challenge',
    };
  }

  if (txStatus === 'capture') {
    if (fStatus === 'accept') {
      return {
        appStatus: 'success',
        gatewayStatus: 'capture:accept',
        isTerminal: true,
        holdForReconciliation: false,
        requiresAction: false,
      };
    }
    if (fStatus === 'challenge') {
      return {
        appStatus: 'pending',
        gatewayStatus: 'capture:challenge',
        isTerminal: false,
        holdForReconciliation: true,
        requiresAction: true,
      };
    }
    return {
      appStatus: 'pending',
      gatewayStatus: `capture:${fStatus || 'unknown'}`,
      isTerminal: false,
      holdForReconciliation: true,
      requiresAction: false,
    };
  }

  if (txStatus === 'pending') {
    return {
      appStatus: 'pending',
      gatewayStatus: 'pending',
      isTerminal: false,
      holdForReconciliation: false,
      requiresAction: false,
    };
  }

  if (
    txStatus === 'deny' ||
    txStatus === 'cancel' ||
    txStatus === 'expire' ||
    txStatus === 'failure'
  ) {
    return {
      appStatus: 'failed',
      gatewayStatus: txStatus,
      isTerminal: true,
      holdForReconciliation: false,
      requiresAction: false,
    };
  }

  return {
    appStatus: 'pending',
    gatewayStatus: txStatus || 'unknown',
    isTerminal: false,
    holdForReconciliation: true,
    requiresAction: false,
  };
}

async function fetchJsonWithTimeout(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    const body = await response.json().catch(() => ({}));
    return { status: response.status, ok: response.ok, body };
  } catch (error) {
    const isAbort =
      error &&
      (error.name === 'AbortError' ||
        String(error.code || '').includes('ABORT') ||
        String(error.message || '').toLowerCase().includes('timeout') ||
        String(error.message || '').toLowerCase().includes('aborted'));
    if (isAbort) {
      throw new GatewayError(
        'Permintaan ke Midtrans Sandbox melebihi batas waktu (timeout).',
        { code: 'GATEWAY_ERROR', httpStatus: 504, isTimeout: true },
      );
    }
    throw new GatewayError(
      'Gagal menghubungi layanan Midtrans Sandbox.',
      { code: 'GATEWAY_ERROR', httpStatus: 502 },
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Membuat client gateway Midtrans Sandbox dengan dukungan injeksi `fetchImpl` & `env` untuk pengujian.
 */
function createMidtransGatewayClient(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || global.fetch;

  if (typeof fetchImpl !== 'function') {
    throw new GatewayError('Global fetch tidak tersedia pada runtime Node.js ini.');
  }

  return {
    verifyWebhookSignature(payload) {
      const config = resolveGatewayConfig(env);
      return verifyMidtransSignature(payload, config.serverKey);
    },

    async createSnapTransaction({
      orderId,
      grossAmount,
      itemDetails,
      customerDetails,
    }) {
      const config = resolveGatewayConfig(env);

      if (!normalizeString(orderId) || normalizeString(orderId).length > 50) {
        throw new GatewayError('Order ID tidak valid (maksimal 50 karakter).', {
          code: 'INVALID_INPUT',
          httpStatus: 400,
        });
      }
      if (!Number.isInteger(grossAmount) || grossAmount <= 0) {
        throw new GatewayError('Nominal transaksi harus berupa integer IDR positif.', {
          code: 'INVALID_INPUT',
          httpStatus: 400,
        });
      }

      const requestBody = {
        transaction_details: {
          order_id: normalizeString(orderId),
          gross_amount: grossAmount,
        },
        ...(Array.isArray(itemDetails) && itemDetails.length > 0
          ? { item_details: itemDetails }
          : {}),
        ...(customerDetails && typeof customerDetails === 'object'
          ? { customer_details: customerDetails }
          : {}),
      };

      const { status, ok, body } = await fetchJsonWithTimeout(
        fetchImpl,
        `${config.snapBaseUrl}/snap/v1/transactions`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: buildBasicAuthHeader(config.serverKey),
          },
          body: JSON.stringify(requestBody),
        },
        config.timeoutMs,
      );

      if (!ok) {
        const errMessages = Array.isArray(body && body.error_messages)
          ? body.error_messages.join('; ')
          : 'Midtrans Snap menolak pembuatan transaksi.';
        throw new GatewayError(errMessages, {
          code: 'GATEWAY_ERROR',
          httpStatus: status >= 400 && status < 500 ? 400 : 502,
          gatewayStatusCode: String((body && body.status_code) || status),
        });
      }

      const redirectUrl = normalizeString(body && body.redirect_url);
      const snapToken = normalizeString(body && body.token);

      if (!redirectUrl || !isSandboxMidtransUrl(redirectUrl)) {
        throw new GatewayError(
          'Midtrans tidak mengembalikan redirect_url Sandbox yang valid.',
          { code: 'ENVIRONMENT_MISMATCH', httpStatus: 502 },
        );
      }

      return {
        snapToken: snapToken || undefined,
        redirectUrl,
        environment: 'sandbox',
      };
    },

    async fetchTransactionStatus(orderId) {
      const config = resolveGatewayConfig(env);
      const cleanOrderId = normalizeString(orderId);
      if (!cleanOrderId) {
        throw new GatewayError('Order ID wajib diisi untuk verifikasi status.', {
          code: 'INVALID_INPUT',
          httpStatus: 400,
        });
      }

      const { status, ok, body } = await fetchJsonWithTimeout(
        fetchImpl,
        `${config.apiBaseUrl}/v2/${encodeURIComponent(cleanOrderId)}/status`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: buildBasicAuthHeader(config.serverKey),
          },
        },
        config.timeoutMs,
      );

      const gatewayStatusCode = normalizeString(String((body && body.status_code) || status));
      if (status === 404 || gatewayStatusCode === '404') {
        return {
          found: false,
          statusCode: '404',
          environment: 'sandbox',
        };
      }

      if (!ok && status >= 500) {
        throw new GatewayError('Gagal mengambil status transaksi dari Midtrans Sandbox.', {
          code: 'GATEWAY_ERROR',
          httpStatus: 502,
          gatewayStatusCode,
        });
      }

      return {
        found: true,
        environment: 'sandbox',
        statusCode: gatewayStatusCode,
        orderId: normalizeString(body && body.order_id),
        transactionId: normalizeString(body && body.transaction_id),
        grossAmount: body ? body.gross_amount : undefined,
        currency: normalizeString(body && body.currency) || 'IDR',
        paymentType: normalizeString(body && body.payment_type) || null,
        transactionStatus: normalizeString(body && body.transaction_status),
        fraudStatus: normalizeString(body && body.fraud_status) || null,
        settlementTime: normalizeString(body && body.settlement_time) || null,
        transactionTime: normalizeString(body && body.transaction_time) || null,
        expiryTime: normalizeString(body && body.expiry_time) || null,
      };
    },
  };
}

module.exports = {
  GatewayError,
  DEFAULT_SNAP_SANDBOX_BASE_URL,
  DEFAULT_API_SANDBOX_BASE_URL,
  isSandboxMidtransUrl,
  resolveGatewayConfig,
  buildBasicAuthHeader,
  computeMidtransSignature,
  verifyMidtransSignature,
  parseGrossAmountToInt,
  mapMidtransStatusToAppStatus,
  createMidtransGatewayClient,
};
