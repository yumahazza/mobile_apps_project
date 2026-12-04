import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';

interface CalendarOutlineIconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const CalendarOutlineIcon: React.FC<CalendarOutlineIconProps> = ({
  size = 20,
  color,
}) => {
  const { colors } = useAppTheme();
  const resolvedColor = color ?? colors.primary;

  return <Ionicons name="calendar-outline" size={size} color={resolvedColor} />;
};

export default CalendarOutlineIcon;
