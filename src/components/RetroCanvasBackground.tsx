import React, { useMemo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { useAppTheme } from '@/context/ThemeContext';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) {
    return `rgba(17, 15, 18, ${alpha})`;
  }
  const intVal = Number.parseInt(clean, 16);
  const r = (intVal >> 16) & 255;
  const g = (intVal >> 8) & 255;
  const b = intVal & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Pola dot-grid cetak retro halus di atas kanvas layar.
 * Memakai opasitas ~9% dari `colors.inkPrimary` sehingga tidak menambah warna baru.
 */
export const RetroCanvasBackground: React.FC = () => {
  const { colors, themeId } = useAppTheme();

  const webDotStyle = useMemo<ViewStyle>(() => {
    if (Platform.OS !== 'web') {
      return {};
    }
    const dotColor = hexToRgba(colors.inkPrimary, 0.11);
    return {
      backgroundImage: `radial-gradient(${dotColor} 1.25px, transparent 1.25px)`,
      backgroundSize: '16px 16px',
    } as ViewStyle;
  }, [colors.inkPrimary]);

  if (Platform.OS === 'web') {
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, webDotStyle]}
      />
    );
  }

  const patternId = `retro-dot-grid-${themeId}`;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern
            id={patternId}
            width={16}
            height={16}
            patternUnits="userSpaceOnUse">
            <Circle
              cx={8}
              cy={8}
              r={1.15}
              fill={colors.inkPrimary}
              fillOpacity={0.1}
            />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </Svg>
    </View>
  );
};

export default RetroCanvasBackground;
