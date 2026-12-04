/**
 * Script Pengujian Sistem Multi-Tema (Default, Rose, Fence, Celtic)
 *
 * Memverifikasi modul produksi `src/constants/themePalettes.ts`:
 * 1. Default theme ID = 'default' dan daftar lengkap 4 tema
 * 2. Validasi ID tema (`isValidAppThemeId`) dan penolakan ID usang ('violis', 'fallino', 'winkle', 'vivid')
 * 3. Metadata `APP_THEME_OPTIONS` hanya menampilkan ID dan nama 4 tema untuk 2x2 picker Profil -> Pengaturan
 * 4. Paritas kunci token di semua 4 tema tanpa nilai kosong
 * 5. Nilai palet retro-modern baru terpasang sesuai spesifikasi untuk Default, Rose, Fence, Celtic
 * 6. Kontras WCAG AA (>= 4.5:1) terpenuhi pada seluruh pasangan warna teks & latar
 */

function parseHexColor(hex) {
  if (typeof hex !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    throw new Error(`Invalid #RRGGBB hex color: ${String(hex)}`);
  }
  const intVal = Number.parseInt(hex.slice(1), 16);
  return {
    r: (intVal >> 16) & 255,
    g: (intVal >> 8) & 255,
    b: intVal & 255,
  };
}

function relativeLuminance(hex) {
  const { r, g, b } = parseHexColor(hex);
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

async function main() {
  const palettes = await import('../src/constants/themePalettes.ts');
  const {
    APP_THEME_IDS,
    APP_THEME_OPTIONS,
    DEFAULT_APP_THEME_ID,
    buildThemePalette,
    getThemeColors,
    isValidAppThemeId,
  } = palettes;

  console.log('=== PENGUJIAN MULTI-TEMA (DEFAULT, ROSE, FENCE, CELTIC) ===\n');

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
      passed += 1;
      console.log(`✔ ${name}`);
    } catch (error) {
      failed += 1;
      console.error(`✖ ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  run('Default theme adalah default dan daftar 4 tema lengkap', () => {
    assert(DEFAULT_APP_THEME_ID === 'default', 'DEFAULT_APP_THEME_ID harus default');
    assert(
      JSON.stringify(APP_THEME_IDS) === JSON.stringify(['default', 'rose', 'fence', 'celtic']),
      'APP_THEME_IDS harus berisi default, rose, fence, celtic',
    );
  });

  run('isValidAppThemeId memvalidasi 4 tema resmi & menolak nama lama/liar', () => {
    for (const id of ['default', 'rose', 'fence', 'celtic']) {
      assert(isValidAppThemeId(id) === true, `Harus valid: ${id}`);
    }
    for (const bad of ['', 'violis', 'fallino', 'winkle', 'vivid', 'dark', 'DEFAULT', null, undefined, 123, {}]) {
      assert(isValidAppThemeId(bad) === false, `Harus ditolak: ${String(bad)}`);
    }
  });

  run('APP_THEME_OPTIONS hanya berisi ID & nama tema untuk picker Profil -> Pengaturan', () => {
    assert(APP_THEME_OPTIONS.length === 4, 'Harus ada tepat 4 opsi tema');
    const expectedNames = ['Default', 'Rose', 'Fence', 'Celtic'];
    APP_THEME_OPTIONS.forEach((opt, idx) => {
      assert(opt.id === APP_THEME_IDS[idx], `Urutan tema index ${idx} cocok`);
      assert(opt.name === expectedNames[idx], `Nama tema index ${idx} harus ${expectedNames[idx]}`);
      assert(!('swatches' in opt), `Opsi ${opt.id} tidak perlu swatches di Pengaturan`);
      assert(!('subtitle' in opt), `Opsi ${opt.id} cukup nama tema saja`);
    });
  });

  run('Paritas kunci token warna identik across all 4 themes', () => {
    const baseKeys = Object.keys(getThemeColors('default')).sort();
    for (const themeId of APP_THEME_IDS) {
      const palette = getThemeColors(themeId);
      const keys = Object.keys(palette).sort();
      assert(
        JSON.stringify(keys) === JSON.stringify(baseKeys),
        `Kunci token ${themeId} berbeda dari default`,
      );
      for (const k of keys) {
        assert(
          typeof palette[k] === 'string' && palette[k].trim().length > 0,
          `Token ${themeId}.${k} tidak boleh kosong`,
        );
      }
      const built = buildThemePalette(themeId);
      assert(
        JSON.stringify(built) === JSON.stringify(palette),
        `getThemeColors(${themeId}) harus konsisten dengan buildThemePalette`,
      );
    }
  });

  run('Seluruh warna palet murni (4 warna + hitam-putih retro, tanpa #000000/#FFFFFF dan tanpa warna tambahan)', () => {
    const allowedByTheme = {
      default: new Set(['#242359', '#FFC61E', '#0C7580', '#C93B28', '#FAF6EC', '#110F12']),
      rose: new Set(['#FEFAD2', '#ED679F', '#391C2D', '#FAF6EC', '#110F12']),
      fence: new Set(['#F1E48B', '#DB474D', '#472836', '#88B7B5', '#FAF6EC', '#110F12']),
      celtic: new Set(['#FEF8F0', '#092122', '#235354', '#E2F3A9', '#FAF6EC', '#110F12']),
    };
    const statusKeys = new Set([
      'opened', 'openedSoft', 'openedBorder', 'notOpened', 'notOpenedSoft', 'warningBorder',
      'warningIndicator', 'chartTrack', 'neutral100',
      'finished', 'finishedSoft', 'danger', 'dangerText', 'dangerSoft', 'dangerBorder',
      'error', 'errorSoft', 'success', 'successBg', 'warning', 'warningBg',
      'completed', 'completedBg', 'mapLabPin', 'mapLabSelected', 'mapUserPin', 'inputErrorBg',
    ]);

    for (const themeId of APP_THEME_IDS) {
      const palette = getThemeColors(themeId);
      const allowed = allowedByTheme[themeId];
      for (const [key, value] of Object.entries(palette)) {
        if (statusKeys.has(key) || typeof value !== 'string') continue;
        if (value.startsWith('rgba(')) continue;
        const upper = value.toUpperCase();
        assert(upper !== '#FFFFFF' && upper !== '#000000', `${themeId}.${key} tidak boleh #FFFFFF/#000000`);
        assert(allowed.has(upper), `${themeId}.${key}=${value} di luar 4 warna palet + hitam/putih retro`);
      }
      assert(palette.chartTrack === '#D1D5DB', `${themeId}.chartTrack harus abu-abu #D1D5DB`);
      assert(palette.warningIndicator === '#EAB308', `${themeId}.warningIndicator (Izin) harus kuning #EAB308`);
    }

    const d = getThemeColors('default');
    assert(d.background === '#FAF6EC', 'default.background');
    assert(d.white === '#FAF6EC', 'default.white');
    assert(d.inkPrimary === '#110F12', 'default.inkPrimary');
    assert(d.primary === '#242359', 'default.primary');
    assert(d.accent === '#FFC61E', 'default.accent');
    assert(d.secondaryAccent === '#242359', 'default.secondaryAccent (avatar utama biru, bukan hijau tua)');
    assert(d.accentAlt === '#FFC61E', 'default.accentAlt (badge Besok kuning, bukan merah)');
    assert(d.textMuted === '#242359', 'default.textMuted (biru, bukan hijau tua)');

    const r = getThemeColors('rose');
    assert(r.background === '#FEFAD2', 'rose.background');
    assert(r.white === '#FAF6EC', 'rose.white');
    assert(r.inkPrimary === '#110F12', 'rose.inkPrimary');
    assert(r.primary === '#391C2D', 'rose.primary');
    assert(r.accent === '#ED679F', 'rose.accent');
    assert(r.secondaryAccent === '#391C2D', 'rose.secondaryAccent');
    assert(r.accentAlt === '#ED679F', 'rose.accentAlt (tanpa ungu #A855F7)');

    const f = getThemeColors('fence');
    assert(f.background === '#FAF6EC', 'fence.background');
    assert(f.white === '#FAF6EC', 'fence.white');
    assert(f.inkPrimary === '#110F12', 'fence.inkPrimary');
    assert(f.primary === '#472836', 'fence.primary');
    assert(f.accent === '#F1E48B', 'fence.accent');
    assert(f.secondaryAccent === '#472836', 'fence.secondaryAccent');
    assert(f.accentAlt === '#F1E48B', 'fence.accentAlt (badge Besok kuning lembut, bukan merah)');

    const c = getThemeColors('celtic');
    assert(c.background === '#FEF8F0', 'celtic.background');
    assert(c.white === '#FAF6EC', 'celtic.white');
    assert(c.inkPrimary === '#092122', 'celtic.inkPrimary');
    assert(c.primary === '#235354', 'celtic.primary');
    assert(c.accent === '#E2F3A9', 'celtic.accent');
    assert(c.secondaryAccent === '#235354', 'celtic.secondaryAccent');
    assert(c.accentAlt === '#E2F3A9', 'celtic.accentAlt');
  });

  run('Kontras WCAG AA (>= 4.5:1) terpenuhi di seluruh 4 tema', () => {
    for (const themeId of APP_THEME_IDS) {
      const c = getThemeColors(themeId);
      const pairs = [
        ['inkPrimary on background', c.inkPrimary, c.background],
        ['inkPrimary on surface', c.inkPrimary, c.surface],
        ['inkPrimary on surfaceSubtle', c.inkPrimary, c.surfaceSubtle],
        ['inkPrimary on surfaceSecondary', c.inkPrimary, c.surfaceSecondary],
        ['inkPrimary on lightViolet', c.inkPrimary, c.lightViolet],
        ['textSecondary on background', c.textSecondary, c.background],
        ['textSecondary on surface', c.textSecondary, c.surface],
        ['textMuted on background', c.textMuted, c.background],
        ['textMuted on surface', c.textMuted, c.surface],
        ['accentInk on accent', c.accentInk, c.accent],
        ['secondaryAccentInk on secondaryAccent', c.secondaryAccentInk, c.secondaryAccent],
        ['accentAltInk on accentAlt', c.accentAltInk, c.accentAlt],
        ['tetsuKon on nordicBreeze', c.tetsuKon, c.nordicBreeze],
        ['white on primary', c.white, c.primary],
        ['white on heroBg', c.white, c.heroBg],
        ['white on navbarDock', c.white, c.navbarDock],
        ['accent on heroBg', c.accent, c.heroBg],
      ];

      for (const [label, fg, bg] of pairs) {
        const ratio = contrastRatio(fg, bg);
        assert(
          ratio >= 4.5,
          `${themeId} [${label}] (${fg} / ${bg}) contrast ${ratio.toFixed(2)} < 4.5`,
        );
      }
    }
  });

  console.log(`\nRingkasan: ${passed} lulus, ${failed} gagal`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
