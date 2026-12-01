import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APP_FONTS, APP_RADIUS, type ThemeColors } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import type { SemanticTone } from '@/services/paymentUiCore';

interface PaymentToneBadgeProps {
  label: string;
  tone: SemanticTone;
}

function resolveTonePalette(
  colors: ThemeColors,
  tone: SemanticTone,
): { bg: string; border: string; text: string } {
  switch (tone) {
    case 'warning':
      return {
        bg: colors.notOpenedSoft,
        border: colors.warningBorder,
        text: colors.notOpened,
      };
    case 'success':
      return {
        bg: colors.openedSoft,
        border: colors.openedBorder,
        text: colors.opened,
      };
    case 'danger':
      return {
        bg: colors.dangerSoft,
        border: colors.dangerBorder,
        text: colors.dangerText,
      };
    case 'neutral':
    default:
      return {
        bg: colors.finishedSoft,
        border: colors.border,
        text: colors.finished,
      };
  }
}

export const PaymentToneBadge: React.FC<PaymentToneBadgeProps> = ({
  label,
  tone,
}) => {
  const { colors } = useAppTheme();
  const palette = resolveTonePalette(colors, tone);

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: colors.inkPrimary,
        },
      ]}
    >
      <Text style={[styles.badgeText, { color: palette.text }]}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: APP_RADIUS.pill,
    borderWidth: 1.5,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontFamily: APP_FONTS.monoBold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
});
