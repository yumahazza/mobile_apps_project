import { useEffect, useMemo, useState } from 'react';
import type {
  Laboratory,
  LaboratoryScopeFilterOptions,
} from '@/types/laboratory';
import {
  filterLaboratoriesByScope,
  subscribeToLaboratories,
} from '@/services/laboratoryService';

interface LaboratoryState {
  laboratories: Laboratory[];
  loading: boolean;
  error: string | null;
}

/**
 * Langganan real-time koleksi `laboratories` (service milik Yuma).
 * Dipakai bersama oleh Manajemen Lab, Jadwal, Presensi, dan Peta Birela.
 *
 * - `_assistantUid` dipertahankan agar pemanggil lama (`useLaboratories(isAssistant ? uid : undefined)`) tetap kompatibel.
 * - `scopeOptions` opsional (Sprint 4 — `S4-Y01`) menyaring hasil berdasarkan `courseId`/`courseIds`
 *   milik Aslab serta menyembunyikan lab arsip maupun lab legacy yang belum dimigrasi.
 */
export function useLaboratories(
  _assistantUid?: string,
  scopeOptions?: LaboratoryScopeFilterOptions,
): LaboratoryState {
  const [rawState, setRawState] = useState<LaboratoryState>({
    laboratories: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    const unsubscribe = subscribeToLaboratories(
      (laboratories) =>
        setRawState({ laboratories, loading: false, error: null }),
      (message) =>
        setRawState((previous) => ({
          ...previous,
          loading: false,
          error: message,
        })),
    );

    return unsubscribe;
  }, []);

  const filteredLaboratories = useMemo(
    () =>
      scopeOptions
        ? filterLaboratoriesByScope(rawState.laboratories, scopeOptions)
        : rawState.laboratories,
    [rawState.laboratories, scopeOptions],
  );

  return {
    laboratories: filteredLaboratories,
    loading: rawState.loading,
    error: rawState.error,
  };
}
