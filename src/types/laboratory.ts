/** Firestore contracts for laboratory locations and immutable session policy snapshots. */
import type { FieldValue, Timestamp } from '@react-native-firebase/firestore';

export interface Coordinate { latitude: number; longitude: number; }

export interface LaboratoryFirestoreDoc {
  id: string;
  courseId: string;
  laboratoryCode: string;
  name: string;
  building: string;
  floor: string | number;
  latitude: number;
  longitude: number;
  radius: number;
  active: boolean;
  createdAt: FieldValue | Timestamp;
  updatedAt: FieldValue | Timestamp;
  updatedBy: string;
  /** Legacy only. Global policy is now stored in app_settings/attendance_policy. */
  gracePeriodMinutes?: number;
  /** Legacy only. Global fine is now stored in app_settings/attendance_policy. */
  fineAmount?: number;
  assignedAssistantIds?: string[];
  assignedStudentIds?: string[];
}

export interface Laboratory {
  id: string;
  courseId?: string;
  laboratoryCode?: string;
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
  active?: boolean;
  updatedBy?: string;
  /** Legacy read compatibility only; never written or used for policy decisions. */
  gracePeriodMinutes?: number;
  /** Legacy read compatibility only; never written or used for policy decisions. */
  fineAmount?: number;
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
}

export interface LaboratorySprint4UpdateInput extends LaboratoryInput {
  active?: boolean;
}

/** Immutable snapshot captured when an assistant opens a session. */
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
