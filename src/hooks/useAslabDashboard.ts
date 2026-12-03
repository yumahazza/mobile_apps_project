
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getAslabDashboard,
  type AslabDashboardData,
} from '@/services/laboratoryMembershipService';

export function useAslabDashboard(
  courseId: string,
  period: 'day' | 'week' | 'month',
  date: string,
) {
  const [data, setData] = useState<AslabDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mencegah response request lama menimpa data terbaru.
  const requestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;

    if (!courseId.trim()) {
      setData(null);
      setError('Pilih mata kuliah yang dikelola.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setLoading(true);
    setRefreshing(true);
    setError(null);

    try {
      const next = await getAslabDashboard({
        courseId,
        period,
        date,
      });

      if (requestId !== requestIdRef.current) return;

      setData(next);
      setError(null);
    } catch (e) {
      if (requestId !== requestIdRef.current) return;

      setError(
        e instanceof Error
          ? e.message
          : 'Dashboard gagal dimuat.',
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, [courseId, period, date]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);

    return () => {
      clearTimeout(timer);
      requestIdRef.current += 1;
    };
  }, [refresh]);

  return {
    data,
    loading,
    refreshing,
    error,
    refresh,
  };
}
