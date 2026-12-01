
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

let emulatorConnected = false;

export function getFirestore(app?: any): Firestore {
  const targetApp = app ?? getApp();
  const db = getWebFirestore(targetApp);

  if (
    process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true' &&
    !emulatorConnected
  ) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    emulatorConnected = true;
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
