import React from 'react';
import Svg, { Line, Rect } from 'react-native-svg';
import { useAppTheme } from '@/context/ThemeContext';

interface CalendarOutlineIconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const CalendarOutlineIcon: React.FC<CalendarOutlineIconProps> = ({
  size = 19,
  color,
  strokeWidth = 2.4,
}) => {
  const { colors } = useAppTheme();
  const resolvedColor = color ?? colors.primary;

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={3}
        y={4.5}
        width={18}
        height={16.5}
        rx={3}
        stroke={resolvedColor}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <Line
        x1={3}
        y1={9.5}
        x2={21}
        y2={9.5}
        stroke={resolvedColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <Line
        x1={8}
        y1={2.5}
        x2={8}
        y2={6.5}
        stroke={resolvedColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <Line
        x1={16}
        y1={2.5}
        x2={16}
        y2={6.5}
        stroke={resolvedColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
};

export default CalendarOutlineIcon;
