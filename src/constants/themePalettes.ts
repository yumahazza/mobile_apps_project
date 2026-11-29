/**
 * Multi-theme palettes aligned with DSG.md (Default, Violis, Fallino, Winkle).
 * Pure TypeScript without React Native / CSS imports so Node test scripts can import directly.
 */

export type AppThemeId = 'default' | 'violis' | 'fallino' | 'winkle';

export const DEFAULT_APP_THEME_ID: AppThemeId = 'default';

export const APP_THEME_IDS: readonly AppThemeId[] = [
  'default',
  'violis',
  'fallino',
  'winkle',
];

export function isValidAppThemeId(value: unknown): value is AppThemeId {
  return (
    value === 'default' ||
    value === 'violis' ||
    value === 'fallino' ||
    value === 'winkle'
  );
}

export interface AppThemeOption {
  id: AppThemeId;
  name: string;
  subtitle: string;
  swatches: readonly [string, string, string, string];
}

export const APP_THEME_OPTIONS: readonly AppThemeOption[] = [
  {
    id: 'default',
    name: 'Default',
    subtitle: 'Navy & Lime',
    swatches: ['#1F2A44', '#E1FF7C', '#4AD1B0', '#DBDBDB'],
  },
  {
    id: 'violis',
    name: 'Violis',
    subtitle: 'Violet & Gold',
    swatches: ['#4B3193', '#E6A23D', '#EDD69A', '#200D57'],
  },
  {
    id: 'fallino',
    name: 'Fallino',
    subtitle: 'Teal & Amber',
    swatches: ['#004F54', '#FBA765', '#66023C', '#765A3F'],
  },
  {
    id: 'winkle',
    name: 'Winkle',
    subtitle: 'Mint & Plum',
    swatches: ['#64186B', '#57DE9F', '#B6B1F6', '#03300A'],
  },
];

interface ThemeSeedPalette {
  background: string;
  surface: string;
  surfaceSubtle: string;
  surfaceSecondary: string;
  inkPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryHover: string;
  navbarDock: string;
  accent: string;
  accentInk: string;
  secondaryAccent: string;
  accentAlt: string;
  border: string;
  divider: string;
  softBlue: string;
  lightBlue: string;
  scrim: string;
  pastelPinkSoft: string;
  pastelPinkText: string;
  pastelVioletSoft: string;
  pastelVioletText: string;
}

const SHARED_STATUS_COLORS = {
  opened: '#166534',
  openedSoft: '#DCFCE7',
  openedBorder: '#BBF7D0',
  notOpened: '#92400E',
  notOpenedSoft: '#FEF3C7',
  warningBorder: '#FDE68A',
  finished: '#4A5073',
  finishedSoft: '#E2E8F0',
  danger: '#DC2626',
  dangerText: '#B91C1C',
  dangerSoft: '#FEE2E2',
  dangerBorder: '#FECACA',
  error: '#DC2626',
  errorSoft: '#FEE2E2',
  success: '#166534',
  successBg: '#DCFCE7',
  warning: '#92400E',
  warningBg: '#FEF3C7',
  completed: '#4A5073',
  completedBg: '#E2E8F0',
  mapLabPin: '#D97706',
  mapLabSelected: '#F59E0B',
  mapUserPin: '#2563EB',
  white: '#FFFFFF',
  inputErrorBg: '#FFFBFB',
  heroSurfaceSoft: 'rgba(255, 255, 255, 0.14)',
  heroBorderSoft: 'rgba(255, 255, 255, 0.22)',
  heroTextMuted: 'rgba(255, 255, 255, 0.88)',
  navbarDockBorder: 'rgba(255, 255, 255, 0.12)',
  navbarInactive: '#D3DDE7',
} as const;

const THEME_SEEDS: Record<AppThemeId, ThemeSeedPalette> = {
  default: {
    background: '#F5F5F2',
    surface: '#FFFFFF',
    surfaceSubtle: '#FAF9F6',
    surfaceSecondary: '#DBDBDB',
    inkPrimary: '#2E2E2E',
    textSecondary: '#4B5568',
    textMuted: '#5C6475',
    primary: '#1F2A44',
    primaryHover: '#161E31',
    navbarDock: '#1F2A44',
    accent: '#E1FF7C',
    accentInk: '#1F2A44',
    secondaryAccent: '#4AD1B0',
    accentAlt: '#DBDBDB',
    border: '#C9CDD4',
    divider: '#E2E4E8',
    softBlue: '#E8ECF2',
    lightBlue: '#D0D7E2',
    scrim: 'rgba(31, 42, 68, 0.5)',
    pastelPinkSoft: '#FCE7F3',
    pastelPinkText: '#9D174D',
    pastelVioletSoft: '#E3F8F3',
    pastelVioletText: '#0F5243',
  },
  violis: {
    background: '#FEFBF5',
    surface: '#FFFFFF',
    surfaceSubtle: '#FCF8EE',
    surfaceSecondary: '#EDD69A',
    inkPrimary: '#200D57',
    textSecondary: '#4E3D7A',
    textMuted: '#5E4E8A',
    primary: '#4B3193',
    primaryHover: '#3A2376',
    navbarDock: '#16052B',
    accent: '#E6A23D',
    accentInk: '#16052B',
    secondaryAccent: '#EDD69A',
    accentAlt: '#4B3193',
    border: '#DFD4B8',
    divider: '#ECE3CA',
    softBlue: '#F3EEFA',
    lightBlue: '#DDD1F3',
    scrim: 'rgba(22, 5, 43, 0.52)',
    pastelPinkSoft: '#FCE7F3',
    pastelPinkText: '#9D174D',
    pastelVioletSoft: '#EFEAFF',
    pastelVioletText: '#200D57',
  },
  fallino: {
    background: '#F1EFE8',
    surface: '#FFFFFF',
    surfaceSubtle: '#F6F4EE',
    surfaceSecondary: '#E8DFD1',
    inkPrimary: '#102C33',
    textSecondary: '#5B4631',
    textMuted: '#6A533D',
    primary: '#004F54',
    primaryHover: '#003A3E',
    navbarDock: '#102C33',
    accent: '#FBA765',
    accentInk: '#102C33',
    secondaryAccent: '#66023C',
    accentAlt: '#765A3F',
    border: '#D5CFC2',
    divider: '#E4DFD4',
    softBlue: '#E7F0F0',
    lightBlue: '#C7DBDC',
    scrim: 'rgba(16, 44, 51, 0.52)',
    pastelPinkSoft: '#F8E6F0',
    pastelPinkText: '#66023C',
    pastelVioletSoft: '#EFE6DC',
    pastelVioletText: '#5B4631',
  },
  winkle: {
    background: '#EBFFF6',
    surface: '#FFFFFF',
    surfaceSubtle: '#F4FFF9',
    surfaceSecondary: '#B6B1F6',
    inkPrimary: '#03300A',
    textSecondary: '#245232',
    textMuted: '#2E623D',
    primary: '#64186B',
    primaryHover: '#4C1152',
    navbarDock: '#03300A',
    accent: '#57DE9F',
    accentInk: '#03300A',
    secondaryAccent: '#B6B1F6',
    accentAlt: '#57DE9F',
    border: '#B8E3CE',
    divider: '#CEEFE0',
    softBlue: '#F5EAF6',
    lightBlue: '#E5CBE8',
    scrim: 'rgba(3, 48, 10, 0.5)',
    pastelPinkSoft: '#F5EAF6',
    pastelPinkText: '#64186B',
    pastelVioletSoft: '#ECEAFE',
    pastelVioletText: '#2A216D',
  },
};

export interface ThemeColors {
  cloudDancer: string;
  tetsuKon: string;
  intergalactic: string;
  durantaYellow: string;
  nordicBreeze: string;
  lightViolet: string;

  heroBg: string;
  accentInk: string;
  secondaryAccent: string;
  accentAlt: string;

  navbarDock: string;
  navbarDockBorder: string;
  navbarActive: string;
  navbarTosca: string;
  navbarInactive: string;

  pastelMint: string;
  pastelPinkSoft: string;
  pastelPinkText: string;
  pastelVioletSoft: string;
  pastelVioletText: string;

  scrim: string;
  heroSurfaceSoft: string;
  heroBorderSoft: string;
  heroTextMuted: string;
  inputErrorBg: string;

  mapLabPin: string;
  mapLabSelected: string;
  mapUserPin: string;

  deepNavy: string;
  accentBlue: string;
  lightBlue: string;
  softBlue: string;

  primary: string;
  primaryHover: string;
  deepBlue: string;
  accent: string;
  primary500: string;
  primary100: string;
  primary50: string;

  opened: string;
  openedSoft: string;
  openedBorder: string;
  notOpened: string;
  notOpenedSoft: string;
  warningBorder: string;
  finished: string;
  finishedSoft: string;
  danger: string;
  dangerText: string;
  dangerSoft: string;
  dangerBorder: string;
  error: string;
  errorSoft: string;
  info: string;
  infoSoft: string;
  infoBorder: string;

  neutral950: string;
  neutral700: string;
  neutral500: string;
  neutral400: string;
  neutral300: string;
  neutral200: string;
  neutral100: string;
  neutral50: string;
  white: string;

  navyHeading: string;
  inkPrimary: string;
  background: string;
  surface: string;
  surfaceSubtle: string;
  surfaceSecondary: string;
  surfaceAlternate: string;
  border: string;
  divider: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  completed: string;
  completedBg: string;
}

export function buildThemePalette(themeId: AppThemeId): ThemeColors {
  const seed = THEME_SEEDS[themeId] ?? THEME_SEEDS.default;

  return {
    ...SHARED_STATUS_COLORS,

    cloudDancer: seed.background,
    tetsuKon: seed.accentInk,
    intergalactic: seed.primary,
    durantaYellow: seed.accent,
    nordicBreeze: seed.surfaceSecondary,
    lightViolet: seed.secondaryAccent,

    heroBg: seed.primary,
    accentInk: seed.accentInk,
    secondaryAccent: seed.secondaryAccent,
    accentAlt: seed.accentAlt,

    navbarDock: seed.navbarDock,
    navbarActive: seed.accent,
    navbarTosca: seed.accent,

    pastelMint: seed.secondaryAccent,
    pastelPinkSoft: seed.pastelPinkSoft,
    pastelPinkText: seed.pastelPinkText,
    pastelVioletSoft: seed.pastelVioletSoft,
    pastelVioletText: seed.pastelVioletText,

    scrim: seed.scrim,

    deepNavy: seed.navbarDock,
    accentBlue: seed.primary,
    lightBlue: seed.lightBlue,
    softBlue: seed.softBlue,

    primary: seed.primary,
    primaryHover: seed.primaryHover,
    deepBlue: seed.navbarDock,
    accent: seed.accent,
    primary500: seed.primary,
    primary100: seed.surfaceSecondary,
    primary50: seed.softBlue,

    info: seed.primary,
    infoSoft: seed.softBlue,
    infoBorder: seed.lightBlue,

    neutral950: seed.inkPrimary,
    neutral700: seed.textSecondary,
    neutral500: seed.textSecondary,
    neutral400: seed.textMuted,
    neutral300: seed.border,
    neutral200: seed.divider,
    neutral100: seed.surfaceSecondary,
    neutral50: seed.surfaceSubtle,

    navyHeading: seed.inkPrimary,
    inkPrimary: seed.inkPrimary,
    background: seed.background,
    surface: seed.surface,
    surfaceSubtle: seed.surfaceSubtle,
    surfaceSecondary: seed.surfaceSecondary,
    surfaceAlternate: seed.secondaryAccent,
    border: seed.border,
    divider: seed.divider,
    textPrimary: seed.inkPrimary,
    textSecondary: seed.textSecondary,
    textMuted: seed.textMuted,
  };
}

const THEME_CACHE: Record<AppThemeId, ThemeColors> = {
  default: buildThemePalette('default'),
  violis: buildThemePalette('violis'),
  fallino: buildThemePalette('fallino'),
  winkle: buildThemePalette('winkle'),
};

export function getThemeColors(themeId: AppThemeId): ThemeColors {
  return THEME_CACHE[themeId] ?? THEME_CACHE.default;
}
