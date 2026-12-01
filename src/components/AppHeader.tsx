import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import { useHasUnreadNotifications } from '@/hooks/useNotificationsFeed';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  getRetroShadow,
  type ThemeColors,
} from '@/constants/theme';

export interface AppHeaderProps {
  title?: string;
  onBack?: () => void;
  onNotificationPress?: () => void;
  hasUnreadNotifications?: boolean;
  rightAction?: React.ReactNode;
  subtitle?: string;
}

const NotificationBellButton: React.FC<{
  onPress: () => void;
  hasUnread: boolean;
}> = ({ onPress, hasUnread }) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Notifikasi"
      style={({ pressed }) => [
        styles.circleButton,
        pressed && styles.pressed,
      ]}>
      <Ionicons
        name="notifications-outline"
        size={20}
        color={colors.inkPrimary}
      />
      {hasUnread ? <View style={styles.notificationDot} /> : null}
    </Pressable>
  );
};

const LiveNotificationBellButton: React.FC<{ onPress: () => void }> = ({
  onPress,
}) => {
  const hasUnread = useHasUnreadNotifications();
  return <NotificationBellButton onPress={onPress} hasUnread={hasUnread} />;
};

export const AppHeader: React.FC<AppHeaderProps> = ({
  title = '',
  onBack,
  onNotificationPress,
  hasUnreadNotifications,
  rightAction,
  subtitle,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.headerWrapper}>
      <StatusBar style="dark" />
      <View style={styles.headerContent}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
            style={({ pressed }) => [
              styles.circleButton,
              pressed && styles.pressed,
            ]}>
            <Ionicons name="chevron-back" size={20} color={colors.inkPrimary} />
          </Pressable>
        ) : null}

        <View
          style={[
            styles.titleContainer,
            !onBack && styles.titleContainerFlush,
          ]}>
          {title ? (
            <Text style={styles.titleText} numberOfLines={1}>
              {title}
            </Text>
          ) : null}
          {subtitle ? (
            <Text style={styles.subtitleText} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.rightContainer}>
          {rightAction ? (
            rightAction
          ) : onNotificationPress ? (
            typeof hasUnreadNotifications === 'boolean' ? (
              <NotificationBellButton
                onPress={onNotificationPress}
                hasUnread={hasUnreadNotifications}
              />
            ) : (
              <LiveNotificationBellButton onPress={onNotificationPress} />
            )
          ) : (
            <View style={styles.placeholder} />
          )}
        </View>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    headerWrapper: {
      backgroundColor: 'transparent',
      width: '100%',
      paddingTop: Platform.OS === 'ios' ? 6 : 10,
      paddingBottom: 10,
      paddingHorizontal: APP_SPACING.lg,
    },
    headerContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 46,
      gap: APP_SPACING.md,
    },
    titleContainer: {
      flex: 1,
      justifyContent: 'center',
    },
    titleContainerFlush: {
      paddingLeft: 2,
    },
    titleText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 20,
      lineHeight: 26,
      color: colors.inkPrimary,
      letterSpacing: -0.2,
    },
    subtitleText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      lineHeight: 16,
      color: colors.textSecondary,
      marginTop: 1,
    },
    rightContainer: {
      minWidth: 44,
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    circleButton: {
      width: 44,
      height: 44,
      borderRadius: APP_RADIUS.hero,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    pressed: {
      opacity: 0.78,
      transform: [{ translateX: 1 }, { translateY: 1 }],
    },
    notificationDot: {
      position: 'absolute',
      top: 11,
      right: 11,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.danger,
      borderWidth: 1.5,
      borderColor: colors.white,
    },
    placeholder: {
      width: 44,
      height: 44,
    },
  });

export default AppHeader;
