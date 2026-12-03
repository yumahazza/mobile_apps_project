/** Master kelas praktikum. Kelas selalu terikat pada satu course. */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from '@react-native-firebase/firestore';
import { getFirestoreDb, getSafeAuthUid } from '@/services/firebaseClient';
import { buildPracticumClassId, normalizePracticumClassCode, validatePracticumClassInput } from '@/services/practicumClassCore';

const CLASSES = 'classes';
const COURSES = 'courses';
const USERS = 'users';

export interface PracticumClassRecord {
  id: string;
  courseId: string;
  classCode: string;
  name: string;
  active: boolean;
}


async function ensureAslabCourseAccess(courseId: string): Promise<string> {
  const uid = getSafeAuthUid();
  if (!uid) throw new Error('Silakan login sebagai Aslab.');
  const db = getFirestoreDb();
  const userSnap = await getDoc(doc(db, USERS, uid));
  const user = userSnap.exists() ? userSnap.data() as Record<string, unknown> : {};
  const courseIds = Array.isArray(user.courseIds) ? user.courseIds : [];
  if (user.role !== 'aslab' || !courseIds.includes(courseId)) {
    throw new Error('Akses ditolak. Aslab belum memiliki cakupan untuk mata praktikum ini.');
  }
  return uid;
}

export async function listPracticumClasses(courseId: string, includeArchived = false): Promise<PracticumClassRecord[]> {
  const cleanCourseId = String(courseId ?? '').trim();
  if (!cleanCourseId) return [];
  const db = getFirestoreDb();
  const snapshot = await getDocs(query(collection(db, CLASSES), where('courseId', '==', cleanCourseId)));
  return snapshot.docs
    .map((item) => {
      const data = item.data() as Record<string, unknown>;
      return {
        id: item.id,
        courseId: String(data.courseId ?? ''),
        classCode: String(data.classCode ?? ''),
        name: String(data.name ?? ''),
        active: data.active !== false,
      };
    })
    .filter((item) => includeArchived || item.active)
    .sort((a, b) => a.classCode.localeCompare(b.classCode, 'id'));
}

export async function createPracticumClass(input: {
  courseId: string;
  classCode: string;
  name: string;
}): Promise<string> {
  const validation = validatePracticumClassInput(input);
  if (validation) throw new Error(validation);
  const courseId = input.courseId.trim();
  const uid = await ensureAslabCourseAccess(courseId);
  const db = getFirestoreDb();
  const courseSnap = await getDoc(doc(db, COURSES, courseId));
  if (!courseSnap.exists() || courseSnap.data()?.active === false) throw new Error('Master mata praktikum tidak ditemukan atau nonaktif.');
  const id = buildPracticumClassId(courseId, input.classCode);
  const classRef = doc(db, CLASSES, id);
  const existing = await getDoc(classRef);
  if (existing.exists()) throw new Error('Kode kelas sudah digunakan pada mata praktikum ini.');
  const now = serverTimestamp();
  await setDoc(classRef, {
    id,
    courseId,
    classCode: normalizePracticumClassCode(input.classCode),
    name: input.name.trim(),
    active: true,
    createdBy: uid,
    updatedBy: uid,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export async function updatePracticumClass(
  classId: string,
  patch: { name?: string; active?: boolean },
): Promise<void> {
  const db = getFirestoreDb();
  const classRef = doc(db, CLASSES, classId);
  const snap = await getDoc(classRef);
  if (!snap.exists()) throw new Error('Master kelas tidak ditemukan.');
  const current = snap.data() as Record<string, unknown>;
  const uid = await ensureAslabCourseAccess(String(current.courseId ?? ''));
  const update: Record<string, unknown> = { updatedBy: uid, updatedAt: serverTimestamp() };
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name || name.length > 100) throw new Error('Nama kelas wajib diisi dan maksimal 100 karakter.');
    update.name = name;
  }
  if (patch.active !== undefined) update.active = patch.active;
  if (Object.keys(update).length === 2) throw new Error('Tidak ada perubahan kelas.');
  await updateDoc(classRef, update);
}

export async function getPracticumClass(classId: string): Promise<PracticumClassRecord | null> {
  if (!classId.trim()) return null;
  const snap = await getDoc(doc(getFirestoreDb(), CLASSES, classId));
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, unknown>;
  return {
    id: snap.id,
    courseId: String(data.courseId ?? ''),
    classCode: String(data.classCode ?? ''),
    name: String(data.name ?? ''),
    active: data.active !== false,
  };
}
