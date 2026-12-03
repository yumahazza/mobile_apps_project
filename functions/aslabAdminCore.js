/** Pure validation and normalization for Aslab master data. */
const MIN_GLOBAL_GRACE_MINUTES = 0;
const MAX_GLOBAL_GRACE_MINUTES = 180;
const DEFAULT_GLOBAL_GRACE_MINUTES = 15;
const MIN_GLOBAL_FINE_IDR = 1;
const MAX_GLOBAL_FINE_IDR = Number.MAX_SAFE_INTEGER;

class AslabAdminError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function slugifyCourseId(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function validateCourseInput(body, allowPartial = false) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
  const suppliedId = typeof body.courseId === 'string' ? body.courseId.trim() : '';
  const courseId = suppliedId ? slugifyCourseId(suppliedId) : slugifyCourseId(code || name);

  if (!allowPartial || name) {
    if (name.length < 2 || name.length > 120) {
      throw new AslabAdminError(400, 'INVALID_COURSE_NAME', 'Nama mata praktikum wajib 2–120 karakter.');
    }
  }
  if (code && !/^[A-Z0-9][A-Z0-9._-]{1,29}$/.test(code)) {
    throw new AslabAdminError(400, 'INVALID_COURSE_CODE', 'Kode mata praktikum hanya boleh berisi huruf kapital, angka, titik, garis bawah, atau tanda hubung (2–30 karakter).');
  }
  if (!allowPartial && !courseId) {
    throw new AslabAdminError(400, 'INVALID_COURSE_ID', 'ID mata praktikum tidak dapat dibentuk. Isi nama atau kode mata praktikum.');
  }
  if (suppliedId && (suppliedId.length > 80 || !/^[a-z0-9][a-z0-9-]*$/.test(suppliedId))) {
    throw new AslabAdminError(400, 'INVALID_COURSE_ID', 'ID mata praktikum harus menggunakan huruf kecil, angka, dan tanda hubung (kebab-case).');
  }
  return { courseId, name, code };
}

function parseStrictPositiveOrZeroInteger(value, field, code) {
  if (value === null || value === undefined || (typeof value !== 'number' && !String(value).trim())) {
    throw new AslabAdminError(400, code, `${field} wajib diisi.`);
  }
  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) {
    throw new AslabAdminError(400, code, `${field} harus berupa bilangan bulat.`);
  }
  const parsed = typeof value === 'number' ? value : Number(value.trim());
  if (!Number.isSafeInteger(parsed)) throw new AslabAdminError(400, code, `${field} harus berupa bilangan bulat aman.`);
  return parsed;
}

function validateGlobalGracePeriod(value) {
  const minutes = parseStrictPositiveOrZeroInteger(value, 'Grace period global', 'INVALID_GLOBAL_GRACE_PERIOD');
  if (minutes < MIN_GLOBAL_GRACE_MINUTES || minutes > MAX_GLOBAL_GRACE_MINUTES) {
    throw new AslabAdminError(400, 'INVALID_GLOBAL_GRACE_PERIOD', `Grace period global harus bilangan bulat ${MIN_GLOBAL_GRACE_MINUTES}–${MAX_GLOBAL_GRACE_MINUTES} menit.`);
  }
  return minutes;
}

function validateGlobalFineAmount(value) {
  const amount = parseStrictPositiveOrZeroInteger(value, 'Nominal denda global', 'INVALID_GLOBAL_FINE_AMOUNT');
  if (amount <= 0) throw new AslabAdminError(400, 'INVALID_GLOBAL_FINE_AMOUNT', 'Denda global harus berupa bilangan bulat rupiah positif.');
  return amount;
}

module.exports = {
  AslabAdminError,
  slugifyCourseId,
  validateCourseInput,
  validateGlobalGracePeriod,
  validateGlobalFineAmount,
  MIN_GLOBAL_GRACE_MINUTES,
  MAX_GLOBAL_GRACE_MINUTES,
  DEFAULT_GLOBAL_GRACE_MINUTES,
  MIN_GLOBAL_FINE_IDR,
  MAX_GLOBAL_FINE_IDR,
};
