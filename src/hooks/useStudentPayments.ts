/**
 * Yuma — Student Payments Hook (Sprint 4 — S4-Y03, S4-Y04)
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchPaymentStatus,
  subscribeToStudentPayments,
} from '@/services/paymentClientService';
import type { StudentPaymentAttemptItem } from '@/services/paymentUiCore';
import type { GetPaymentStatusResponse } from '@/types/payment';

interface StudentPaymentsState {
  payments: StudentPaymentAttemptItem[];
  loading: boolean;
  error: string | null;
  refreshingPaymentId: string | null;
  refreshPaymentStatus: (
    paymentId: string,
    refresh?: boolean,
  ) => Promise<GetPaymentStatusResponse>;
}

export function useStudentPayments(studentUid?: string): StudentPaymentsState {
  const activeKey = studentUid?.trim() || '';
  const [state, setState] = useState<{
    key: string;
    payments: StudentPaymentAttemptItem[];
    error: string | null;
  }>({
    key: '',
    payments: [],
    error: null,
  });
  const [refreshingPaymentId, setRefreshingPaymentId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!activeKey) {
      return undefined;
    }

    const targetKey = activeKey;
    const unsubscribe = subscribeToStudentPayments(
      targetKey,
      (payments) => {
        setState({ key: targetKey, payments, error: null });
      },
      (errMessage) => {
        setState({ key: targetKey, payments: [], error: errMessage });
      },
    );

    return () => {
      unsubscribe();
    };
  }, [activeKey]);

  const payments = useMemo(
    () => (activeKey && state.key === activeKey ? state.payments : []),
    [activeKey, state.key, state.payments],
  );

  const refreshPaymentStatus = useCallback(
    async (paymentId: string, refresh = true) => {
      setRefreshingPaymentId(paymentId);
      try {
        return await fetchPaymentStatus(paymentId, refresh);
      } finally {
        setRefreshingPaymentId((current) =>
          current === paymentId ? null : current,
        );
      }
    },
    [],
  );

  if (!activeKey) {
    return {
      payments: [],
      loading: false,
      error: null,
      refreshingPaymentId: null,
      refreshPaymentStatus,
    };
  }

  return {
    payments,
    loading: state.key !== activeKey,
    error: state.key === activeKey ? state.error : null,
    refreshingPaymentId,
    refreshPaymentStatus,
  };
}
