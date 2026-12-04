import React, { useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  Platform,
  ActivityIndicator,
  Text,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import { AssistantStack } from '@/navigation/AssistantStack';
import { StudentStack } from '@/navigation/StudentStack';
import { AslabStack } from '@/navigation/AslabStack';
import { AuthScreen } from '@/screens/shared/AuthScreen';
import { APP_FONTS, APP_RADIUS, type ThemeColors } from '@/constants/theme';

export const AppNavigator: React.FC = () => {
  const {
    authLoading,
    isAuthenticated,
    activeRole,
    activeUser,
    authError,
    firebaseUnavailable,
    logout,
    latestForegroundNotification,
    dismissForegroundNotification,
    openForegroundNotification,
  } = useApp();

  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);
    setLogoutError('');

    try {
      await logout();
    } catch (error) {
      setLogoutError(
        error instanceof Error
          ? error.message
          : 'Gagal logout. Silakan coba lagi.',
      );
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <View style={styles.container}>
        <View style={styles.content}>
          {authLoading ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>Memeriksa akun...</Text>
            </View>
          ) : authError && !isAuthenticated ? (
            <View style={styles.center}>
              <Text style={styles.errorTitle}>
                {firebaseUnavailable
                  ? 'Development Build Diperlukan'
                  : 'Profil Gagal Dimuat'}
              </Text>

              <Text style={styles.errorMessage}>
                {authError}
              </Text>

              <Text style={styles.errorHint}>
                {firebaseUnavailable
                  ? 'Jalankan aplikasi dengan Development Build Android/iOS lalu npx expo start --dev-client.'
                  : 'Periksa koneksi internet dan akses database.'}
              </Text>

              {!firebaseUnavailable && logoutError ? (
                <Text style={styles.errorMessage}>
                  {logoutError}
                </Text>
              ) : null}

              {!firebaseUnavailable ? (
                <Pressable
                  onPress={handleLogout}
                  disabled={loggingOut}
                  style={({ pressed }) => [
                    styles.errorButton,
                    pressed && styles.pressed,
                    loggingOut && styles.disabledButton,
                  ]}
                >
                  {loggingOut ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text style={styles.errorButtonText}>
                      Kembali ke Login
                    </Text>
                  )}
                </Pressable>
              ) : null}
            </View>
          ) : !isAuthenticated ? (
            <AuthScreen />
          ) : activeRole === 'aslab' ? (
            <AslabStack
              courseIds={activeUser.courseIds ?? []}
            />
          ) : activeRole === 'assistant' ? (
            <AssistantStack />
          ) : (
            <StudentStack />
          )}

          {isAuthenticated && latestForegroundNotification ? (
            <View
              style={styles.pushBannerWrapper}
              pointerEvents="box-none"
            >
              <View style={styles.pushBanner}>
                <Pressable
                  onPress={openForegroundNotification}
                  style={({ pressed }) => [
                    styles.pushBannerTextBox,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={styles.pushBannerTitle}
                    numberOfLines={1}
                  >
                    {latestForegroundNotification.title}
                  </Text>

                  <Text
                    style={styles.pushBannerBody}
                    numberOfLines={2}
                  >
                    {latestForegroundNotification.body}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={dismissForegroundNotification}
                  style={({ pressed }) => [
                    styles.pushBannerClose,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.pushBannerCloseText}>
                    Tutup
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: 'center',
    },
    container: {
      flex: 1,
      width: '100%',
      maxWidth: Platform.OS === 'web' ? 480 : '100%',
      backgroundColor: colors.background,
    },
    content: {
      flex: 1,
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    loadingText: {
      fontFamily: APP_FONTS.medium,
      marginTop: 12,
      fontSize: 14,
      color: colors.textSecondary,
    },
    errorTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 18,
      color: colors.dangerText,
      textAlign: 'center',
    },
    errorMessage: {
      fontFamily: APP_FONTS.regular,
      marginTop: 8,
      fontSize: 14,
      color: colors.inkPrimary,
      textAlign: 'center',
      lineHeight: 20,
    },
    errorHint: {
      fontFamily: APP_FONTS.regular,
      marginTop: 8,
      fontSize: 12,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 18,
    },
    errorButton: {
      marginTop: 20,
      minHeight: 46,
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.primary,
      justifyContent: 'center',
    },
    errorButtonText: {
      fontFamily: APP_FONTS.bold,
      color: colors.white,
      fontSize: 14,
      textAlign: 'center',
    },
    disabledButton: {
      opacity: 0.65,
    },
    pressed: {
      opacity: 0.78,
    },
    pushBannerWrapper: {
      position: 'absolute',
      top: 12,
      left: 16,
      right: 16,
      zIndex: 50,
    },
    pushBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.inkPrimary,
      borderRadius: APP_RADIUS.md,
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 10,
    },
    pushBannerTextBox: {
      flex: 1,
    },
    pushBannerTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.white,
    },
    pushBannerBody: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      color: colors.white,
      opacity: 0.9,
      marginTop: 2,
      lineHeight: 16,
    },
    pushBannerClose: {
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    pushBannerCloseText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.softBlue,
    },
  });

export default AppNavigator;
