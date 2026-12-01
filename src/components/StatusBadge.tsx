/**
 * StatusBadge Component
 * Reusable badge for session, attendance, and leave request statuses.
 */

import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { SessionStatus } from '@/data/schedules';
import { useAppTheme } from '@/context/ThemeContext';
import { APP_FONTS, APP_RADIUS } from '@/constants/theme';

export type BadgeStatus = SessionStatus | 'HADIR' | 'TIDAK_HADIR' | 'INFO';

interface StatusBadgeProps {
  status: BadgeStatus | string;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  style?: ViewStyle;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  size = 'md',
  style,
}) => {
  const { colors } = useAppTheme();
  const normalized = (status || '').toUpperCase();

  let backgroundColor: string = colors.neutral100;
  let textColor: string = colors.neutral700;
  let iconName: React.ComponentProps<typeof Ionicons>['name'] = 'information-circle-outline';
  let displayLabel = label;

  switch (normalized) {
    case 'DIBUKA':
      backgroundColor = colors.openedSoft;
      textColor = colors.opened;
      iconName = 'radio-button-on';
      displayLabel = displayLabel || 'DIBUKA';
      break;
    case 'BELUM_DIBUKA':
    case 'BELUM DIBUKA':
      backgroundColor = colors.notOpenedSoft;
      textColor = colors.notOpened;
      iconName = 'time-outline';
      displayLabel = displayLabel || 'BELUM DIBUKA';
      break;
    case 'SELESAI':
      backgroundColor = colors.finishedSoft;
      textColor = colors.finished;
      iconName = 'checkmark-circle-outline';
      displayLabel = displayLabel || 'SELESAI';
      break;
    case 'HADIR':
      backgroundColor = colors.openedSoft;
      textColor = colors.opened;
      iconName = 'checkmark-circle';
      displayLabel = displayLabel || 'Hadir';
      break;
    case 'IZIN':
      backgroundColor = colors.warningBg;
      textColor = colors.warning;
      iconName = 'time-outline';
      displayLabel = displayLabel || 'Izin';
      break;
    case 'ALFA':
    case 'TIDAK_HADIR':
    case 'TIDAK HADIR':
      backgroundColor = colors.errorSoft;
      textColor = colors.dangerText;
      iconName = 'close-circle-outline';
      displayLabel = displayLabel || 'Alfa';
      break;
    case 'INFO':
      backgroundColor = colors.primary50;
      textColor = colors.primary;
      iconName = 'information-circle-outline';
      displayLabel = displayLabel || 'INFO';
      break;
    case 'ERROR':
      backgroundColor = colors.errorSoft;
      textColor = colors.dangerText;
      iconName = 'alert-circle-outline';
      displayLabel = displayLabel || 'ERROR';
      break;
    case 'MENUNGGU':
      backgroundColor = colors.notOpenedSoft;
      textColor = colors.notOpened;
      iconName = 'time-outline';
      displayLabel = displayLabel || 'MENUNGGU';
      break;
    case 'DITERIMA':
      backgroundColor = colors.openedSoft;
      textColor = colors.opened;
      iconName = 'checkmark-circle-outline';
      displayLabel = displayLabel || 'DITERIMA';
      break;
    case 'DITOLAK':
      backgroundColor = colors.errorSoft;
      textColor = colors.dangerText;
      iconName = 'close-circle-outline';
      displayLabel = displayLabel || 'DITOLAK';
      break;
    default:
      displayLabel = displayLabel || normalized;
      break;
  }

  const sizeStyles = {
    sm: {
      paddingVertical: 4,
      paddingHorizontal: 9,
      iconSize: 12,
      fontSize: 11,
    },
    md: {
      paddingVertical: 5,
      paddingHorizontal: 11,
      iconSize: 14,
      fontSize: 12,
    },
    lg: {
      paddingVertical: 6,
      paddingHorizontal: 13,
      iconSize: 15,
      fontSize: 13,
    },
  }[size];

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor,
          borderColor: colors.inkPrimary,
          paddingVertical: sizeStyles.paddingVertical,
          paddingHorizontal: sizeStyles.paddingHorizontal,
        },
        style,
      ]}
      accessibilityRole="text"
      accessibilityLabel={`Status: ${displayLabel}`}>
      <Ionicons name={iconName} size={sizeStyles.iconSize} color={textColor} />
      <Text
        style={[
          styles.label,
          {
            color: textColor,
            fontSize: sizeStyles.fontSize,
          },
        ]}>
        {displayLabel}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: APP_RADIUS.pill,
    borderWidth: 1.5,
    gap: 5,
  },
  label: {
    fontFamily: APP_FONTS.monoBold,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
});

export default StatusBadge;
