
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LaboratoryLocation } from '@/services/laboratoryMapService';
import type { PracticumSchedule } from '@/services/practicumScheduleService';
import {
  evaluateAttendanceEligibility,
  getDeviceAttendanceLocation,
  matchScheduleToLaboratory,
  validateAttendanceRadius,
  type AttendanceEligibilityResult,
  type DeviceLocationResult,
  type LaboratoryMatchResult,
  type RadiusValidationResult,
} from '@/services/attendanceLocationService';

export interface UseStudentAttendanceLocationProps {
  schedule: PracticumSchedule | null;
  laboratories: LaboratoryLocation[];
  isEnrolled: boolean;
  hasAttendanceRecord: boolean;
}

export interface UseStudentAttendanceLocationState {
  checking: boolean;
  deviceLocationResult: DeviceLocationResult | null;
  labMatchResult: LaboratoryMatchResult | null;
  matchedLaboratory: LaboratoryLocation | null;
  radiusValidation: RadiusValidationResult | null;
  eligibility: AttendanceEligibilityResult;
  lastCheckedAt: Date | null;
  checkLocation: () => Promise<void>;
}

export function useStudentAttendanceLocation({
  schedule,
  laboratories,
  isEnrolled,
  hasAttendanceRecord,
}: UseStudentAttendanceLocationProps): UseStudentAttendanceLocationState {
  const [checking, setChecking] = useState(true);

  const [deviceLocationResult, setDeviceLocationResult] =
    useState<DeviceLocationResult | null>(null);

  const [labMatchResult, setLabMatchResult] =
    useState<LaboratoryMatchResult | null>(null);

  const [radiusValidation, setRadiusValidation] =
    useState<RadiusValidationResult | null>(null);

  const [lastCheckedAt, setLastCheckedAt] =
    useState<Date | null>(null);

  const requestIdRef = useRef(0);

  const checkLocation = useCallback(async () => {
    const requestId = ++requestIdRef.current;

    if (!schedule) {
      setChecking(false);
      setDeviceLocationResult(null);
      setLabMatchResult(null);
      setRadiusValidation(null);
      setLastCheckedAt(null);
      return;
    }

    setChecking(true);

    // Reset validasi lama agar tidak digunakan pada jadwal baru.
    setDeviceLocationResult(null);
    setLabMatchResult(null);
    setRadiusValidation(null);

    try {
      // 1. Cocokkan laboratorium dengan jadwal.
      const match = matchScheduleToLaboratory(
        {
          room: schedule.room,
          laboratoryId: (
            schedule as unknown as {
              laboratoryId?: string;
            }
          ).laboratoryId,
        },
        laboratories,
      );

      if (requestId !== requestIdRef.current) return;

      setLabMatchResult(match);

      // 2. Ambil koordinat GPS perangkat.
      const locationResult = await getDeviceAttendanceLocation();

      if (requestId !== requestIdRef.current) return;

      setDeviceLocationResult(locationResult);
      setLastCheckedAt(new Date());

      // 3. Validasi jarak terhadap laboratorium.
      if (
        match.laboratory &&
        locationResult.success &&
        locationResult.coordinates
      ) {
        const coordinates = locationResult.coordinates;

        const radiusResult = validateAttendanceRadius(
          coordinates.latitude,
          coordinates.longitude,
          match.laboratory.latitude,
          match.laboratory.longitude,
          match.laboratory.radius,
          coordinates.accuracy,
        );

        if (requestId !== requestIdRef.current) return;

        setRadiusValidation(radiusResult);
      } else {
        setRadiusValidation(null);
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return;

      console.error('Attendance location error:', error);

      setDeviceLocationResult(null);
      setRadiusValidation(null);
      setLastCheckedAt(new Date());
    } finally {
      if (requestId === requestIdRef.current) {
        setChecking(false);
      }
    }
  }, [schedule, laboratories]);

  // Pemeriksaan otomatis ketika jadwal dan laboratorium berubah.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    if (schedule && laboratories.length === 0) {
      timer = setTimeout(() => {
        void checkLocation();
      }, 500);
    } else {
      void checkLocation();
    }

    return () => {
      if (timer) clearTimeout(timer);
      requestIdRef.current += 1;
    };
  }, [checkLocation, schedule, laboratories.length]);

  const matchedLaboratory =
    labMatchResult?.laboratory ?? null;

  // 4. Tentukan kelayakan presensi.
  const eligibility = evaluateAttendanceEligibility({
    sessionStatus: schedule?.status ?? 'BELUM_DIBUKA',
    isEnrolled,
    hasAttendanceRecord,
    isLocationChecking: checking,
    radiusValidation,
    laboratory: matchedLaboratory,
  });

  return {
    checking,
    deviceLocationResult,
    labMatchResult,
    matchedLaboratory,
    radiusValidation,
    eligibility,
    lastCheckedAt,
    checkLocation,
  };
}
