
const FUNCTIONS_BASE_URL =
  'https://asia-southeast2-ppk-praktikum-2a6ab.cloudfunctions.net';

function resolveProductionFunctionUrl(
  configuredValue: string | undefined,
  fallback: string,
): string {
  const candidate = String(configuredValue ?? '')
    .trim()
    .replace(/\/+$/, '');

  // Jangan gunakan alamat localhost atau Firebase Emulator.
  if (!candidate) return fallback;

  if (
    !/^https:\/\/[a-z0-9.-]+\.cloudfunctions\.net(?:\/|$)/i.test(
      candidate,
    )
  ) {
    return fallback;
  }

  return candidate;
}

export const MEMBERSHIPS_API_URL =
  resolveProductionFunctionUrl(
    process.env.EXPO_PUBLIC_API_BASE_URL,
    `${FUNCTIONS_BASE_URL}/membershipsApi`,
  );

export const ATTENDANCE_API_URL =
  resolveProductionFunctionUrl(
    process.env.EXPO_PUBLIC_ATTENDANCE_API_URL,
    `${FUNCTIONS_BASE_URL}/attendanceApi`,
  );
