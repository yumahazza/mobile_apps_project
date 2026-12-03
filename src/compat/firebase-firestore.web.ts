import {
  getFirestore as getWebFirestore,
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

const connectedFirestoreInstances = new WeakSet<Firestore>();

export function getFirestore(app?: any): Firestore {
  const targetApp = app ?? getApp();
  const db = getWebFirestore(targetApp);

  if (
    process.env.EXPO_PUBLIC_FIREBASE_USE_EMULATOR === 'true' &&
    !connectedFirestoreInstances.has(db)
  ) {
    const host =
      process.env.EXPO_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST || '127.0.0.1';
    const port = Number(
      process.env.EXPO_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT || 8080,
    );
    connectFirestoreEmulator(db, host, port);
    connectedFirestoreInstances.add(db);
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
