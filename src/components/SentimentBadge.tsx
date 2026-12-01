/**
 * SentimentBadge Component
 * Menampilkan label sentimen AI (Positif, Negatif, Netral, Tidak Terklasifikasi)
 */
import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { SentimentLabel } from '@/types/attendance';
import { useAppTheme } from '@/context/ThemeContext';
import { APP_FONTS, APP_RADIUS } from '@/constants/theme';

interface SentimentBadgeProps {
  sentiment: SentimentLabel;
  size?: 'sm' | 'md';
  style?: ViewStyle;
}

export const SentimentBadge: React.FC<SentimentBadgeProps> = ({
  sentiment,
  size = 'md',
  style,
}) => {
  const { colors } = useAppTheme();
  let backgroundColor: string = colors.neutral100;
  let textColor: string = colors.textSecondary;
  let iconName: React.ComponentProps<typeof Ionicons>['name'] = 'chatbubble-ellipses-outline';

  switch (sentiment) {
    case 'Positif':
      backgroundColor = colors.openedSoft;
      textColor = colors.opened;
      iconName = 'happy-outline';
      break;
    case 'Negatif':
      backgroundColor = colors.dangerSoft;
      textColor = colors.dangerText;
      iconName = 'sad-outline';
      break;
    case 'Netral':
      backgroundColor = colors.softBlue;
      textColor = colors.primary;
      iconName = 'remove-circle-outline';
      break;
    case 'Tidak Terklasifikasi':
    default:
      backgroundColor = colors.notOpenedSoft;
      textColor = colors.notOpened;
      iconName = 'help-circle-outline';
      break;
  }

  const isSmall = size === 'sm';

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
        {sentiment}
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
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
});

export default SentimentBadge;
