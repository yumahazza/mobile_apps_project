import {
  getAuth as getWebAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';

import { getApp } from './firebase-app.web';

const connectedAuthInstances = new WeakSet<Auth>();

export function getAuth(app?: any): Auth {
  const targetApp = app ?? getApp();
  const authInstance = getWebAuth(targetApp);

  if (
    process.env.EXPO_PUBLIC_FIREBASE_USE_EMULATOR === 'true' &&
    !connectedAuthInstances.has(authInstance)
  ) {
    const authUrl =
      process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ||
      'http://127.0.0.1:9099';
    connectAuthEmulator(authInstance, authUrl, { disableWarnings: true });
    connectedAuthInstances.add(authInstance);
  }

  return authInstance;
}

export {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
};

export type FirebaseAuthInstance = ReturnType<typeof getAuth>;
export default getAuth;
