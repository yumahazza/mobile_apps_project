/**
 * Card Component
 * Clean white or tinted container aligned with DESIGN_ANTI_AI_SLOP_GUIDELINES.md
 */

import React, { useMemo } from 'react';
import {
  View,
  Pressable,
  StyleSheet,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useAppTheme } from '@/context/ThemeContext';
import {
  APP_RADIUS,
  APP_SPACING,
  getRetroShadow,
  type ThemeColors,
} from '@/constants/theme';

export interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  padding?: number;
  highlighted?: boolean;
  accessibilityLabel?: string;
}

export const Card: React.FC<CardProps> = ({
  children,
  style,
  onPress,
  header,
  footer,
  padding = APP_SPACING.lg,
  highlighted = false,
  accessibilityLabel,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const cardStyle: ViewStyle = {
    padding,
    borderWidth: 2,
    borderColor: colors.inkPrimary,
    backgroundColor: colors.white,
    ...getRetroShadow(colors.inkPrimary, highlighted ? 4 : 3),
  };

  const content = (
    <>
      {header && <View style={styles.header}>{header}</View>}
      <View style={styles.body}>{children}</View>
      {footer && <View style={styles.footer}>{footer}</View>}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [
          styles.container,
          cardStyle,
          pressed && styles.pressed,
          style,
        ]}>
        {content}
      </Pressable>
    );
  }

  return (
    <View style={[styles.container, cardStyle, style]}>
      {content}
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      borderRadius: APP_RADIUS.card,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      overflow: 'hidden',
    },
    pressed: {
      opacity: 0.9,
      transform: [{ translateX: 1.5 }, { translateY: 1.5 }],
    },
    header: {
      marginBottom: APP_SPACING.md,
    },
    body: {
      width: '100%',
    },
    footer: {
      marginTop: APP_SPACING.md,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      paddingTop: APP_SPACING.md,
    },
  });

export default Card;
