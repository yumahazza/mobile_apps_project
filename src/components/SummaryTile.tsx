import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useAppTheme } from '@/context/ThemeContext';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

export interface SummaryMetricsProps {
  hadir: number;
  izin?: number;
  alfa?: number;
  total: number;
}

export const SummaryTile: React.FC<SummaryMetricsProps> = ({
  hadir,
  izin = 0,
  alfa = 0,
  total,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.grid}>
      <View style={[styles.tile, styles.tileHadir]}>
        <Text style={[styles.label, { color: colors.opened }]}>Hadir</Text>
        <Text style={[styles.value, { color: colors.opened }]}>{hadir}</Text>
      </View>

      <View style={[styles.tile, styles.tileIzin]}>
        <Text style={[styles.label, { color: colors.warning }]}>Izin</Text>
        <Text style={[styles.value, { color: colors.warning }]}>{izin}</Text>
      </View>

      <View style={[styles.tile, styles.tileAlfa]}>
        <Text style={[styles.label, { color: colors.dangerText }]}>Alfa</Text>
        <Text style={[styles.value, { color: colors.dangerText }]}>{alfa}</Text>
      </View>

      <View style={[styles.tile, styles.tileTotal]}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Total</Text>
        <Text style={[styles.value, { color: colors.inkPrimary }]}>{total}</Text>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      gap: APP_SPACING.sm,
      width: '100%',
      marginVertical: APP_SPACING.sm,
    },
    tile: {
      flex: 1,
      paddingVertical: APP_SPACING.md,
      paddingHorizontal: APP_SPACING.xs,
      borderRadius: APP_RADIUS.card,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileHadir: {
      backgroundColor: colors.openedSoft,
      borderColor: colors.openedBorder,
    },
    tileIzin: {
      backgroundColor: colors.notOpenedSoft,
      borderColor: colors.warningBorder,
    },
    tileAlfa: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.dangerBorder,
    },
    tileTotal: {
      backgroundColor: colors.white,
      borderColor: colors.border,
    },
    label: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      marginBottom: 4,
    },
    value: {
      fontFamily: APP_FONTS.bold,
      fontSize: 18,
    },
  });

export default SummaryTile;
