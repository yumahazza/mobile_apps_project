/**
 * Yuma — Script Pengujian Otomatis Master Lab, Kebijakan Presensi, Arsip & Migrasi (Sprint 4 — S4-Y01)
 *
 * Menguji langsung modul produksi `src/services/laboratoryPolicyCore.ts` dan
 * perencana migrasi `scripts/migrate-sprint4-labs.js`:
 * 1. Parsing & validasi input laboratorium Sprint 4 (`courseId`, `laboratoryCode`, `radius`,
 *    `gracePeriodMinutes` 0–180 integer, `fineAmount` Rp10.000–Rp50.000 integer)
 * 2. Evaluasi kesiapan policy (`hasValidAttendancePolicy`) & pembuatan `policySnapshot` untuk sesi Hana (`S4-H03`)
 * 3. Strategi penghapusan aman (`decideLaboratoryRemovalStrategy`): tolak sesi `DIBUKA`,
 *    arsip (`active: false`) bila direferensikan jadwal historis/mendatang, hard delete hanya jika 0 referensi
 * 4. Penyaringan cakupan (`filterLaboratoriesByScope`): sembunyikan lab legacy sebelum migrasi dari Aslab,
 *    filter `courseId`/`courseIds`, dan pisahkan lab aktif vs arsip
 * 5. Perencana migrasi lab lama (`planLaboratoryMigration`): idempotent skip untuk dokumen yang sudah sesuai,
 *    deteksi tabrakan `(courseId, laboratoryCode)` di mapping maupun DB existing, dan penjagaan ID dokumen lama
 */

const { planLaboratoryMigration } = require('./migrate-sprint4-labs.js');

async function main() {
  const policyCore = await import('../src/services/laboratoryPolicyCore.ts');

  const {
    buildSessionPolicySnapshot,
    decideLaboratoryRemovalStrategy,
    filterLaboratoriesByScope,
    hasValidAttendancePolicy,
    isLegacyUnmigratedLaboratory,
    parseFineAmountInput,
    parseGracePeriodInput,
    validateSprint4LaboratoryCreateInput,
    validateSprint4LaboratoryUpdateInput,
  } = policyCore;

  console.log('=== PENGUJIAN MASTER LABORATORIUM, POLICY & MIGRASI (S4-Y01 — YUMA) ===\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (!condition) {
      throw new Error(message || 'Assertion failed');
    }
  }

  function run(name, fn) {
    try {
      fn();
      console.log(`[PASS] ${name}`);
      passed += 1;
    } catch (err) {
      console.error(`[FAIL] ${name}: ${err instanceof Error ? err.message : String(err)}`);
      failed += 1;
    }
  }

  const validCreate = {
    courseId: 'IF301-PPK',
    laboratoryCode: 'LAB-KOM-01',
    name: 'Laboratorium Pemrograman 1',
    building: 'Gedung Ilmu Komputer',
    floor: '2',
    latitude: -7.770615,
    longitude: 110.377812,
    radius: 50,
    gracePeriodMinutes: 10,
    fineAmount: 15000,
  };

  // 1. Parsing integer ketat grace & denda
  run('parseGracePeriodInput & parseFineAmountInput menolak desimal dan karakter non-angka', () => {
    assert(parseGracePeriodInput('0') === 0, 'Grace 0 harus valid');
    assert(parseGracePeriodInput('15') === 15, 'Grace 15 harus valid');
    assert(parseGracePeriodInput('10.5') === null, 'Grace desimal harus ditolak');
    assert(parseFineAmountInput('25000') === 25000, 'Denda 25000 harus valid');
    assert(parseFineAmountInput('Rp25.000') === null, 'String berformat simbol harus ditolak parser mentah');
  });

  // 2. Validasi Create & Update Sprint 4
  run('validateSprint4LaboratoryCreateInput menegakkan batas courseId, kode, koordinat, radius, grace & denda', () => {
    assert(
      validateSprint4LaboratoryCreateInput(validCreate) === null,
      'Data lengkap valid harus lolos',
    );
    assert(
      validateSprint4LaboratoryCreateInput({ ...validCreate, gracePeriodMinutes: 0, fineAmount: 10000 }) === null,
      'Batas bawah grace=0 dan fine=10000 harus lolos',
    );
    assert(
      validateSprint4LaboratoryCreateInput({ ...validCreate, gracePeriodMinutes: 180, fineAmount: 50000 }) === null,
      'Batas atas grace=180 dan fine=50000 harus lolos',
    );
    assert(
      validateSprint4LaboratoryCreateInput({ ...validCreate, courseId: 'IF 301/A' }) !== null,
      'courseId berspasi atau garis miring harus ditolak',
    );
    assert(
      validateSprint4LaboratoryCreateInput({ ...validCreate, laboratoryCode: 'A' }) !== null,
      'Kode lab 1 karakter harus ditolak',
    );
    assert(
      validateSprint4LaboratoryCreateInput({ ...validCreate, gracePeriodMinutes: -1 }) !== null &&
        validateSprint4LaboratoryCreateInput({ ...validCreate, gracePeriodMinutes: 181 }) !== null,
      'Grace di luar 0..180 harus ditolak',
    );
    assert(
      validateSprint4LaboratoryCreateInput({ ...validCreate, fineAmount: 9999 }) !== null &&
        validateSprint4LaboratoryCreateInput({ ...validCreate, fineAmount: 50001 }) !== null,
      'Denda di luar Rp10.000..Rp50.000 harus ditolak',
    );
    assert(
      validateSprint4LaboratoryUpdateInput({
        name: validCreate.name,
        building: validCreate.building,
        floor: validCreate.floor,
        latitude: validCreate.latitude,
        longitude: validCreate.longitude,
        radius: 50,
        gracePeriodMinutes: 10,
        fineAmount: 20000,
        active: false,
      }) === null,
      'Update dengan active=false harus valid',
    );
  });

  // 3. Policy readiness & Session Policy Snapshot (integrasi S4-H03 Hana)
  run('hasValidAttendancePolicy menolak lab legacy/arsip dan buildSessionPolicySnapshot menghasilkan snapshot bersih', () => {
    const legacyLab = {
      id: 'legacy-1',
      name: 'Lab Lama',
      building: 'Gedung A',
      floor: '1',
      latitude: -7.77,
      longitude: 110.37,
      radius: 50,
      createdAt: '-',
      updatedAt: '-',
      active: true,
    };

    assert(isLegacyUnmigratedLaboratory(legacyLab) === true, 'Lab tanpa courseId/policy harus terdeteksi legacy');
    assert(hasValidAttendancePolicy(legacyLab) === false, 'Lab legacy tanpa policy dilarang membuka sesi baru');
    assert(buildSessionPolicySnapshot(legacyLab) === null, 'Snapshot lab legacy harus null');

    const migratedLab = {
      ...legacyLab,
      id: 'IF301-PPK_LAB-KOM-01',
      courseId: 'IF301-PPK',
      laboratoryCode: 'lab-kom-01',
      gracePeriodMinutes: 15,
      fineAmount: 20000,
      active: true,
    };
    assert(hasValidAttendancePolicy(migratedLab) === true, 'Lab aktif dengan policy lengkap harus valid');

    const snapshot = buildSessionPolicySnapshot(migratedLab);
    assert(
      snapshot !== null &&
        snapshot.laboratoryCode === 'LAB-KOM-01' &&
        snapshot.gracePeriodMinutes === 15 &&
        snapshot.fineAmount === 20000 &&
        snapshot.radius === 50,
      'Snapshot harus menyalin nilai policy secara utuh dan menormalkan kode lab',
    );

    const archivedLab = { ...migratedLab, active: false };
    assert(hasValidAttendancePolicy(archivedLab) === false, 'Lab arsip tidak boleh dipakai membuka sesi baru');
  });

  // 4. Keputusan Arsip vs Hard Delete
  run('decideLaboratoryRemovalStrategy menolak sesi DIBUKA, mengarsipkan lab berhistori, dan hard-delete lab baru', () => {
    const rejectOpen = decideLaboratoryRemovalStrategy('Lab Komputer 1', {
      openSchedules: [{ courseName: 'PPK', className: 'A' }],
      otherSchedules: [],
    });
    assert(
      rejectOpen.action === 'reject_open_session' && rejectOpen.reason.includes('DIBUKA'),
      'Sesi DIBUKA harus menolak penghapusan maupun pengarsipan',
    );

    const archiveUsed = decideLaboratoryRemovalStrategy('Lab Komputer 1', {
      openSchedules: [],
      otherSchedules: [{ id: 'sch-old-1' }, { id: 'sch-old-2' }],
    });
    assert(
      archiveUsed.action === 'archive' && archiveUsed.referencedCount === 2,
      'Lab yang direferensikan jadwal selesai/mendatang wajib diarsipkan, bukan hard delete',
    );

    const deleteUnused = decideLaboratoryRemovalStrategy('Lab Baru', {
      openSchedules: [],
      otherSchedules: [],
    });
    assert(
      deleteUnused.action === 'hard_delete' && deleteUnused.referencedCount === 0,
      'Lab yang belum pernah dipakai jadwal boleh di-hard delete',
    );
  });

  // 5. Penyaringan Scope Aslab & Penyembunyian Data Legacy
  run('filterLaboratoriesByScope menyembunyikan lab legacy & arsip dari Aslab serta membatasi sesuai courseIds', () => {
    const sampleLabs = [
      {
        id: 'legacy-unmigrated',
        name: 'Lab Sprint 3',
        building: 'G1',
        floor: '1',
        latitude: -7.7,
        longitude: 110.3,
        radius: 50,
        createdAt: '-',
        updatedAt: '-',
        active: true,
      },
      {
        id: 'IF301_LAB-01',
        courseId: 'IF301',
        laboratoryCode: 'LAB-01',
        name: 'Lab Aktif IF301',
        building: 'G1',
        floor: '2',
        latitude: -7.7,
        longitude: 110.3,
        radius: 50,
        gracePeriodMinutes: 10,
        fineAmount: 15000,
        createdAt: '-',
        updatedAt: '-',
        active: true,
      },
      {
        id: 'IF301_LAB-02',
        courseId: 'IF301',
        laboratoryCode: 'LAB-02',
        name: 'Lab Arsip IF301',
        building: 'G1',
        floor: '3',
        latitude: -7.7,
        longitude: 110.3,
        radius: 50,
        gracePeriodMinutes: 10,
        fineAmount: 15000,
        createdAt: '-',
        updatedAt: '-',
        active: false,
      },
      {
        id: 'IF402_LAB-01',
        courseId: 'IF402',
        laboratoryCode: 'LAB-01',
        name: 'Lab Course Lain',
        building: 'G2',
        floor: '1',
        latitude: -7.7,
        longitude: 110.3,
        radius: 50,
        gracePeriodMinutes: 10,
        fineAmount: 15000,
        createdAt: '-',
        updatedAt: '-',
        active: true,
      },
    ];

    const aslabActiveScope = filterLaboratoriesByScope(sampleLabs, {
      courseIds: ['IF301'],
    });
    assert(
      aslabActiveScope.length === 1 && aslabActiveScope[0].id === 'IF301_LAB-01',
      'Aslab IF301 hanya boleh melihat lab aktif di IF301 (bukan legacy dan bukan IF402)',
    );

    const aslabWithArchive = filterLaboratoriesByScope(sampleLabs, {
      courseIds: ['IF301'],
      includeArchived: true,
    });
    assert(
      aslabWithArchive.length === 2,
      'includeArchived=true harus menyertakan lab arsip milik course tersebut tetapi tetap menolak legacy & course lain',
    );
  });

  // 6. Perencana Migrasi Idempotent Lab Legacy (`planLaboratoryMigration`)
  run('planLaboratoryMigration menjaga ID lama, melewati dokumen yang sudah identik, dan menolak konflik kode', () => {
    const existingDbDocs = [
      {
        id: 'old_doc_1',
        name: 'Lab Komputer Dasar',
        building: 'Gedung F',
        floor: '2',
        latitude: -7.77,
        longitude: 110.37,
        radius: 50,
      },
      {
        id: 'old_doc_2',
        courseId: 'IF301',
        laboratoryCode: 'LAB-JAR-02',
        name: 'Lab Jaringan',
        building: 'Gedung F',
        floor: '3',
        latitude: -7.77,
        longitude: 110.37,
        radius: 40,
        gracePeriodMinutes: 15,
        fineAmount: 20000,
        active: true,
      },
    ];

    const validPlan = planLaboratoryMigration(existingDbDocs, [
      {
        laboratoryId: 'old_doc_1',
        courseId: 'IF301',
        laboratoryCode: 'lab-kom-01',
        gracePeriodMinutes: 10,
        fineAmount: 15000,
      },
      {
        laboratoryId: 'old_doc_2',
        courseId: 'IF301',
        laboratoryCode: 'LAB-JAR-02',
        gracePeriodMinutes: 15,
        fineAmount: 20000,
      },
    ]);

    assert(validPlan.ok === true, `Rencana valid tidak boleh error: ${validPlan.errors.join('; ')}`);
    assert(
      validPlan.summary.toUpdate === 1 && validPlan.summary.skippedIdentical === 1,
      '1 dokumen baru diupdate, 1 dokumen yang sudah identik wajib di-skip secara idempotent',
    );
    assert(
      validPlan.actions[0].laboratoryId === 'old_doc_1' &&
        validPlan.actions[0].patch.laboratoryCode === 'LAB-KOM-01',
      'ID dokumen lama old_doc_1 tetap dipertahankan dan kode ternormalisasi uppercase',
    );

    // Uji deteksi konflik kode dengan dokumen existing lain di DB
    const conflictPlan = planLaboratoryMigration(existingDbDocs, [
      {
        laboratoryId: 'old_doc_1',
        courseId: 'IF301',
        laboratoryCode: 'LAB-JAR-02', // Sudah dipakai oleh old_doc_2!
        gracePeriodMinutes: 10,
        fineAmount: 15000,
      },
    ]);
    assert(
      conflictPlan.ok === false &&
        conflictPlan.errors.some((e) => e.includes('old_doc_2')),
      'Konflik kode dengan dokumen Firestore lain pada course yang sama harus ditolak',
    );
  });

  console.log('\n========================================');
  console.log(`TOTAL PENGUJIAN S4-Y01: ${passed + failed}`);
  console.log(`HASIL: ${passed} PASS, ${failed} FAIL`);
  console.log('========================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal error saat menjalankan test-sprint4-labs:', err);
  process.exit(1);
});
