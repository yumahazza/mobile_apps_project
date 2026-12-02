import {
  getAuth,
} from '@react-native-firebase/auth';

import {
  getFirestore,
  type Firestore,
} from '@react-native-firebase/firestore';

export type FirebaseAuthInstance = ReturnType<typeof getAuth>;

/**
 * Native Firebase is initialized by the Android Google Services plugin
 * using google-services.json. No emulator connection is configured here.
 */
export function getFirebaseAuth(): FirebaseAuthInstance {
  return getAuth();
}

export function getFirestoreDb(): Firestore {
  return getFirestore();
}

export function getSafeFirestoreDb(): Firestore | null {
  try {
    return getFirestoreDb();
  } catch {
    return null;
  }
}

export function getSafeFirebaseAuth(): FirebaseAuthInstance | null {
  try {
    return getFirebaseAuth();
  } catch {
    return null;
  }
}

export function getSafeAuthUid(): string | null {
  return getSafeFirebaseAuth()?.currentUser?.uid ?? null;
}
