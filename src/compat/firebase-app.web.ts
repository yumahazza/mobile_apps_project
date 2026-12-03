import {
  initializeApp,
  getApps,
  getApp as getWebApp,
  type FirebaseApp,
} from 'firebase/app';

/**
 * Web-only Firebase configuration. Values are injected from the local .env file;
 * never commit real API keys or OAuth client configuration. Native Android uses
 * the owner-provided google-services.json file.
 */
export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID ?? '',
};

function assertWebFirebaseConfig(): void {
  const required: (keyof typeof firebaseConfig)[] = [
    'apiKey',
    'authDomain',
    'projectId',
    'appId',
  ];
  const missing = required.filter((key) => !firebaseConfig[key].trim());
  if (missing.length > 0) {
    throw new Error(
      `Konfigurasi Firebase Web belum lengkap (${missing.join(', ')}). Salin .env.example menjadi .env dan isi konfigurasi Firebase Web milik proyek.`,
    );
  }
}

export function getApp(name?: string): FirebaseApp {
  if (name) return getWebApp(name);
  if (getApps().length > 0) return getApps()[0];
  assertWebFirebaseConfig();
  return initializeApp(firebaseConfig);
}

export function initializeWebFirebase(): FirebaseApp {
  return getApp();
}

export { initializeApp, getApps, type FirebaseApp };
export default getApp;
