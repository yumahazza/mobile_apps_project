import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useAppTheme } from '@/context/ThemeContext';
import { APP_FONTS, APP_SPACING, type ThemeColors } from '@/constants/theme';

export interface DonutChartProps {
  percentage: number;
  hadir: number;
  izin: number;
  alfa: number;
  size?: number;
  /** Jika diisi (> 0), menampilkan persentase masing-masing kategori (Hadir, Izin, Alfa) terhadap total ini. */
  totalDenominator?: number;
  /** Teks utama opsional di tengah lingkaran (mis. rasio "2/7"). Default menampilkan persentase. */
  centerValue?: string;
  /** Label kecil di bawah teks tengah lingkaran. Default "Hadir". */
  centerSubLabel?: string;
}

export const DonutChart: React.FC<DonutChartProps> = ({
  percentage,
  hadir,
  izin,
  alfa,
  size = 112,
  totalDenominator,
  centerValue,
  centerSubLabel = 'Hadir',
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  const safePercentage = Number.isFinite(percentage)
    ? Math.max(0, Math.min(100, percentage))
    : 0;

  const strokeDashoffset =
    circumference * (1 - safePercentage / 100);

  const ringColor =
    safePercentage >= 75
      ? colors.opened
      : safePercentage >= 50
      ? colors.warningIndicator
      : colors.danger;

  const formatLegendValue = (count: number) => {
    if (totalDenominator && totalDenominator > 0) {
      const pct = Math.round((count / totalDenominator) * 100);
      return `${count} (${pct}%)`;
    }
    return String(count);
  };

  const displayCenterText = centerValue ?? `${Math.round(safePercentage)}%`;

  return (
    <View style={styles.container}>
      <View
        style={{
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}>
        <Svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={colors.chartTrack}
            strokeWidth={strokeWidth}
            fill="none"
          />

          {safePercentage > 0 && (
            <Circle
              cx={center}
              cy={center}
              r={radius}
              stroke={ringColor}
              strokeWidth={strokeWidth}
              fill="none"
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              transform={`rotate(-90 ${center} ${center})`}
            />
          )}
        </Svg>

        <View pointerEvents="none" style={styles.percentOverlay}>
          <Text
            style={styles.percentText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}>
            {displayCenterText}
          </Text>
          <Text style={styles.percentSubLabel} numberOfLines={1}>
            {centerSubLabel}
          </Text>
        </View>
      </View>

      <View style={styles.legendContainer}>
        <View style={styles.legendItem}>
          <View style={styles.legendLabelGroup}>
            <View style={[styles.dot, { backgroundColor: colors.opened }]} />
            <Text style={styles.legendLabel} numberOfLines={1}>
              Hadir
            </Text>
          </View>
          <Text
            style={styles.legendValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}>
            {formatLegendValue(hadir)}
          </Text>
        </View>

        <View style={styles.legendItem}>
          <View style={styles.legendLabelGroup}>
            <View
              style={[styles.dot, { backgroundColor: colors.warningIndicator }]}
            />
            <Text style={styles.legendLabel} numberOfLines={1}>
              Izin
            </Text>
          </View>
          <Text
            style={styles.legendValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}>
            {formatLegendValue(izin)}
          </Text>
        </View>

        <View style={styles.legendItem}>
          <View style={styles.legendLabelGroup}>
            <View style={[styles.dot, { backgroundColor: colors.danger }]} />
            <Text style={styles.legendLabel} numberOfLines={1}>
              Alfa
            </Text>
          </View>
          <Text
            style={styles.legendValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}>
            {formatLegendValue(alfa)}
          </Text>
        </View>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.md,
      paddingVertical: APP_SPACING.md,
      paddingHorizontal: APP_SPACING.md,
      backgroundColor: colors.white,
      borderRadius: 12,
    },
    percentOverlay: {
      position: 'absolute',
      top: 0,
      left: 12,
      right: 12,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    percentText: {
      fontFamily: APP_FONTS.extraBold,
      fontSize: 20,
      lineHeight: 24,
      color: colors.inkPrimary,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    percentSubLabel: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 10,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      color: colors.textSecondary,
      marginTop: 2,
      textAlign: 'center',
    },
    legendContainer: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
      gap: 10,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 10,
    },
    legendLabelGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
      flexShrink: 0,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      flexShrink: 0,
    },
    legendLabel: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'right',
      minWidth: 38,
    },
    legendValue: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 12,
      color: colors.inkPrimary,
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
      flexShrink: 0,
      minWidth: 60,
    },
  });

export default DonutChart;
