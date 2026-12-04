import {
  getFirestore as getWebFirestore,
  initializeFirestore,
  connectFirestoreEmulator,
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  writeBatch,
  Timestamp,
  FieldValue,
  type Firestore,
  type WriteBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import { getApp } from './firebase-app.web';

const initializedFirestoreByApp = new WeakMap<object, Firestore>();
const connectedFirestoreEmulators = new WeakSet<Firestore>();

export function getFirestore(app?: any): Firestore {
  const targetApp = app ?? getApp();
  let db = initializedFirestoreByApp.get(targetApp);
  if (!db) {
    try {
      db = initializeFirestore(targetApp, {
        experimentalForceLongPolling: true,
      });
    } catch {
      db = getWebFirestore(targetApp);
    }
    initializedFirestoreByApp.set(targetApp, db);
  }

  if (
    process.env.EXPO_PUBLIC_FIREBASE_USE_EMULATOR === 'true' &&
    !connectedFirestoreEmulators.has(db)
  ) {
    const host =
      process.env.EXPO_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST || '127.0.0.1';
    const port = Number(
      process.env.EXPO_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT || '8081',
    );
    connectFirestoreEmulator(db, host, Number.isFinite(port) ? port : 8081);
    connectedFirestoreEmulators.add(db);
  }

  return db;
}

export {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  writeBatch,
  Timestamp,
  FieldValue,
  type Firestore,
  type WriteBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
};

export default getFirestore;
