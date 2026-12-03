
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

      // Saat sesi DIBUKA dan memiliki policySnapshot valid, gunakan koordinat & radius
      // dari policySnapshot agar selaras dengan validasi imutabel di server (attendanceHandlers.js).
      const snapshot = schedule.policySnapshot;
      const hasValidSnapshotCoords =
        schedule.status === 'DIBUKA' &&
        snapshot != null &&
        typeof snapshot.latitude === 'number' &&
        Number.isFinite(snapshot.latitude) &&
        typeof snapshot.longitude === 'number' &&
        Number.isFinite(snapshot.longitude) &&
        typeof snapshot.radius === 'number' &&
        Number.isFinite(snapshot.radius) &&
        snapshot.radius > 0;

      const effectiveLaboratory: LaboratoryLocation | null = hasValidSnapshotCoords && snapshot
        ? {
            id: snapshot.laboratoryId || match.laboratory?.id || schedule.laboratoryId || '',
            name: snapshot.name || match.laboratory?.name || schedule.room,
            building: match.laboratory?.building || '',
            floor: match.laboratory?.floor || '',
            latitude: snapshot.latitude,
            longitude: snapshot.longitude,
            radius: snapshot.radius,
          }
        : match.laboratory;

      const effectiveMatch: LaboratoryMatchResult =
        hasValidSnapshotCoords && effectiveLaboratory
          ? {
              laboratory: effectiveLaboratory,
              status: 'MATCHED_BY_ID',
              message: `Laboratorium "${effectiveLaboratory.name}" dimuat dari snapshot sesi aktif.`,
            }
          : match;

      if (requestId !== requestIdRef.current) return;

      setLabMatchResult(effectiveMatch);

      // 2. Ambil koordinat GPS perangkat.
      const locationResult = await getDeviceAttendanceLocation();

      if (requestId !== requestIdRef.current) return;

      setDeviceLocationResult(locationResult);
      setLastCheckedAt(new Date());

      // 3. Validasi jarak terhadap laboratorium (atau snapshot sesi terbuka).
      if (
        effectiveMatch.laboratory &&
        locationResult.success &&
        locationResult.coordinates
      ) {
        const coordinates = locationResult.coordinates;

        const radiusResult = validateAttendanceRadius(
          coordinates.latitude,
          coordinates.longitude,
          effectiveMatch.laboratory.latitude,
          effectiveMatch.laboratory.longitude,
          effectiveMatch.laboratory.radius,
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
    const delay = schedule && laboratories.length === 0 ? 500 : 0;

    const timer = setTimeout(() => {
      void checkLocation();
    }, delay);

    return () => {
      clearTimeout(timer);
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
