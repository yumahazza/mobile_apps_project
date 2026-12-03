/** Read-only course catalog for Asprak schedule creation and course pickers. */
import {
  collection,
  onSnapshot,
} from '@react-native-firebase/firestore';
import { getSafeFirestoreDb } from '@/services/firebaseClient';

export interface CourseOption {
  id: string;
  name: string;
  code: string;
  active: boolean;
}

function mapCourse(id: string, raw: Record<string, unknown>): CourseOption {
  return {
    id,
    name: typeof raw.name === 'string' ? raw.name.trim() : id,
    code: typeof raw.code === 'string' ? raw.code.trim() : '',
    active: raw.active !== false,
  };
}

export function subscribeToActiveCourses(
  onData: (courses: CourseOption[]) => void,
  onError?: (message: string) => void,
): () => void {
  const db = getSafeFirestoreDb();
  if (!db) {
    onData([]);
    onError?.('Cloud Firestore belum siap.');
    return () => undefined;
  }

  return onSnapshot(
    collection(db, 'courses'),
    (snapshot) => {
      const courses = snapshot.docs
        .map((item) => mapCourse(item.id, item.data() as Record<string, unknown>))
        .filter((item) => item.active)
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));
      onData(courses);
    },
    (error) => onError?.(error.message || 'Gagal memuat master mata praktikum.'),
  );
}
