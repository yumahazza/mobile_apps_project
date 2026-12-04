import { Platform } from 'react-native';
import { File as ExpoFile, Paths } from 'expo-file-system';

const MAX_STORED_READ_IDS = 500;
const STORAGE_PREFIX = 'ppk_notif_read_';

const memoryReadIdsByUser = new Map<string, string[]>();
const hydratedUsers = new Set<string>();
const inflightHydrations = new Map<string, Promise<string[]>>();
const listenersByUser = new Map<string, Set<() => void>>();

const EMPTY_IDS: string[] = [];

function normalizeUid(uid?: string | null): string {
  return (uid ?? '').trim();
}

function sanitizeFileKey(uid: string): string {
  return uid.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function notifyListeners(uid: string): void {
  const listeners = listenersByUser.get(uid);
  if (!listeners) return;
  listeners.forEach((listener) => listener());
}

async function readPersistedIds(uid: string): Promise<string[]> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.localStorage) {
        return [];
      }
      const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string')
        : [];
    }

    const file = new ExpoFile(
      Paths.document,
      `${STORAGE_PREFIX}${sanitizeFileKey(uid)}.json`,
    );
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

async function writePersistedIds(
  uid: string,
  ids: readonly string[],
): Promise<void> {
  const bounded = ids.slice(-MAX_STORED_READ_IDS);
  const payload = JSON.stringify(bounded);
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, payload);
      }
      return;
    }

    const file = new ExpoFile(
      Paths.document,
      `${STORAGE_PREFIX}${sanitizeFileKey(uid)}.json`,
    );
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    file.write(payload);
  } catch {
    // Abaikan kegagalan I/O lokal; state in-memory tetap menjaga konsistensi sesi aktif.
  }
}

export function getReadNotificationIdsSnapshot(uid?: string | null): string[] {
  const normalized = normalizeUid(uid);
  if (!normalized) return EMPTY_IDS;
  return memoryReadIdsByUser.get(normalized) ?? EMPTY_IDS;
}

export async function hydrateReadNotificationIds(
  uid?: string | null,
): Promise<string[]> {
  const normalized = normalizeUid(uid);
  if (!normalized) return EMPTY_IDS;

  if (hydratedUsers.has(normalized)) {
    return memoryReadIdsByUser.get(normalized) ?? EMPTY_IDS;
  }

  const existingPromise = inflightHydrations.get(normalized);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async () => {
    const persisted = await readPersistedIds(normalized);
    const currentInMemory = memoryReadIdsByUser.get(normalized) ?? [];
    const merged = Array.from(new Set([...persisted, ...currentInMemory])).slice(
      -MAX_STORED_READ_IDS,
    );
    memoryReadIdsByUser.set(normalized, merged);
    hydratedUsers.add(normalized);
    inflightHydrations.delete(normalized);
    notifyListeners(normalized);
    return merged;
  })();

  inflightHydrations.set(normalized, task);
  return task;
}

export async function markNotificationIdsReadLocally(
  uid: string | null | undefined,
  ids: readonly string[],
): Promise<void> {
  const normalized = normalizeUid(uid);
  if (!normalized) return;

  const cleanIds = ids.map((id) => id.trim()).filter(Boolean);
  if (cleanIds.length === 0) return;

  if (!hydratedUsers.has(normalized)) {
    await hydrateReadNotificationIds(normalized);
  }

  const existing = memoryReadIdsByUser.get(normalized) ?? [];
  const mergedSet = new Set(existing);
  let changed = false;
  for (const id of cleanIds) {
    if (!mergedSet.has(id)) {
      mergedSet.add(id);
      changed = true;
    }
  }

  if (!changed) return;

  const nextList = Array.from(mergedSet).slice(-MAX_STORED_READ_IDS);
  memoryReadIdsByUser.set(normalized, nextList);
  notifyListeners(normalized);
  await writePersistedIds(normalized, nextList);
}

export function subscribeReadNotificationState(
  uid: string | null | undefined,
  listener: () => void,
): () => void {
  const normalized = normalizeUid(uid);
  if (!normalized) return () => undefined;

  let listeners = listenersByUser.get(normalized);
  if (!listeners) {
    listeners = new Set();
    listenersByUser.set(normalized, listeners);
  }
  listeners.add(listener);

  return () => {
    const current = listenersByUser.get(normalized);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      listenersByUser.delete(normalized);
    }
  };
}
