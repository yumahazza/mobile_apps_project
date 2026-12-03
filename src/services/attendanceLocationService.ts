/**
 * Lintang — Attendance Geolocation Service (Sprint 3)
 *
 * Mengelola validasi lokasi perangkat dan radius laboratorium untuk presensi praktikan:
 * - Mengambil koordinat perangkat dengan izin GPS (menggunakan Expo Location)
 * - Menghitung jarak geodesik menggunakan rumus Haversine
 * - Memvalidasi posisi mahasiswa terhadap batas radius laboratorium
 * - Memetakan jadwal ke data laboratorium secara fail-closed (tidak menebak/mengira-ngira)
 * - Memverifikasi seluruh syarat kelayakan presensi
 *
 * CATATAN INTEGRASI YUMA:
 * Modul ini menggunakan adapter lokasi mandiri terisolasi karena helper bersama Yuma
 * belum di-merge ke branch utama pada Sprint 3. Begitu helper publik Yuma tersedia,
 * delegasi pengambilan lokasi dapat diarahkan ke modul Yuma tanpa mengubah kontrak publik file ini.
 */

import * as Location from 'expo-location';
import type { LaboratoryLocation } from '@/services/laboratoryMapService';
import type {
  AttendanceLocationCoordinates,
  AttendanceLocationErrorCode,
} from '@/types/attendance';

const MAX_GPS_ACCURACY_METERS = 150;

export interface DeviceLocationResult {
  success: boolean;
  coordinates: AttendanceLocationCoordinates | null;
  errorCode: AttendanceLocationErrorCode | null;
  errorMessage: string | null;
}

export type RadiusValidationStatus =
  | 'WITHIN_RADIUS'
  | 'OUTSIDE_RADIUS'
  | 'INVALID_COORDINATES'
  | 'INVALID_RADIUS'
  | 'UNRELIABLE_ACCURACY';

export interface RadiusValidationResult {
  distanceMeters: number;
  radiusMeters: number;
  isWithinRadius: boolean;
  status: RadiusValidationStatus;
  message: string;
}

export type LaboratoryMatchStatus =
  | 'MATCHED_BY_ID'
  | 'MATCHED_BY_ROOM'
  | 'NOT_FOUND'
  | 'AMBIGUOUS'
  | 'NO_LABORATORIES';

export interface LaboratoryMatchResult {
  laboratory: LaboratoryLocation | null;
  status: LaboratoryMatchStatus;
  message: string;
}

export interface AttendanceEligibilityResult {
  eligible: boolean;
  reason: string;
  code:
    | 'ELIGIBLE'
    | 'SESSION_NOT_OPEN'
    | 'SESSION_FINISHED'
    | 'ALREADY_ATTENDED'
    | 'NOT_ENROLLED'
    | 'LOCATION_INVALID'
    | 'LAB_INVALID'
    | 'OUTSIDE_RADIUS'
    | 'CHECKING_LOCATION';
}

/**
 * Menghitung jarak menggunakan Haversine.
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2) ||
    lat1 < -90 ||
    lat1 > 90 ||
    lat2 < -90 ||
    lat2 > 90 ||
    lon1 < -180 ||
    lon1 > 180 ||
    lon2 < -180 ||
    lon2 > 180
  ) {
    return NaN;
  }

  if (lat1 === lat2 && lon1 === lon2) {
    return 0;
  }

  const R = 6371000;
  const toRad = Math.PI / 180;

  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) *
      Math.cos(lat2 * toRad) *
      Math.sin(dLon / 2) ** 2;

  const safeA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(
    Math.sqrt(safeA),
    Math.sqrt(1 - safeA),
  );

  return Math.round(R * c * 10) / 10;
}

/**
 * Validasi radius dan akurasi GPS.
 */
export function validateAttendanceRadius(
  userLat: number,
  userLon: number,
  labLat: number,
  labLon: number,
  radiusMeters: number,
  accuracyMeters?: number | null,
): RadiusValidationResult {
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) {
    return {
      distanceMeters: NaN,
      radiusMeters: radiusMeters ?? 0,
      isWithinRadius: false,
      status: 'INVALID_RADIUS',
      message: 'Radius presensi laboratorium tidak valid.',
    };
  }

  const distance = calculateHaversineDistance(
    userLat,
    userLon,
    labLat,
    labLon,
  );

  if (!Number.isFinite(distance)) {
    return {
      distanceMeters: NaN,
      radiusMeters,
      isWithinRadius: false,
      status: 'INVALID_COORDINATES',
      message: 'Koordinat perangkat atau laboratorium tidak valid.',
    };
  }

  // Akurasi wajib tersedia, lebih dari 0, dan maksimal 150 meter.
  if (
    typeof accuracyMeters !== 'number' ||
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters <= 0 ||
    accuracyMeters > MAX_GPS_ACCURACY_METERS
  ) {
    const accuracyLabel =
      typeof accuracyMeters === 'number' &&
      Number.isFinite(accuracyMeters)
        ? `±${Math.round(accuracyMeters)}m`
        : 'tidak tersedia';

    return {
      distanceMeters: distance,
      radiusMeters,
      isWithinRadius: false,
      status: 'UNRELIABLE_ACCURACY',
      message:
        `Akurasi GPS ${accuracyLabel} tidak memenuhi syarat. ` +
        `Maksimal ketidakpastian ${MAX_GPS_ACCURACY_METERS} meter. ` +
        'Perbarui lokasi perangkat Anda.',
    };
  }

  const isWithin = distance <= radiusMeters;

  return {
    distanceMeters: distance,
    radiusMeters,
    isWithinRadius: isWithin,
    status: isWithin ? 'WITHIN_RADIUS' : 'OUTSIDE_RADIUS',
    message: isWithin
      ? `Lokasi Anda berada dalam radius presensi (${distance}m dari lab, batas maksimal ${radiusMeters}m).`
      : `Anda berada di luar radius presensi laboratorium (${distance}m dari lab, batas maksimal ${radiusMeters}m).`,
  };
}

/**
 * Mencocokkan jadwal dengan laboratorium.
 * Menggunakan ID terlebih dahulu, kemudian exact match nama ruangan.
 * Tidak menebak laboratorium.
 */
export function matchScheduleToLaboratory(
  schedule: { room: string; laboratoryId?: string },
  laboratories: LaboratoryLocation[],
): LaboratoryMatchResult {
  if (!laboratories || laboratories.length === 0) {
    return {
      laboratory: null,
      status: 'NO_LABORATORIES',
      message: 'Data laboratorium belum terdaftar. Hubungi administrator.',
    };
  }

  if (schedule.laboratoryId?.trim()) {
    const targetId = schedule.laboratoryId.trim();

    const found = laboratories.find(
      laboratory => laboratory.id === targetId,
    );

    if (found) {
      return {
        laboratory: found,
        status: 'MATCHED_BY_ID',
        message: `Laboratorium terverifikasi: ${found.name}`,
      };
    }

    return {
      laboratory: null,
      status: 'NOT_FOUND',
      message: `Laboratorium dengan ID "${targetId}" tidak ditemukan.`,
    };
  }

  const roomName = (schedule.room || '').trim().toLowerCase();

  if (!roomName) {
    return {
      laboratory: null,
      status: 'NOT_FOUND',
      message: 'Ruangan pada jadwal belum ditentukan.',
    };
  }

  const exactMatches = laboratories.filter(
    laboratory =>
      laboratory.name.trim().toLowerCase() === roomName ||
      laboratory.id.trim().toLowerCase() === roomName,
  );

  if (exactMatches.length === 1) {
    return {
      laboratory: exactMatches[0],
      status: 'MATCHED_BY_ROOM',
      message: `Laboratorium terverifikasi: ${exactMatches[0].name}`,
    };
  }

  if (exactMatches.length > 1) {
    return {
      laboratory: null,
      status: 'AMBIGUOUS',
      message: `Pemetaan ruangan "${schedule.room}" ambigu.`,
    };
  }

  return {
    laboratory: null,
    status: 'NOT_FOUND',
    message: `Ruangan "${schedule.room}" tidak cocok dengan laboratorium terdaftar.`,
  };
}

/**
 * Mengambil lokasi GPS perangkat.
 */
export async function getDeviceAttendanceLocation(
  maxAgeMs: number = 300000,
  timeoutMs: number = 15000,
): Promise<DeviceLocationResult> {
  try {
    const servicesEnabled =
      await Location.hasServicesEnabledAsync();

    if (!servicesEnabled) {
      return {
        success: false,
        coordinates: null,
        errorCode: 'SERVICES_DISABLED',
        errorMessage: 'Aktifkan GPS perangkat Anda.',
      };
    }

    let permission =
      await Location.getForegroundPermissionsAsync();

    if (!permission.granted) {
      if (permission.canAskAgain) {
        permission =
          await Location.requestForegroundPermissionsAsync();
      }

      if (!permission.granted) {
        return {
          success: false,
          coordinates: null,
          errorCode: 'PERMISSION_DENIED',
          errorMessage: 'Izin akses lokasi diperlukan untuk presensi.',
        };
      }
    }

    const positionPromise =
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

    let timeoutHandle:
      ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(
        () => reject(new Error('TIMEOUT')),
        timeoutMs,
      );
    });

    let position: Location.LocationObject;

    try {
      position = await Promise.race([
        positionPromise,
        timeoutPromise,
      ]);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'TIMEOUT'
      ) {
        return {
          success: false,
          coordinates: null,
          errorCode: 'TIMEOUT',
          errorMessage: 'Waktu permintaan GPS habis. Coba kembali.',
        };
      }

      return {
        success: false,
        coordinates: null,
        errorCode: 'LOCATION_UNAVAILABLE',
        errorMessage: 'Gagal mendapatkan lokasi perangkat.',
      };
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }

    if (!position?.coords) {
      return {
        success: false,
        coordinates: null,
        errorCode: 'LOCATION_UNAVAILABLE',
        errorMessage: 'Data koordinat GPS tidak tersedia.',
      };
    }

    const {
      latitude,
      longitude,
      accuracy,
    } = position.coords;

    const timestamp = position.timestamp;

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return {
        success: false,
        coordinates: null,
        errorCode: 'INVALID_COORDINATES',
        errorMessage: 'Koordinat GPS tidak valid.',
      };
    }

    if (
      timestamp &&
      Date.now() - timestamp > maxAgeMs
    ) {
      return {
        success: false,
        coordinates: null,
        errorCode: 'STALE_LOCATION',
        errorMessage: 'Data lokasi sudah kedaluwarsa. Perbarui lokasi.',
      };
    }

    return {
      success: true,
      coordinates: {
        latitude,
        longitude,
        accuracy: accuracy ?? null,
        timestamp,
      },
      errorCode: null,
      errorMessage: null,
    };
  } catch (error) {
    return {
      success: false,
      coordinates: null,
      errorCode: 'UNKNOWN_ERROR',
      errorMessage:
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan saat memeriksa lokasi.',
    };
  }
}

/**
 * Evaluasi kelayakan presensi.
 */
export function evaluateAttendanceEligibility(params: {
  sessionStatus: string;
  isEnrolled: boolean;
  hasAttendanceRecord: boolean;
  isLocationChecking: boolean;
  radiusValidation: RadiusValidationResult | null;
  laboratory: LaboratoryLocation | null;
}): AttendanceEligibilityResult {
  const {
    sessionStatus,
    isEnrolled,
    hasAttendanceRecord,
    isLocationChecking,
    radiusValidation,
    laboratory,
  } = params;

  if (hasAttendanceRecord) {
    return {
      eligible: false,
      code: 'ALREADY_ATTENDED',
      reason: 'Anda sudah melakukan presensi pada sesi ini.',
    };
  }

  if (sessionStatus === 'BELUM_DIBUKA') {
    return {
      eligible: false,
      code: 'SESSION_NOT_OPEN',
      reason: 'Sesi praktikum belum dibuka oleh asisten.',
    };
  }

  if (sessionStatus === 'SELESAI') {
    return {
      eligible: false,
      code: 'SESSION_FINISHED',
      reason: 'Sesi praktikum telah selesai.',
    };
  }

  if (sessionStatus !== 'DIBUKA') {
    return {
      eligible: false,
      code: 'SESSION_NOT_OPEN',
      reason: 'Sesi praktikum saat ini tidak aktif.',
    };
  }

  if (!isEnrolled) {
    return {
      eligible: false,
      code: 'NOT_ENROLLED',
      reason: 'Anda tidak terdaftar sebagai peserta jadwal ini.',
    };
  }

  if (isLocationChecking) {
    return {
      eligible: false,
      code: 'CHECKING_LOCATION',
      reason: 'Sedang memeriksa lokasi perangkat...',
    };
  }

  if (!laboratory) {
    return {
      eligible: false,
      code: 'LAB_INVALID',
      reason: 'Laboratorium tidak dapat diverifikasi.',
    };
  }

  if (!radiusValidation) {
    return {
      eligible: false,
      code: 'LOCATION_INVALID',
      reason: 'Lokasi perangkat belum berhasil diverifikasi.',
    };
  }

  if (!radiusValidation.isWithinRadius) {
    return {
      eligible: false,
      code: 'OUTSIDE_RADIUS',
      reason: radiusValidation.message,
    };
  }

  return {
    eligible: true,
    code: 'ELIGIBLE',
    reason: 'Seluruh syarat terpenuhi. Anda dapat melakukan presensi.',
  };
}
