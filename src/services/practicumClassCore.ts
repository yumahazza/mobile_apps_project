/** Pure helpers for the master class collection. */
export function normalizePracticumClassCode(value: string): string {
  return String(value ?? '').trim().toUpperCase().replace(/\s+/g, '-');
}

export function validatePracticumClassInput(input: {
  courseId: string;
  classCode: string;
  name: string;
}): string | null {
  if (!String(input.courseId ?? '').trim()) return 'Mata praktikum wajib dipilih.';
  const code = normalizePracticumClassCode(input.classCode);
  if (!code || code.length > 30 || !/^[A-Z0-9][A-Z0-9._-]*$/.test(code)) {
    return 'Kode kelas wajib 1–30 karakter berupa huruf, angka, titik, garis bawah, atau tanda hubung.';
  }
  const name = String(input.name ?? '').trim();
  if (!name || name.length > 100) return 'Nama kelas wajib diisi dan maksimal 100 karakter.';
  return null;
}

export function buildPracticumClassId(courseId: string, classCode: string): string {
  const course = String(courseId).trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  const code = normalizePracticumClassCode(classCode).replace(/[^A-Z0-9_-]/g, '-');
  return `${course}_${code}`;
}
