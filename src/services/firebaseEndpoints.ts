const FUNCTIONS_BASE_URL =
  'https://asia-southeast2-ppk-praktikum-2a6ab.cloudfunctions.net';

const LOCAL_BACKEND_ENABLED =
  typeof __DEV__ !== 'undefined' &&
  __DEV__ &&
  process.env.EXPO_PUBLIC_USE_LOCAL_BACKEND === 'true';
const LOCAL_BACKEND_BASE_URL = String(
  process.env.EXPO_PUBLIC_LOCAL_BACKEND_URL ?? 'http://localhost:8080',
).trim().replace(/\/+$/, '');

function resolveProductionFunctionUrl(
  configuredValue: string | undefined,
  fallback: string,
): string {
  const candidate = String(configuredValue ?? '').trim().replace(/\/+$/, '');

  // Never let stale localhost/emulator settings override production.
  if (!candidate) return fallback;
  if (!/^https:\/\/[a-z0-9.-]+\.cloudfunctions\.net(?:\/|$)/i.test(candidate)) {
    return fallback;
  }

  return candidate;
}

export const MEMBERSHIPS_API_URL = LOCAL_BACKEND_ENABLED && LOCAL_BACKEND_BASE_URL
  ? `${LOCAL_BACKEND_BASE_URL}/membershipsApi`
  : resolveProductionFunctionUrl(
      process.env.EXPO_PUBLIC_API_BASE_URL,
      `${FUNCTIONS_BASE_URL}/membershipsApi`,
    );

export const ATTENDANCE_API_URL = LOCAL_BACKEND_ENABLED && LOCAL_BACKEND_BASE_URL
  ? `${LOCAL_BACKEND_BASE_URL}/attendanceApi`
  : resolveProductionFunctionUrl(
      process.env.EXPO_PUBLIC_ATTENDANCE_API_URL,
      `${FUNCTIONS_BASE_URL}/attendanceApi`,
    );

export const PAYMENTS_API_URL = LOCAL_BACKEND_ENABLED && LOCAL_BACKEND_BASE_URL
  ? `${LOCAL_BACKEND_BASE_URL}/paymentsApi`
  : resolveProductionFunctionUrl(
      process.env.EXPO_PUBLIC_PAYMENTS_API_URL,
      `${FUNCTIONS_BASE_URL}/paymentsApi`,
    );
