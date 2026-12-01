import { Platform } from 'react-native';

import {
  getAuth,
  connectAuthEmulator,
} from '@react-native-firebase/auth';

import {
  getFirestore,
  connectFirestoreEmulator,
  type Firestore,
} from '@react-native-firebase/firestore';

export type FirebaseAuthInstance = ReturnType<typeof getAuth>;

const USE_FIREBASE_EMULATORS =
  process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true';

const FIREBASE_EMULATOR_HOST = '127.0.0.1';

let authEmulatorConfigured = false;
let firestoreEmulatorConfigured = false;

export function getFirebaseAuth(): FirebaseAuthInstance {
  const auth = getAuth();

  if (
    Platform.OS !== 'web' &&
    USE_FIREBASE_EMULATORS &&
    !authEmulatorConfigured
  ) {
    connectAuthEmulator(
      auth,
      `http://${FIREBASE_EMULATOR_HOST}:9099`,
      { disableWarnings: true },
    );

    authEmulatorConfigured = true;
  }

  return auth;
}

export function getFirestoreDb(): Firestore {
  const db = getFirestore();

  if (
    Platform.OS !== 'web' &&
    USE_FIREBASE_EMULATORS &&
    !firestoreEmulatorConfigured
  ) {
    connectFirestoreEmulator(
      db,
      FIREBASE_EMULATOR_HOST,
      8080,
    );

    firestoreEmulatorConfigured = true;
  }

  return db;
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