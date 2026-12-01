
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

let emulatorConnected = false;

export function getAuth(app?: any): Auth {
  const targetApp = app ?? getApp();
  const auth = getWebAuth(targetApp);

  if (
    process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true' &&
    !emulatorConnected
  ) {
    connectAuthEmulator(
      auth,
      'http://127.0.0.1:9099',
      { disableWarnings: true },
    );

    emulatorConnected = true;
  }

  return auth;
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
