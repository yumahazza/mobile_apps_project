const DEFAULT_BACKEND_BASE_URL =
  'https://mobileappsproject-production.up.railway.app';

const LOCAL_BACKEND_ENABLED =
  typeof __DEV__ !== 'undefined' &&
  __DEV__ &&
  process.env.EXPO_PUBLIC_USE_LOCAL_BACKEND === 'true';
const LOCAL_BACKEND_BASE_URL = String(
  process.env.EXPO_PUBLIC_LOCAL_BACKEND_URL ?? 'http://localhost:8080',
).trim().replace(/\/+$/, '');

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '10.0.2.2' ||
    host.endsWith('.local')
  );
}

function resolveProductionFunctionUrl(
  configuredValue: string | undefined,
  fallback: string,
): string {
  const candidate = String(configuredValue ?? '').trim().replace(/\/+$/, '');

  // Never let stale localhost/emulator or insecure http settings override production.
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || isLocalHostname(parsed.hostname)) {
      return fallback;
    }
    return candidate;
  } catch {
    return fallback;
  }
}

const SHARED_BACKEND_BASE_URL = resolveProductionFunctionUrl(
  process.env.EXPO_PUBLIC_BACKEND_URL,
  DEFAULT_BACKEND_BASE_URL,
);

export const MEMBERSHIPS_API_URL = LOCAL_BACKEND_ENABLED && LOCAL_BACKEND_BASE_URL
  ? `${LOCAL_BACKEND_BASE_URL}/membershipsApi`
  : resolveProductionFunctionUrl(
      process.env.EXPO_PUBLIC_API_BASE_URL,
      `${SHARED_BACKEND_BASE_URL}/membershipsApi`,
    );

export const ATTENDANCE_API_URL = LOCAL_BACKEND_ENABLED && LOCAL_BACKEND_BASE_URL
  ? `${LOCAL_BACKEND_BASE_URL}/attendanceApi`
  : resolveProductionFunctionUrl(
      process.env.EXPO_PUBLIC_ATTENDANCE_API_URL,
      `${SHARED_BACKEND_BASE_URL}/attendanceApi`,
    );

export const PAYMENTS_API_URL = LOCAL_BACKEND_ENABLED && LOCAL_BACKEND_BASE_URL
  ? `${LOCAL_BACKEND_BASE_URL}/paymentsApi`
  : resolveProductionFunctionUrl(
      process.env.EXPO_PUBLIC_PAYMENTS_API_URL,
      `${SHARED_BACKEND_BASE_URL}/paymentsApi`,
    );
