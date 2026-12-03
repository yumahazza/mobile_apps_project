import {
  getFirestore as getWebFirestore,
  initializeFirestore,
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

export function getFirestore(app?: any): Firestore {
  const targetApp = app ?? getApp();
  const cached = initializedFirestoreByApp.get(targetApp);
  if (cached) {
    return cached;
  }

  try {
    const db = initializeFirestore(targetApp, {
      experimentalForceLongPolling: true,
    });
    initializedFirestoreByApp.set(targetApp, db);
    return db;
  } catch {
    const db = getWebFirestore(targetApp);
    initializedFirestoreByApp.set(targetApp, db);
    return db;
  }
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
