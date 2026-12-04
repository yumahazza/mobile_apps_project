/**
 * Yuma — Student Fines Hooks (Sprint 4 — S4-Y03)
 */
import { useEffect, useMemo, useState } from 'react';
import {
  subscribeToFineById,
  subscribeToStudentFines,
} from '@/services/paymentClientService';
import {
  summarizeStudentFines,
  type StudentFineItem,
  type StudentFinesSummary,
} from '@/services/paymentUiCore';

interface StudentFinesState {
  fines: StudentFineItem[];
  summary: StudentFinesSummary;
  loading: boolean;
  error: string | null;
}

const EMPTY_SUMMARY: StudentFinesSummary = {
  totalCount: 0,
  unpaidCount: 0,
  paidCount: 0,
  waivedCount: 0,
  totalUnpaidAmount: 0,
  totalPaidAmount: 0,
};

export function useStudentFines(studentUid?: string): StudentFinesState {
  const activeKey = studentUid?.trim() || '';
  const [state, setState] = useState<{
    key: string;
    fines: StudentFineItem[];
    error: string | null;
  }>({
    key: '',
    fines: [],
    error: null,
  });

  useEffect(() => {
    if (!activeKey) {
      return undefined;
    }

    const targetKey = activeKey;
    const unsubscribe = subscribeToStudentFines(
      targetKey,
      (fines) => {
        setState({ key: targetKey, fines, error: null });
      },
      (errMessage) => {
        setState({ key: targetKey, fines: [], error: errMessage });
      },
    );

    return () => {
      unsubscribe();
    };
  }, [activeKey]);

  const fines = useMemo(
    () => (activeKey && state.key === activeKey ? state.fines : []),
    [activeKey, state.fines, state.key],
  );

  const summary = useMemo(
    () => (fines.length > 0 ? summarizeStudentFines(fines) : EMPTY_SUMMARY),
    [fines],
  );

  if (!activeKey) {
    return {
      fines: [],
      summary: EMPTY_SUMMARY,
      loading: false,
      error: null,
    };
  }

  return {
    fines,
    summary,
    loading: state.key !== activeKey,
    error: state.key === activeKey ? state.error : null,
  };
}

interface StudentFineDetailState {
  fine: StudentFineItem | null;
  loading: boolean;
  error: string | null;
}

export function useStudentFineDetail(
  fineId?: string,
  studentUid?: string,
): StudentFineDetailState {
  const cleanFineId = fineId?.trim() || '';
  const cleanUid = studentUid?.trim() || '';
  const activeKey = cleanFineId && cleanUid ? `${cleanUid}:${cleanFineId}` : '';

  const [state, setState] = useState<{
    key: string;
    fine: StudentFineItem | null;
    error: string | null;
  }>({
    key: '',
    fine: null,
    error: null,
  });

  useEffect(() => {
    if (!activeKey) {
      return undefined;
    }

    const targetKey = activeKey;
    const unsubscribe = subscribeToFineById(
      cleanFineId,
      cleanUid,
      (fine) => {
        setState({ key: targetKey, fine, error: null });
      },
      (errMessage) => {
        setState({ key: targetKey, fine: null, error: errMessage });
      },
    );

    return () => {
      unsubscribe();
    };
  }, [activeKey, cleanFineId, cleanUid]);

  if (!activeKey) {
    return {
      fine: null,
      loading: false,
      error: null,
    };
  }

  return {
    fine: state.key === activeKey ? state.fine : null,
    loading: state.key !== activeKey,
    error: state.key === activeKey ? state.error : null,
  };
}
