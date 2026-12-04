import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import {
  APP_FONTS,
  APP_SHADOWS,
  type ThemeColors,
} from '@/constants/theme';
import { UserRole } from '@/data/users';

export interface TabItem {
  key: string;
  label: string;
  iconName: keyof typeof Ionicons.glyphMap;
  activeIconName: keyof typeof Ionicons.glyphMap;
}

interface BottomNavigationProps {
  role: UserRole;
  activeTab: string;
  onTabChange: (tabKey: string) => void;
}

export const BottomNavigation: React.FC<BottomNavigationProps> = ({
  role,
  activeTab,
  onTabChange,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();

  const bottomClearance = Math.max(
    insets.bottom,
    Platform.OS === 'android' ? 24 : 12,
  );

  // NAVIGASI ASPRAK
  const assistantTabs: TabItem[] = [
    {
      key: 'AssistantHome',
      label: 'Beranda',
      iconName: 'home-outline',
      activeIconName: 'home',
    },
    {
      key: 'SessionRecap',
      label: 'Rekap',
      iconName: 'bar-chart-outline',
      activeIconName: 'bar-chart',
    },
    {
      key: 'ScheduleList',
      label: 'Jadwal',
      iconName: 'calendar-outline',
      activeIconName: 'calendar',
    },
    {
      key: 'LaboratoryMap',
      label: 'Maps',
      iconName: 'map-outline',
      activeIconName: 'map',
    },
    {
      key: 'Profile',
      label: 'Profil',
      iconName: 'person-outline',
      activeIconName: 'person',
    },
  ];

  // NAVIGASI ASLAB
  const aslabTabs: TabItem[] = [
    {
      key: 'AslabDashboard',
      label: 'Beranda',
      iconName: 'home-outline',
      activeIconName: 'home',
    },
    {
      key: 'LaboratoryManagement',
      label: 'Laboratorium',
      iconName: 'flask-outline',
      activeIconName: 'flask',
    },
    {
      key: 'LaboratoryMembers',
      label: 'Anggota',
      iconName: 'people-outline',
      activeIconName: 'people',
    },
    {
      key: 'Profile',
      label: 'Profil',
      iconName: 'person-outline',
      activeIconName: 'person',
    },
  ];

  // NAVIGASI PRAKTIKAN
  const studentTabs: TabItem[] = [
    {
      key: 'StudentHome',
      label: 'Beranda',
      iconName: 'home-outline',
      activeIconName: 'home',
    },
    {
      key: 'ScheduleList',
      label: 'Jadwal',
      iconName: 'calendar-outline',
      activeIconName: 'calendar',
    },
    {
      key: 'StudentHistory',
      label: 'Riwayat',
      iconName: 'time-outline',
      activeIconName: 'time',
    },
    {
      key: 'LaboratoryMap',
      label: 'Maps',
      iconName: 'map-outline',
      activeIconName: 'map',
    },
    {
      key: 'Profile',
      label: 'Profil',
      iconName: 'person-outline',
      activeIconName: 'person',
    },
  ];

  // PEMISAHAN ROLE
  const tabs: TabItem[] =
    role === 'aslab'
      ? aslabTabs
      : role === 'assistant'
        ? assistantTabs
        : studentTabs;

  return (
    <View
      style={[
        styles.dockWrapper,
        { paddingBottom: bottomClearance + 4 },
      ]}
    >
      <View
        accessibilityRole="tablist"
        style={[styles.floatingDock, APP_SHADOWS.modal]}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          const icon = isActive
            ? tab.activeIconName
            : tab.iconName;

          return (
            <Pressable
              key={tab.key}
              onPress={() => onTabChange(tab.key)}
              hitSlop={6}
              android_ripple={{ color: 'transparent' }}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={tab.label}
              style={({ pressed }) => [
                styles.tabButton,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.iconCircle,
                  isActive && styles.iconCircleActive,
                ]}
              >
                <Ionicons
                  name={icon}
                  size={20}
                  color={
                    isActive
                      ? colors.accentInk
                      : colors.navbarInactive
                  }
                />
              </View>

              <Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  isActive && styles.activeTabLabel,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    dockWrapper: {
      paddingHorizontal: 16,
      paddingTop: 8,
      backgroundColor: colors.background,
    },
    floatingDock: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.navbarDock,
      borderRadius: 30,
      borderWidth: 1,
      borderColor: colors.navbarDockBorder,
      paddingVertical: 8,
      paddingHorizontal: 10,
    },
    tabButton: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 50,
      paddingVertical: 2,
      paddingHorizontal: 4,
    },
    iconCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
    },
    iconCircleActive: {
      backgroundColor: colors.navbarActive,
    },
    tabLabel: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 10,
      lineHeight: 14,
      color: colors.navbarInactive,
      marginTop: 3,
      letterSpacing: 0.2,
    },
    activeTabLabel: {
      fontFamily: APP_FONTS.monoBold,
      color: colors.navbarActive,
    },
    pressed: {
      opacity: 0.78,
    },
  });

export default BottomNavigation;
