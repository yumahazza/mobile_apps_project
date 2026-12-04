import { Platform } from 'react-native';
import { File as ExpoFile, Paths } from 'expo-file-system';
import { doc, getDoc, serverTimestamp, updateDoc } from '@react-native-firebase/firestore';
import {
  DEFAULT_APP_THEME_ID,
  isValidAppThemeId,
  type AppThemeId,
} from '@/constants/themePalettes';
import { getSafeFirestoreDb } from '@/services/firebaseClient';

const THEME_STORAGE_PREFIX = 'ppk_user_theme_';

const memoryThemeByUid = new Map<string, AppThemeId>();

function normalizeUid(uid?: string | null): string {
  return (uid ?? '').trim();
}

function sanitizeFileKey(uid: string): string {
  return uid.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function getCachedMemoryUserTheme(uid?: string | null): AppThemeId {
  const cleanUid = normalizeUid(uid);
  if (!cleanUid) return DEFAULT_APP_THEME_ID;
  return memoryThemeByUid.get(cleanUid) ?? DEFAULT_APP_THEME_ID;
}

export async function readLocalUserTheme(uid?: string | null): Promise<AppThemeId | null> {
  const cleanUid = normalizeUid(uid);
  if (!cleanUid) return null;

  try {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.localStorage) {
        return null;
      }
      const raw = window.localStorage.getItem(`${THEME_STORAGE_PREFIX}${cleanUid}`);
      if (!raw) return null;
      return isValidAppThemeId(raw) ? raw : null;
    }

    const file = new ExpoFile(
      Paths.document,
      `${THEME_STORAGE_PREFIX}${sanitizeFileKey(cleanUid)}.json`,
    );
    if (!file.exists) {
      return null;
    }
    const raw = (await file.text()).trim();
    if (!raw) return null;

    if (isValidAppThemeId(raw)) {
      return raw;
    }
    const parsed = JSON.parse(raw) as { theme?: unknown };
    return isValidAppThemeId(parsed?.theme) ? parsed.theme : null;
  } catch {
    return null;
  }
}

export async function writeLocalUserTheme(
  uid: string,
  themeId: AppThemeId,
): Promise<void> {
  const cleanUid = normalizeUid(uid);
  if (!cleanUid) return;

  memoryThemeByUid.set(cleanUid, themeId);

  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(`${THEME_STORAGE_PREFIX}${cleanUid}`, themeId);
      }
      return;
    }

    const file = new ExpoFile(
      Paths.document,
      `${THEME_STORAGE_PREFIX}${sanitizeFileKey(cleanUid)}.json`,
    );
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    file.write(JSON.stringify({ theme: themeId }));
  } catch {
    // Abaikan kegagalan I/O lokal; state memori tetap aktif
  }
}

export async function readFirestoreUserTheme(
  uid?: string | null,
): Promise<AppThemeId | null> {
  const cleanUid = normalizeUid(uid);
  const db = getSafeFirestoreDb();
  if (!cleanUid || !db) return null;

  try {
    const snap = await getDoc(doc(db, 'users', cleanUid));
    if (!snap.exists()) return null;
    const rawTheme = snap.data()?.theme;
    return isValidAppThemeId(rawTheme) ? rawTheme : null;
  } catch {
    return null;
  }
}

export async function syncFirestoreUserTheme(
  uid: string,
  themeId: AppThemeId,
): Promise<void> {
  const cleanUid = normalizeUid(uid);
  const db = getSafeFirestoreDb();
  if (!cleanUid || !db) return;

  try {
    await updateDoc(doc(db, 'users', cleanUid), {
      theme: themeId,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Sinkronisasi server opsional; cache lokal tetap menjadi sumber utama offline-first
  }
}
