
/**
 * Yuma — Types untuk koleksi Firestore `laboratories` (Sprint 3 & Sprint 4 — S4-Y01)
 *
 * Digunakan bersama oleh:
 * - Modul Master Lab, Kebijakan Presensi & Bulk Insert (Yuma)
 * - Distribusi Anggota & Dashboard Aslab (Sela)
 * - Pembukaan Sesi & Snapshot Policy Keterlambatan/Denda (Hana)
 * - Validasi Radius GPS & Peta Laboratorium (Sprint 3)
 */

import type { FieldValue, Timestamp } from '@react-native-firebase/firestore';

export interface Coordinate {
  latitude: number;
  longitude: number;
}

export interface LaboratoryFirestoreDoc {
  id: string;
  name: string;
  building: string;
  floor: string | number;
  latitude: number;
  longitude: number;
  radius: number;
  createdAt: FieldValue | Timestamp;
  updatedAt: FieldValue | Timestamp;
  courseId?: string;
  laboratoryCode?: string;
  gracePeriodMinutes?: number;
  fineAmount?: number;
  active?: boolean;
  updatedBy?: string;
}

export interface Laboratory {
  id: string;
  name: string;
  building: string;
  floor: string;
  latitude: number;
  longitude: number;
  radius: number;
  createdAt: string;
  updatedAt: string;
  rawCreatedAt?: Timestamp | null;
  rawUpdatedAt?: Timestamp | null;
  courseId?: string;
  laboratoryCode?: string;
  gracePeriodMinutes?: number;
  fineAmount?: number;
  active?: boolean;
  updatedBy?: string;
}

export interface LaboratoryInput {
  name: string;
  building: string;
  floor: string | number;
  latitude: number;
  longitude: number;
  radius: number;
}

export interface LaboratorySprint4CreateInput extends LaboratoryInput {
  courseId: string;
  laboratoryCode: string;
  gracePeriodMinutes: number;
  fineAmount: number;
}

export interface LaboratorySprint4UpdateInput extends LaboratoryInput {
  gracePeriodMinutes: number;
  fineAmount: number;
  active?: boolean;
}

/**
 * Snapshot kebijakan presensi dan keterlambatan laboratorium.
 * startAt digunakan backend untuk menghitung batas keterlambatan.
 */
export interface LaboratoryPolicySnapshot {
  laboratoryId: string;
  courseId: string;
  laboratoryCode: string;
  name: string;
  radius: number;
  gracePeriodMinutes: number;
  fineAmount: number;
  latitude: number;
  longitude: number;
  startAt?: string | Date | Timestamp;
}

export interface LaboratoryRemovalResult {
  mode: 'archived' | 'deleted';
  laboratoryId: string;
  referencedSchedulesCount: number;
}

export interface LaboratoryScopeFilterOptions {
  courseId?: string;
  courseIds?: readonly string[];
  includeArchived?: boolean;
  includeUnmigratedLegacy?: boolean;
}
