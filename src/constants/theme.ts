/**
 * Design tokens and theme definitions aligned with DSG.md (Default, Rose, Fence, Celtic).
 * Typography: Bricolage Grotesque (display/CTA/angka) + Plus Jakarta Sans (body/UI).
 * Visual style: Tactile Neo-Editorial (Retro-Modern Halus).
 */

import '@/global.css';

import { Platform, type ViewStyle } from 'react-native';
import {
  APP_THEME_IDS,
  APP_THEME_OPTIONS,
  DEFAULT_APP_THEME_ID,
  getThemeColors,
  isValidAppThemeId,
  type AppThemeId,
  type AppThemeOption,
  type ThemeColors,
} from '@/constants/themePalettes';

export {
  APP_THEME_IDS,
  APP_THEME_OPTIONS,
  DEFAULT_APP_THEME_ID,
  getThemeColors,
  isValidAppThemeId,
  type AppThemeId,
  type AppThemeOption,
  type ThemeColors,
};

export const APP_FONTS = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'BricolageGrotesque_700Bold',
  extraBold: 'BricolageGrotesque_800ExtraBold',
  monoRegular: 'SpaceMono_400Regular',
  monoBold: 'SpaceMono_700Bold',
} as const;

export const Colors = {
  light: {
    text: '#110F12',
    background: '#FAF6EC',
    backgroundElement: '#FAF6EC',
    backgroundSelected: '#FFC61E',
    textSecondary: '#242359',
  },
  dark: {
    text: '#FAF6EC',
    background: '#110F12',
    backgroundElement: '#242359',
    backgroundSelected: '#FFC61E',
    textSecondary: '#FAF6EC',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: APP_FONTS.regular,
    serif: 'ui-serif',
    rounded: APP_FONTS.medium,
    mono: 'ui-monospace',
  },
  default: {
    sans: APP_FONTS.regular,
    serif: 'serif',
    rounded: APP_FONTS.medium,
    mono: 'monospace',
  },
  web: {
    sans: 'PlusJakartaSans_400Regular, "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    serif: 'var(--font-serif)',
    rounded: 'BricolageGrotesque_700Bold, "Bricolage Grotesque", sans-serif',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

export const APP_COLORS: ThemeColors = getThemeColors(DEFAULT_APP_THEME_ID);

export const APP_SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const APP_RADIUS = {
  sm: 6,
  md: 8,
  card: 8,
  lg: 8,
  hero: 10,
  xl: 10,
  modal: 10,
  dock: 14,
  pill: 6,
} as const;

export const APP_TYPOGRAPHY = {
  screenTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 22,
    color: APP_COLORS.inkPrimary,
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  heroTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 20,
    color: APP_COLORS.durantaYellow,
    lineHeight: 26,
    letterSpacing: -0.2,
  },
  pageTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 20,
    color: APP_COLORS.inkPrimary,
    lineHeight: 26,
  },
  sectionTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 16,
    color: APP_COLORS.inkPrimary,
    lineHeight: 22,
  },
  cardTitle: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 15,
    color: APP_COLORS.inkPrimary,
    lineHeight: 21,
  },
  body: {
    fontFamily: APP_FONTS.regular,
    fontSize: 14,
    color: APP_COLORS.textPrimary,
    lineHeight: 20,
  },
  bodyMedium: {
    fontFamily: APP_FONTS.medium,
    fontSize: 14,
    color: APP_COLORS.textPrimary,
    lineHeight: 20,
  },
  bodySecondary: {
    fontFamily: APP_FONTS.regular,
    fontSize: 13,
    color: APP_COLORS.textSecondary,
    lineHeight: 19,
  },
  meta: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
    lineHeight: 17,
  },
  caption: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 11,
    color: APP_COLORS.textMuted,
    lineHeight: 15,
  },
  buttonLabel: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
    lineHeight: 18,
  },
} as const;

export function getRetroShadow(
  shadowColor: string,
  offset: 2 | 3 | 4 = 3,
): ViewStyle {
  const androidEdge = offset === 4 ? 4.5 : offset === 3 ? 3.5 : 2.5;
  return (
    Platform.select<ViewStyle>({
      ios: {
        shadowColor,
        shadowOffset: { width: offset, height: offset },
        shadowOpacity: 1,
        shadowRadius: 0,
      },
      android: {
        borderBottomWidth: androidEdge,
        borderRightWidth: androidEdge,
        elevation: offset === 4 ? 4 : offset === 3 ? 3 : 2,
      },
      web: {
        boxShadow: `${offset}px ${offset}px 0px ${shadowColor}`,
      } as ViewStyle,
      default: {},
    }) ?? {}
  );
}

export const APP_SHADOWS = {
  card: Platform.select({
    ios: {
      shadowColor: '#110F12',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
    },
    android: {
      elevation: 1,
    },
    web: {
      boxShadow: '0 1px 3px rgba(17, 15, 18, 0.06)',
    },
    default: {},
  }),
  modal: Platform.select({
    ios: {
      shadowColor: '#110F12',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.14,
      shadowRadius: 18,
    },
    android: {
      elevation: 6,
    },
    web: {
      boxShadow: '0 8px 24px rgba(17, 15, 18, 0.14)',
    },
    default: {},
  }),
} as const;
