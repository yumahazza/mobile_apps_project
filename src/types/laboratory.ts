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
  radius: number; // dalam meter
  createdAt: FieldValue | Timestamp;
  updatedAt: FieldValue | Timestamp;
  // Field tambahan Sprint 4 (S4-Y01)
  courseId?: string;
  laboratoryCode?: string;
  gracePeriodMinutes?: number; // integer 0–180 menit
  fineAmount?: number; // integer Rp10.000–Rp50.000
  active?: boolean; // false bila diarsipkan
  updatedBy?: string;
}

export interface Laboratory {
  id: string;
  name: string;
  building: string;
  floor: string;
  latitude: number;
  longitude: number;
  radius: number; // dalam meter
  createdAt: string;
  updatedAt: string;
  rawCreatedAt?: Timestamp | null;
  rawUpdatedAt?: Timestamp | null;
  // Field Sprint 4 (opsional di level tipe demi kompatibilitas data/fixture legacy Sprint 3;
  // `mapLaboratory` selalu mengisi `active` secara eksplisit saat membaca Firestore)
  courseId?: string;
  laboratoryCode?: string;
  gracePeriodMinutes?: number;
  fineAmount?: number;
  active?: boolean;
  updatedBy?: string;
}

/** Input dasar Sprint 3 (dipertahankan untuk kompatibilitas mundur layar existing). */
export interface LaboratoryInput {
  name: string;
  building: string;
  floor: string | number;
  latitude: number;
  longitude: number;
  radius: number;
}

/** Input pembuatan Master Laboratorium Sprint 4 (terikat 1 mata kuliah & kode stabil). */
export interface LaboratorySprint4CreateInput extends LaboratoryInput {
  courseId: string;
  laboratoryCode: string;
  gracePeriodMinutes: number;
  fineAmount: number;
}

/** Input pembaruan Master Laboratorium & kebijakan presensi Sprint 4 (`courseId` & `laboratoryCode` tetap). */
export interface LaboratorySprint4UpdateInput extends LaboratoryInput {
  gracePeriodMinutes: number;
  fineAmount: number;
  active?: boolean;
}

/**
 * Snapshot kebijakan presensi & keterlambatan laboratorium yang disalin Hana ke dokumen `schedules`
 * ketika sesi dibuka (`DIBUKA`), sehingga perubahan master lab berikutnya hanya berlaku bagi sesi yang belum dibuka.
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
}

/** Hasil operasi penghapusan aman (arsip vs hard delete) pada `removeOrArchiveScopedLaboratory`. */
export interface LaboratoryRemovalResult {
  mode: 'archived' | 'deleted';
  laboratoryId: string;
  referencedSchedulesCount: number;
}

/** Opsi penyaringan cakupan laboratorium pada service & hook `useLaboratories`. */
export interface LaboratoryScopeFilterOptions {
  /** Filter satu mata kuliah tertentu. */
  courseId?: string;
  /** Filter kumpulan mata kuliah yang dikelola Aslab (`user.courseIds`). */
  courseIds?: readonly string[];
  /** Sertakan laboratorium berstatus arsip (`active === false`). Default: `false`. */
  includeArchived?: boolean;
  /**
   * Sertakan laboratorium lama Sprint 3 yang belum memiliki `courseId`.
   * Default: `false` saat `courseId`/`courseIds` diberikan (agar Aslab tidak mendapat akses otomatis ke data legacy sebelum dimigrasi).
   */
  includeUnmigratedLegacy?: boolean;
}
