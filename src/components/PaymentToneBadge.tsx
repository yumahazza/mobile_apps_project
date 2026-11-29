import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APP_COLORS, APP_FONTS, APP_RADIUS } from '@/constants/theme';
import type { SemanticTone } from '@/services/paymentUiCore';

interface PaymentToneBadgeProps {
  label: string;
  tone: SemanticTone;
}

const TONE_STYLE_MAP: Record<
  SemanticTone,
  { bg: string; border: string; text: string }
> = {
  warning: {
    bg: APP_COLORS.notOpenedSoft,
    border: APP_COLORS.warningBorder,
    text: APP_COLORS.notOpened,
  },
  success: {
    bg: APP_COLORS.openedSoft,
    border: APP_COLORS.openedBorder,
    text: APP_COLORS.opened,
  },
  danger: {
    bg: APP_COLORS.dangerSoft,
    border: APP_COLORS.dangerBorder,
    text: APP_COLORS.dangerText,
  },
  neutral: {
    bg: APP_COLORS.finishedSoft,
    border: APP_COLORS.border,
    text: APP_COLORS.finished,
  },
};

export const PaymentToneBadge: React.FC<PaymentToneBadgeProps> = ({
  label,
  tone,
}) => {
  const palette = TONE_STYLE_MAP[tone];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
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
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 11,
    lineHeight: 15,
  },
});
