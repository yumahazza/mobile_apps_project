/**
 * Pure authorization helpers for session-control actions.
 * The Firebase Auth UID is the only trusted caller identity.
 */
export function resolveSessionAssistantUid(
  authenticatedUid: string | null | undefined,
  requestedUid?: string,
): string {
  const authUid = typeof authenticatedUid === 'string'
    ? authenticatedUid.trim()
    : '';

  if (!authUid) {
    throw new Error(
      'Autentikasi Firebase diperlukan. Silakan login kembali.',
    );
  }

  const suppliedUid = typeof requestedUid === 'string'
    ? requestedUid.trim()
    : '';

  if (suppliedUid && suppliedUid !== authUid) {
    throw new Error(
      'Akses ditolak: identitas asisten tidak sesuai dengan akun yang sedang login.',
    );
  }

  return authUid;
}
