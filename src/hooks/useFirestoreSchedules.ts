
import { useEffect, useState } from 'react';

import {
  PracticumSchedule,
  ScheduleRole,
  subscribeToPracticumSchedules,
} from '@/services/practicumScheduleService';

import type { UserRole } from '@/data/users';

interface ScheduleState {
  schedules: PracticumSchedule[];
  loading: boolean;
  error: string | null;
}

/**
 * Each screen subscribes to the current user's authorized schedule query.
 *
 * Supported roles:
 * - assistant: schedules assigned to assistant UID.
 * - student: schedules containing student UID.
 * - aslab: does not subscribe to regular schedules.
 *
 * Listener is removed automatically when UID/role changes
 * or screen unmounts.
 */
export function useFirestoreSchedules(
  uid: string,
  role: UserRole,
): ScheduleState {
  const scheduleRole: ScheduleRole | null =
    role === 'aslab' ? null : role;

  const requestKey =
    uid && scheduleRole ? `${uid}:${scheduleRole}` : '';

  const [state, setState] = useState<{
    key: string;
    schedules: PracticumSchedule[];
    error: string | null;
  }>({
    key: '',
    schedules: [],
    error: null,
  });

  useEffect(() => {
    if (!uid || !scheduleRole) {
      return undefined;
    }

    const activeKey = `${uid}:${scheduleRole}`;

    const unsubscribe = subscribeToPracticumSchedules(
      uid,
      scheduleRole,
      (schedules) => {
        setState({
          key: activeKey,
          schedules,
          error: null,
        });
      },
      (message) => {
        setState({
          key: activeKey,
          schedules: [],
          error: message,
        });
      },
    );

    return unsubscribe;
  }, [uid, scheduleRole]);

  if (!uid) {
    return {
      schedules: [],
      loading: false,
      error: 'UID pengguna belum tersedia. Silakan login kembali.',
    };
  }

  if (role === 'aslab') {
    return {
      schedules: [],
      loading: false,
      error: null,
    };
  }

  return {
    schedules:
      state.key === requestKey ? state.schedules : [],

    loading: state.key !== requestKey,

    error:
      state.key === requestKey ? state.error : null,
  };
}

export default useFirestoreSchedules;
