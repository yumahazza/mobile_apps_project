/** Pure validation and snapshot helpers for the Sprint 4 laboratory policy. */
import type {
  Laboratory,
  LaboratoryPolicySnapshot,
  LaboratoryScopeFilterOptions,
  LaboratorySprint4CreateInput,
  LaboratorySprint4UpdateInput,
} from '../types/laboratory';

export const LAB_CODE_MIN_LENGTH = 2;
export const LAB_CODE_MAX_LENGTH = 20;
export const LAB_CODE_PATTERN = /^(?=.*[A-Z0-9])[A-Z0-9-]{2,20}$/;
export const MIN_LAB_RADIUS_METERS = 5;
export const MAX_LAB_RADIUS_METERS = 5000;
export const MIN_GLOBAL_GRACE_MINUTES = 0;
export const MAX_GLOBAL_GRACE_MINUTES = 180;
export const DEFAULT_GLOBAL_GRACE_MINUTES = 15;
export const MIN_GLOBAL_FINE_AMOUNT_IDR = 1;
export const MAX_GLOBAL_FINE_AMOUNT_IDR = Number.MAX_SAFE_INTEGER;

export function normalizeLaboratoryCode(raw: string): string {
  return String(raw ?? '').trim().toUpperCase();
}

function parseStrictInt(raw: string | number): number | null {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) ? raw : null;
  const value = String(raw ?? '').trim();
  if (!/^[0-9]+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function parseGracePeriodInput(raw: string | number): number | null {
  const value = parseStrictInt(raw);
  return value !== null && value >= MIN_GLOBAL_GRACE_MINUTES && value <= MAX_GLOBAL_GRACE_MINUTES ? value : null;
}

export function parseGlobalFineAmountInput(raw: string | number): number | null {
  const value = parseStrictInt(raw);
  return value !== null && value > 0 ? value : null;
}

export function isLaboratoryActive(lab: Pick<Laboratory, 'active'> | null | undefined): boolean {
  return Boolean(lab) && lab?.active !== false;
}

export function isLegacyUnmigratedLaboratory(
  lab: Pick<Laboratory, 'courseId' | 'laboratoryCode'>,
): boolean {
  return !String(lab.courseId ?? '').trim() || !normalizeLaboratoryCode(String(lab.laboratoryCode ?? ''));
}

export function validateSprint4LaboratoryUpdateInput(input: LaboratorySprint4UpdateInput): string | null {
  const name = String(input.name ?? '').trim();
  const building = String(input.building ?? '').trim();
  if (name.length < 2 || name.length > 100) return 'Nama laboratorium wajib 2–100 karakter.';
  if (!building || building.length > 100) return 'Nama gedung wajib diisi dan maksimal 100 karakter.';
  if (typeof input.floor === 'number') {
    if (!Number.isFinite(input.floor)) return 'Lantai tidak valid.';
  } else if (!String(input.floor ?? '').trim() || String(input.floor).trim().length > 50) {
    return 'Lantai wajib diisi dan maksimal 50 karakter.';
  }
  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) return 'Latitude harus antara -90 s.d. 90.';
  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) return 'Longitude harus antara -180 s.d. 180.';
  if (!Number.isFinite(input.radius) || input.radius < MIN_LAB_RADIUS_METERS || input.radius > MAX_LAB_RADIUS_METERS) {
    return `Radius presensi harus antara ${MIN_LAB_RADIUS_METERS}–${MAX_LAB_RADIUS_METERS} meter.`;
  }
  if (input.active !== undefined && typeof input.active !== 'boolean') return 'Status aktif laboratorium harus boolean.';
  return null;
}

export function validateSprint4LaboratoryCreateInput(input: LaboratorySprint4CreateInput): string | null {
  const courseId = String(input.courseId ?? '').trim();
  if (!courseId || courseId.length > 80 || /[\/\s]/.test(courseId)) return 'Mata praktikum wajib dipilih dengan courseId yang valid.';
  const code = normalizeLaboratoryCode(input.laboratoryCode);
  if (code.length < LAB_CODE_MIN_LENGTH || code.length > LAB_CODE_MAX_LENGTH || !LAB_CODE_PATTERN.test(code)) {
    return 'Kode laboratorium harus 2–20 karakter berupa huruf kapital, angka, atau tanda hubung.';
  }
  return validateSprint4LaboratoryUpdateInput(input);
}

export function hasValidAttendancePolicy(
  lab: Pick<Laboratory, 'courseId' | 'laboratoryCode' | 'name' | 'building' | 'floor' | 'latitude' | 'longitude' | 'radius' | 'active'> | null | undefined,
): boolean {
  if (!lab || !isLaboratoryActive(lab)) return false;
  return validateSprint4LaboratoryCreateInput({
    courseId: String(lab.courseId ?? ''),
    laboratoryCode: String(lab.laboratoryCode ?? ''),
    name: lab.name,
    building: lab.building,
    floor: lab.floor,
    latitude: lab.latitude,
    longitude: lab.longitude,
    radius: lab.radius,
  }) === null;
}

export function buildSessionPolicySnapshot(
  lab: Laboratory | null | undefined,
  globalGracePeriodMinutes: number,
  globalFineAmountIdr: number,
): LaboratoryPolicySnapshot | null {
  if (
    !lab || !hasValidAttendancePolicy(lab) ||
    !Number.isSafeInteger(globalGracePeriodMinutes) ||
    globalGracePeriodMinutes < MIN_GLOBAL_GRACE_MINUTES ||
    globalGracePeriodMinutes > MAX_GLOBAL_GRACE_MINUTES ||
    !Number.isSafeInteger(globalFineAmountIdr) ||
    globalFineAmountIdr <= 0
  ) return null;
  return {
    laboratoryId: lab.id,
    courseId: String(lab.courseId).trim(),
    laboratoryCode: normalizeLaboratoryCode(String(lab.laboratoryCode)),
    name: lab.name.trim(),
    radius: lab.radius,
    gracePeriodMinutes: globalGracePeriodMinutes,
    fineAmount: globalFineAmountIdr,
    latitude: lab.latitude,
    longitude: lab.longitude,
  };
}

export type LaboratoryRemovalDecision =
  | { action: 'reject_open_session'; reason: string }
  | { action: 'archive'; referencedCount: number }
  | { action: 'hard_delete'; referencedCount: 0 };

export function decideLaboratoryRemovalStrategy(
  labName: string,
  usage: { openSchedules: readonly { courseName?: string; className?: string }[]; otherSchedules: readonly unknown[] },
): LaboratoryRemovalDecision {
  if (usage.openSchedules.length) {
    const first = usage.openSchedules[0];
    const suffix = first?.courseName && first?.className ? ` (${first.courseName} · ${first.className})` : '';
    return { action: 'reject_open_session', reason: `Laboratorium "${labName}" masih digunakan sesi DIBUKA${suffix}. Tutup sesi terlebih dahulu.` };
  }
  if (usage.otherSchedules.length) return { action: 'archive', referencedCount: usage.otherSchedules.length };
  return { action: 'hard_delete', referencedCount: 0 };
}

export function filterLaboratoriesByScope(
  laboratories: readonly Laboratory[],
  options?: LaboratoryScopeFilterOptions,
): Laboratory[] {
  if (!options) return [...laboratories];
  const includeArchived = options.includeArchived === true;
  const hasScope = options.courseId !== undefined || options.courseIds !== undefined;
  const includeLegacy = options.includeUnmigratedLegacy === true;
  const allowed = new Set<string>();
  if (options.courseId !== undefined && options.courseId.trim()) allowed.add(options.courseId.trim());
  for (const id of options.courseIds ?? []) if (String(id).trim()) allowed.add(String(id).trim());
  return laboratories.filter((lab) => {
    if (!includeArchived && !isLaboratoryActive(lab)) return false;
    if (!hasScope) return true;
    const id = String(lab.courseId ?? '').trim();
    return id ? allowed.has(id) : includeLegacy;
  });
}
