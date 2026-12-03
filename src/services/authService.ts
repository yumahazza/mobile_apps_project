
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from '@react-native-firebase/auth';

import { getFirebaseAuth, getFirestoreDb } from '@/services/firebaseClient';

import {
  collection,
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
} from '@react-native-firebase/firestore';

import type { User, UserRole } from '@/data/users';

interface RegisterProfile {
  name: string;
  nim?: string;
  department?: string;
}

export async function registerWithEmail(
  email: string,
  password: string,
  profile: RegisterProfile,
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = profile.name.trim();

  if (!normalizedName) {
    throw new Error('Nama wajib diisi.');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Format email tidak valid.');
  }

  if (password.length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }

  const credential = await createUserWithEmailAndPassword(
    getFirebaseAuth(),
    normalizedEmail,
    password,
  );

  const uid = credential.user.uid;
  const userRef = doc(collection(getFirestoreDb(), 'users'), uid);

  try {
    await setDoc(userRef, {
      uid,
      name: normalizedName,
      email: credential.user.email ?? normalizedEmail,
      role: 'student',
      ...(profile.nim?.trim()
        ? { nim: profile.nim.trim() }
        : {}),
      ...(profile.department?.trim()
        ? { department: profile.department.trim() }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    throw new Error(
      'Akun Firebase berhasil dibuat, tetapi profil gagal ' +
        'disimpan ke Firestore. Periksa koneksi dan aturan ' +
        'keamanan Firestore sebelum mencoba login kembali.',
    );
  }
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<void> {
  await signInWithEmailAndPassword(
    getFirebaseAuth(),
    email.trim().toLowerCase(),
    password,
  );
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(getFirebaseAuth());
}

export async function getUserProfile(
  uid: string,
): Promise<User> {
  const userRef = doc(
    collection(getFirestoreDb(), 'users'),
    uid,
  );

  const snapshot = await getDoc(userRef);

  if (!snapshot.exists()) {
    throw new Error(
      'Profil pengguna belum ditemukan di Firestore.',
    );
  }

  const data = snapshot.data();

  if (
    typeof data.name !== 'string' ||
    typeof data.email !== 'string' ||
    !['aslab', 'assistant', 'student'].includes(data.role)
  ) {
    throw new Error(
      'Data profil pengguna tidak valid.',
    );
  }

  const role = data.role as UserRole;

  const courseIds =
    role === 'aslab' && Array.isArray(data.courseIds)
      ? data.courseIds.filter(
          (id: unknown): id is string =>
            typeof id === 'string',
        )
      : [];

  return {
    id: snapshot.id,
    name: data.name,
    email: data.email,
    role,
    ...(typeof data.nim === 'string'
      ? { nim: data.nim }
      : {}),
    ...(typeof data.department === 'string'
      ? { department: data.department }
      : {}),
    ...(role === 'aslab' ? { courseIds } : {}),
  };
}
