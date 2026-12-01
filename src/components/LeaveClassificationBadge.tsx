/**
 * LeaveClassificationBadge Component
 */
import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { LeaveAIStatus, LeaveUrgencyLevel } from '@/types/leaveRequest';
import { useAppTheme } from '@/context/ThemeContext';
import { APP_FONTS, APP_RADIUS } from '@/constants/theme';

interface LeaveClassificationBadgeProps {
  classification: string;
  aiStatus?: LeaveAIStatus;
  urgency?: LeaveUrgencyLevel;
  size?: 'sm' | 'md';
  style?: ViewStyle;
}

export const LeaveClassificationBadge: React.FC<LeaveClassificationBadgeProps> = ({
  classification,
  aiStatus = 'SUCCESS',
  urgency,
  size = 'md',
  style,
}) => {
  const { colors } = useAppTheme();
  const clean = (classification || '').toLowerCase();

  let backgroundColor: string = colors.softBlue;
  let textColor: string = colors.inkPrimary;
  let iconName: React.ComponentProps<typeof Ionicons>['name'] = 'information-circle-outline';

  if (aiStatus === 'FALLBACK' || clean.includes('tidak merespon') || clean.includes('manual')) {
    backgroundColor = colors.notOpenedSoft;
    textColor = colors.notOpened;
    iconName = 'warning-outline';
  } else if (clean.includes('sakit')) {
    backgroundColor = colors.pastelPinkSoft;
    textColor = colors.pastelPinkText;
    iconName = 'medkit-outline';
  } else if (clean.includes('keluarga')) {
    backgroundColor = colors.pastelVioletSoft;
    textColor = colors.pastelVioletText;
    iconName = 'people-outline';
  } else if (clean.includes('akademik') || clean.includes('lomba')) {
    backgroundColor = colors.nordicBreeze;
    textColor = colors.inkPrimary;
    iconName = 'school-outline';
  } else if (clean.includes('teknis')) {
    backgroundColor = colors.softBlue;
    textColor = colors.primary;
    iconName = 'construct-outline';
  } else if (clean.includes('kurang kuat')) {
    backgroundColor = colors.dangerSoft;
    textColor = colors.dangerText;
    iconName = 'alert-circle-outline';
  }

  const isSmall = size === 'sm';
  const displayLabel =
    urgency && urgency !== 'Perlu Cek Manual' && aiStatus === 'SUCCESS'
      ? `${classification} (${urgency})`
      : classification;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor,
          borderColor: colors.inkPrimary,
          paddingVertical: isSmall ? 4 : 5,
          paddingHorizontal: isSmall ? 8 : 10,
        },
        style,
      ]}>
      <Ionicons name={iconName} size={isSmall ? 12 : 14} color={textColor} />
      <Text
        style={[
          styles.text,
          {
            color: textColor,
            fontSize: isSmall ? 11 : 12,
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
    borderRadius: APP_RADIUS.pill,
    borderWidth: 1.5,
    gap: 5,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: APP_FONTS.monoBold,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
});

export default LeaveClassificationBadge;
