/**
 * Script Pengujian Sistem Multi-Tema (DSG.md: Default, Violis, Fallino, Winkle)
 *
 * Memverifikasi modul produksi `src/constants/themePalettes.ts`:
 * 1. Default theme ID = 'default' dan daftar lengkap 4 tema
 * 2. Validasi ID tema (`isValidAppThemeId`) dan metadata `APP_THEME_OPTIONS` (4 swatch hex)
 * 3. Paritas kunci token di semua 4 tema tanpa nilai kosong
 * 4. Nilai warna inti sesuai spesifikasi DSG.md untuk Default, Violis, Fallino, Winkle
 * 5. Kontras WCAG AA (>= 4.5:1) untuk pasangan teks dan latar utama pada seluruh tema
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

  console.log('=== PENGUJIAN MULTI-TEMA DSG (DEFAULT, VIOLIS, FALLINO, WINKLE) ===\n');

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
      JSON.stringify(APP_THEME_IDS) === JSON.stringify(['default', 'violis', 'fallino', 'winkle']),
      'APP_THEME_IDS harus berisi default, violis, fallino, winkle',
    );
  });

  run('isValidAppThemeId memvalidasi 4 tema resmi & menolak input liar', () => {
    for (const id of ['default', 'violis', 'fallino', 'winkle']) {
      assert(isValidAppThemeId(id) === true, `Harus valid: ${id}`);
    }
    for (const bad of ['', 'dark', 'light', 'DEFAULT', null, undefined, 123, {}]) {
      assert(isValidAppThemeId(bad) === false, `Harus ditolak: ${String(bad)}`);
    }
  });

  run('APP_THEME_OPTIONS lengkap untuk 2x2 picker Profil -> Pengaturan', () => {
    assert(APP_THEME_OPTIONS.length === 4, 'Harus ada tepat 4 opsi tema');
    APP_THEME_OPTIONS.forEach((opt, idx) => {
      assert(opt.id === APP_THEME_IDS[idx], `Urutan tema index ${idx} cocok`);
      assert(typeof opt.name === 'string' && opt.name.length > 0, 'Nama tema terisi');
      assert(typeof opt.subtitle === 'string' && opt.subtitle.length > 0, 'Subtitle tema terisi');
      assert(opt.swatches.length === 4, `Swatches ${opt.id} harus berjumlah 4`);
      opt.swatches.forEach((hex) => parseHexColor(hex));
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

  run('Token warna utama sesuai spesifikasi DSG.md', () => {
    const d = getThemeColors('default');
    assert(d.background === '#F5F5F2', 'default.background');
    assert(d.primary === '#1F2A44', 'default.primary');
    assert(d.accent === '#E1FF7C', 'default.accent');
    assert(d.secondaryAccent === '#4AD1B0', 'default.secondaryAccent');
    assert(d.inkPrimary === '#2E2E2E', 'default.inkPrimary');
    assert(d.surfaceSecondary === '#DBDBDB', 'default.surfaceSecondary');

    const v = getThemeColors('violis');
    assert(v.background === '#FEFBF5', 'violis.background');
    assert(v.primary === '#4B3193', 'violis.primary');
    assert(v.accent === '#E6A23D', 'violis.accent');
    assert(v.inkPrimary === '#200D57', 'violis.inkPrimary');

    const f = getThemeColors('fallino');
    assert(f.background === '#F1EFE8', 'fallino.background');
    assert(f.primary === '#004F54', 'fallino.primary');
    assert(f.accent === '#FBA765', 'fallino.accent');
    assert(f.inkPrimary === '#102C33', 'fallino.inkPrimary');

    const w = getThemeColors('winkle');
    assert(w.background === '#EBFFF6', 'winkle.background');
    assert(w.primary === '#64186B', 'winkle.primary');
    assert(w.accent === '#57DE9F', 'winkle.accent');
    assert(w.inkPrimary === '#03300A', 'winkle.inkPrimary');
  });

  run('Kontras WCAG AA (>= 4.5:1 normal, >= 3.0:1 display/grafis) terpenuhi pada 4 tema', () => {
    for (const themeId of APP_THEME_IDS) {
      const c = getThemeColors(themeId);
      const normalPairs = [
        ['inkPrimary on background', c.inkPrimary, c.background],
        ['inkPrimary on surface', c.inkPrimary, c.surface],
        ['inkPrimary on surfaceSubtle', c.inkPrimary, c.surfaceSubtle],
        ['inkPrimary on surfaceSecondary', c.inkPrimary, c.surfaceSecondary],
        ['textSecondary on background', c.textSecondary, c.background],
        ['textSecondary on surface', c.textSecondary, c.surface],
        ['accentInk on accent', c.accentInk, c.accent],
        ['tetsuKon on nordicBreeze', c.tetsuKon, c.nordicBreeze],
        ['white on primary', c.white, c.primary],
        ['white on heroBg', c.white, c.heroBg],
        ['white on navbarDock', c.white, c.navbarDock],
      ];

      for (const [label, fg, bg] of normalPairs) {
        const ratio = contrastRatio(fg, bg);
        assert(
          ratio >= 4.5,
          `${themeId} [${label}] (${fg} / ${bg}) contrast ${ratio.toFixed(2)} < 4.5`,
        );
      }

      const displayPairs = [['accent on heroBg', c.accent, c.heroBg]];
      for (const [label, fg, bg] of displayPairs) {
        const ratio = contrastRatio(fg, bg);
        assert(
          ratio >= 3.0,
          `${themeId} [${label}] (${fg} / ${bg}) contrast ${ratio.toFixed(2)} < 3.0`,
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
