/**
 * Trusted Aslab administration client for course masters and global fine policy.
 * The client never writes users.courseIds or app_settings directly.
 */
import { getSafeFirebaseAuth } from '@/services/firebaseClient';
import { MEMBERSHIPS_API_URL } from '@/services/firebaseEndpoints';

export interface AslabCourseRecord {
  id: string;
  name: string;
  code: string;
  active: boolean;
  needsSetup: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface GlobalFinePolicyRecord {
  configured: boolean;
  globalGracePeriodMinutes: number;
  globalFineAmountIdr: number | null;
  updatedAt?: string | null;
}

async function aslabAdminRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = getSafeFirebaseAuth()?.currentUser;
  if (!user) throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');
  const token = await user.getIdToken();
  const response = await fetch(`${MEMBERSHIPS_API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof body?.message === 'string'
        ? body.message
        : `Permintaan administrasi gagal (${response.status}).`,
    );
  }
  return body as T;
}

export async function listAslabCourses(): Promise<AslabCourseRecord[]> {
  const result = await aslabAdminRequest<{ courses?: AslabCourseRecord[] }>('/courses');
  return Array.isArray(result.courses) ? result.courses : [];
}

export async function createAslabCourse(input: {
  courseId?: string;
  name: string;
  code?: string;
}): Promise<AslabCourseRecord> {
  const result = await aslabAdminRequest<{ course: AslabCourseRecord }>('/courses', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return result.course;
}

export async function updateAslabCourse(
  courseId: string,
  patch: { name?: string; code?: string; active?: boolean },
): Promise<AslabCourseRecord> {
  const result = await aslabAdminRequest<{ course: AslabCourseRecord }>(
    `/courses/${encodeURIComponent(courseId)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
  );
  return result.course;
}

export async function getGlobalFinePolicy(): Promise<GlobalFinePolicyRecord> {
  return aslabAdminRequest<GlobalFinePolicyRecord>('/aslab/attendance-policy');
}

export async function updateGlobalFinePolicy(
  globalGracePeriodMinutes: number,
  globalFineAmountIdr: number,
): Promise<GlobalFinePolicyRecord> {
  return aslabAdminRequest<GlobalFinePolicyRecord>('/aslab/attendance-policy', {
    method: 'PUT',
    body: JSON.stringify({ globalGracePeriodMinutes, globalFineAmountIdr }),
  });
}
