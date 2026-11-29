import React, { ReactNode, useMemo } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '@/context/ThemeContext';
import { MaxContentWidth, type ThemeColors } from '@/constants/theme';

interface ResponsiveContainerProps {
  children: ReactNode;
  style?: any;
}

export const ResponsiveContainer: React.FC<ResponsiveContainerProps> = ({
  children,
  style,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.outerContainer}>
        <View style={[styles.innerContainer, style]}>{children}</View>
      </View>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    outerContainer: {
      flex: 1,
      width: '100%',
      alignItems: 'center',
      backgroundColor: colors.background,
    },
    innerContainer: {
      flex: 1,
      width: '100%',
      minWidth: 0,
      maxWidth: Platform.OS === 'web' ? MaxContentWidth : '100%',
      backgroundColor: colors.background,
    },
  });
