/**
 * Multi-theme palettes (Default, Vivid, Fence, Celtic).
 * Pure TypeScript without React Native / CSS imports so Node test scripts can import directly.
 */

export type AppThemeId = 'default' | 'vivid' | 'fence' | 'celtic';

export const DEFAULT_APP_THEME_ID: AppThemeId = 'default';

export const APP_THEME_IDS: readonly AppThemeId[] = [
  'default',
  'vivid',
  'fence',
  'celtic',
];

export function isValidAppThemeId(value: unknown): value is AppThemeId {
  return (
    value === 'default' ||
    value === 'vivid' ||
    value === 'fence' ||
    value === 'celtic'
  );
}

export interface AppThemeOption {
  id: AppThemeId;
  name: string;
}

export const APP_THEME_OPTIONS: readonly AppThemeOption[] = [
  { id: 'default', name: 'Default' },
  { id: 'vivid', name: 'Vivid' },
  { id: 'fence', name: 'Fence' },
  { id: 'celtic', name: 'Celtic' },
];

interface ThemeSeedPalette {
  background: string;
  surface: string;
  white: string;
  surfaceSubtle: string;
  surfaceSecondary: string;
  surfaceVioletSoft: string;
  inkPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryHover: string;
  navbarDock: string;
  accent: string;
  accentInk: string;
  secondaryAccent: string;
  secondaryAccentInk: string;
  accentAlt: string;
  accentAltInk: string;
  accentAltSoft: string;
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
  inputErrorBg: '#FEE2E2',
  heroSurfaceSoft: 'rgba(250, 246, 236, 0.14)',
  heroBorderSoft: 'rgba(250, 246, 236, 0.24)',
  heroTextMuted: 'rgba(250, 246, 236, 0.88)',
  navbarDockBorder: 'rgba(250, 246, 236, 0.14)',
  navbarInactive: 'rgba(250, 246, 236, 0.72)',
} as const;

const THEME_SEEDS: Record<AppThemeId, ThemeSeedPalette> = {
  default: {
    background: '#FAF6EC',
    surface: '#FAF6EC',
    white: '#FAF6EC',
    surfaceSubtle: '#FAF6EC',
    surfaceSecondary: '#FFC61E',
    surfaceVioletSoft: '#FAF6EC',
    inkPrimary: '#110F12',
    textSecondary: '#242359',
    textMuted: '#0C7580',
    primary: '#242359',
    primaryHover: '#242359',
    navbarDock: '#110F12',
    accent: '#FFC61E',
    accentInk: '#110F12',
    secondaryAccent: '#0C7580',
    secondaryAccentInk: '#FAF6EC',
    accentAlt: '#C93B28',
    accentAltInk: '#FAF6EC',
    accentAltSoft: '#FAF6EC',
    border: 'rgba(17, 15, 18, 0.22)',
    divider: 'rgba(17, 15, 18, 0.12)',
    softBlue: '#FFC61E',
    lightBlue: '#242359',
    scrim: 'rgba(17, 15, 18, 0.56)',
    pastelPinkSoft: '#C93B28',
    pastelPinkText: '#FAF6EC',
    pastelVioletSoft: '#FFC61E',
    pastelVioletText: '#110F12',
  },
  vivid: {
    background: '#FEFAD2',
    surface: '#FAF6EC',
    white: '#FAF6EC',
    surfaceSubtle: '#FEFAD2',
    surfaceSecondary: '#ED679F',
    surfaceVioletSoft: '#FEFAD2',
    inkPrimary: '#110F12',
    textSecondary: '#391C2D',
    textMuted: '#391C2D',
    primary: '#391C2D',
    primaryHover: '#391C2D',
    navbarDock: '#110F12',
    accent: '#ED679F',
    accentInk: '#110F12',
    secondaryAccent: '#A855F7',
    secondaryAccentInk: '#110F12',
    accentAlt: '#A855F7',
    accentAltInk: '#110F12',
    accentAltSoft: '#FEFAD2',
    border: 'rgba(17, 15, 18, 0.22)',
    divider: 'rgba(17, 15, 18, 0.12)',
    softBlue: '#FEFAD2',
    lightBlue: '#391C2D',
    scrim: 'rgba(17, 15, 18, 0.56)',
    pastelPinkSoft: '#ED679F',
    pastelPinkText: '#110F12',
    pastelVioletSoft: '#A855F7',
    pastelVioletText: '#110F12',
  },
  fence: {
    background: '#FAF6EC',
    surface: '#FAF6EC',
    white: '#FAF6EC',
    surfaceSubtle: '#FAF6EC',
    surfaceSecondary: '#88B7B5',
    surfaceVioletSoft: '#F1E48B',
    inkPrimary: '#110F12',
    textSecondary: '#472836',
    textMuted: '#472836',
    primary: '#472836',
    primaryHover: '#472836',
    navbarDock: '#110F12',
    accent: '#F1E48B',
    accentInk: '#110F12',
    secondaryAccent: '#88B7B5',
    secondaryAccentInk: '#110F12',
    accentAlt: '#DB474D',
    accentAltInk: '#110F12',
    accentAltSoft: '#F1E48B',
    border: 'rgba(17, 15, 18, 0.22)',
    divider: 'rgba(17, 15, 18, 0.12)',
    softBlue: '#F1E48B',
    lightBlue: '#472836',
    scrim: 'rgba(17, 15, 18, 0.56)',
    pastelPinkSoft: '#DB474D',
    pastelPinkText: '#110F12',
    pastelVioletSoft: '#88B7B5',
    pastelVioletText: '#110F12',
  },
  celtic: {
    background: '#FEF8F0',
    surface: '#FAF6EC',
    white: '#FAF6EC',
    surfaceSubtle: '#FEF8F0',
    surfaceSecondary: '#E2F3A9',
    surfaceVioletSoft: '#E2F3A9',
    inkPrimary: '#092122',
    textSecondary: '#235354',
    textMuted: '#235354',
    primary: '#235354',
    primaryHover: '#235354',
    navbarDock: '#092122',
    accent: '#E2F3A9',
    accentInk: '#092122',
    secondaryAccent: '#E2F3A9',
    secondaryAccentInk: '#092122',
    accentAlt: '#235354',
    accentAltInk: '#FAF6EC',
    accentAltSoft: '#FEF8F0',
    border: 'rgba(9, 33, 34, 0.22)',
    divider: 'rgba(9, 33, 34, 0.12)',
    softBlue: '#E2F3A9',
    lightBlue: '#235354',
    scrim: 'rgba(9, 33, 34, 0.56)',
    pastelPinkSoft: '#E2F3A9',
    pastelPinkText: '#092122',
    pastelVioletSoft: '#FEF8F0',
    pastelVioletText: '#235354',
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
  secondaryAccentInk: string;
  accentAlt: string;
  accentAltInk: string;
  accentAltSoft: string;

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
    lightViolet: seed.surfaceVioletSoft,

    heroBg: seed.primary,
    accentInk: seed.accentInk,
    secondaryAccent: seed.secondaryAccent,
    secondaryAccentInk: seed.secondaryAccentInk,
    accentAlt: seed.accentAlt,
    accentAltInk: seed.accentAltInk,
    accentAltSoft: seed.accentAltSoft,

    navbarDock: seed.navbarDock,
    navbarActive: seed.accent,
    navbarTosca: seed.secondaryAccent,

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
    white: seed.white,
    surfaceSubtle: seed.surfaceSubtle,
    surfaceSecondary: seed.surfaceSecondary,
    surfaceAlternate: seed.surfaceVioletSoft,
    border: seed.border,
    divider: seed.divider,
    textPrimary: seed.inkPrimary,
    textSecondary: seed.textSecondary,
    textMuted: seed.textMuted,
  };
}

const THEME_CACHE: Record<AppThemeId, ThemeColors> = {
  default: buildThemePalette('default'),
  vivid: buildThemePalette('vivid'),
  fence: buildThemePalette('fence'),
  celtic: buildThemePalette('celtic'),
};

export function getThemeColors(themeId: AppThemeId): ThemeColors {
  return THEME_CACHE[themeId] ?? THEME_CACHE.default;
}
