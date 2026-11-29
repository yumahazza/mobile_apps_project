import React from 'react';
import Svg, { Line, Rect } from 'react-native-svg';
import { APP_COLORS } from '@/constants/theme';

interface CalendarOutlineIconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const CalendarOutlineIcon: React.FC<CalendarOutlineIconProps> = ({
  size = 19,
  color = APP_COLORS.primary,
  strokeWidth = 2.4,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect
      x={3}
      y={4.5}
      width={18}
      height={16.5}
      rx={3}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    />
    <Line
      x1={3}
      y1={9.5}
      x2={21}
      y2={9.5}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
    <Line
      x1={8}
      y1={2.5}
      x2={8}
      y2={6.5}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
    <Line
      x1={16}
      y1={2.5}
      x2={16}
      y2={6.5}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
  </Svg>
);

export default CalendarOutlineIcon;
