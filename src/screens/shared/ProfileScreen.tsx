import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useStudentFines } from '@/hooks/useStudentFines';
import { AppHeader } from '@/components/AppHeader';
import { BottomNavigation } from '@/components/BottomNavigation';
import { CustomButton } from '@/components/CustomButton';
import { NavigationProp } from '@/navigation/navigationTypes';
import { confirmAction, showMessage } from '@/services/dialogService';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SHADOWS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

interface ProfileScreenProps {
  navigation: NavigationProp;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  navigation,
}) => {
  const {
    activeUser,
    activeRole,
    logout,
  } = useApp();
  const { themeId, colors, themeOptions, setTheme } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [loggingOut, setLoggingOut] = useState(false);

  const [activeModal, setActiveModal] = useState<
    'info' | 'settings' | null
  >(null);

  const { summary: finesSummary } = useStudentFines(
    activeRole === 'student' ? activeUser.id : undefined,
  );

  const isAslab = activeRole === 'aslab';
  const isAssistant = activeRole === 'assistant';

  const roleLabel = isAslab
    ? 'Asisten Laboratorium'
    : isAssistant
      ? 'Asisten Praktikum'
      : `Praktikan · NIM ${activeUser.nim || '-'}`;

  const initials = (activeUser.name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const handleLogout = () => {
    if (loggingOut) return;

    confirmAction({
      title: 'Logout',
      message: 'Keluar dari akun ini?',
      confirmText: 'Logout',
      destructive: true,
      onConfirm: async () => {
        setLoggingOut(true);

        try {
          await logout();
        } catch (error) {
          showMessage(
            'Logout gagal',
            error instanceof Error
              ? error.message
              : 'Terjadi kesalahan. Silakan coba lagi.',
          );
        } finally {
          setLoggingOut(false);
        }
      },
    });
  };

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={['top', 'left', 'right']}
    >
      <AppHeader
        title="Profil"
        onBack={() => navigation.goBack()}
        onNotificationPress={() =>
          navigation.navigate('Notifications')
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.profileCard, APP_SHADOWS.card]}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>
              {initials}
            </Text>
          </View>

          <Text style={styles.userNameText}>
            {activeUser.name}
          </Text>

          <View style={styles.rolePill}>
            <Text style={styles.userRoleText}>
              {roleLabel}
            </Text>
          </View>

          {activeUser.department ? (
            <Text style={styles.departmentText}>
              {activeUser.department}
            </Text>
          ) : null}
        </View>

        <View style={styles.menuList}>
          <Pressable
            onPress={() => setActiveModal('info')}
            style={({ pressed }) => [
              styles.menuItem,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.menuLeft}>
              <View style={styles.menuIconBox}>
                <Ionicons
                  name="person-outline"
                  size={19}
                  color={colors.accentInk}
                />
              </View>

              <Text style={styles.menuLabel}>
                Informasi Akun
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textMuted}
            />
          </Pressable>

          {isAslab ? (
            <Pressable
              onPress={() =>
                navigation.navigate('LaboratoryManagement', {
                  fromTab: 'Profile',
                })
              }
              style={({ pressed }) => [
                styles.menuItem,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.menuLeft}>
                <View style={styles.menuIconBox}>
                  <Ionicons
                    name="flask-outline"
                    size={19}
                    color={colors.accentInk}
                  />
                </View>

                <Text style={styles.menuLabel}>
                  Kelola Laboratorium
                </Text>
              </View>

              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>
          ) : null}

          {activeRole === 'student' ? (
            <>
              <Pressable
                onPress={() => navigation.navigate('FineList')}
                style={({ pressed }) => [
                  styles.menuItem,
                  pressed && styles.pressed,
                ]}>
                <View style={styles.menuLeft}>
                  <View style={styles.menuIconBox}>
                    <Ionicons
                      name="receipt-outline"
                      size={19}
                      color={colors.accentInk}
                    />
                  </View>
                  <Text style={styles.menuLabel}>Tagihan Denda</Text>
                </View>
                <View style={styles.menuRight}>
                  {finesSummary.unpaidCount > 0 ? (
                    <View style={styles.badgePill}>
                      <Text style={styles.badgePillText}>
                        {finesSummary.unpaidCount} aktif
                      </Text>
                    </View>
                  ) : null}
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={colors.textMuted}
                  />
                </View>
              </Pressable>

              <Pressable
                onPress={() => navigation.navigate('PaymentHistory')}
                style={({ pressed }) => [
                  styles.menuItem,
                  pressed && styles.pressed,
                ]}>
                <View style={styles.menuLeft}>
                  <View style={styles.menuIconBox}>
                    <Ionicons
                      name="card-outline"
                      size={19}
                      color={colors.accentInk}
                    />
                  </View>
                  <Text style={styles.menuLabel}>Riwayat Pembayaran</Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.textMuted}
                />
              </Pressable>
            </>
          ) : null}

          <Pressable
            onPress={() => setActiveModal('settings')}
            style={({ pressed }) => [
              styles.menuItem,
              styles.lastMenuItem,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.menuLeft}>
              <View style={styles.menuIconBox}>
                <Ionicons
                  name="settings-outline"
                  size={19}
                  color={colors.accentInk}
                />
              </View>

              <Text style={styles.menuLabel}>
                Pengaturan
              </Text>
            </View>
            <View style={styles.menuRight}>
              <View style={styles.themePreviewChip}>
                <Text style={styles.themePreviewChipText}>
                  {themeOptions.find((item) => item.id === themeId)?.name ??
                    'Default'}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </View>
          </Pressable>
        </View>

        <View style={styles.logoutCard}>
          <Pressable
            onPress={handleLogout}
            disabled={loggingOut}
            style={({ pressed }) => [
              styles.menuItem,
              styles.resetItem,
              pressed && styles.pressed,
              loggingOut && styles.disabledItem,
            ]}
          >
            <View style={styles.menuLeft}>
              <View
                style={[
                  styles.menuIconBox,
                  styles.resetIconBox,
                ]}
              >
                <Ionicons
                  name="log-out-outline"
                  size={19}
                  color={colors.danger}
                />
              </View>

              <Text
                style={[
                  styles.menuLabel,
                  styles.resetLabel,
                ]}
              >
                {loggingOut ? 'Sedang logout...' : 'Logout'}
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.danger}
            />
          </Pressable>
        </View>
      </ScrollView>

      {/* INFORMASI AKUN MODAL */}
      <Modal
        visible={activeModal === 'info'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              APP_SHADOWS.modal,
            ]}
          >
            <Text style={styles.modalTitle}>
              Informasi Akun
            </Text>

            <View style={styles.infoModalList}>
              <View style={styles.infoModalRow}>
                <Text style={styles.infoModalLabel}>
                  Nama Lengkap
                </Text>

                <Text style={styles.infoModalVal}>
                  {activeUser.name}
                </Text>
              </View>

              <View style={styles.infoModalRow}>
                <Text style={styles.infoModalLabel}>
                  Peran
                </Text>

                <Text style={styles.infoModalVal}>
                  {roleLabel.split(' · ')[0]}
                </Text>
              </View>

              {activeUser.nim ? (
                <View style={styles.infoModalRow}>
                  <Text style={styles.infoModalLabel}>
                    NIM
                  </Text>

                  <Text style={styles.infoModalVal}>
                    {activeUser.nim}
                  </Text>
                </View>
              ) : null}

              <View style={styles.infoModalRow}>
                <Text style={styles.infoModalLabel}>
                  Email
                </Text>

                <Text style={styles.infoModalVal}>
                  {activeUser.email || '-'}
                </Text>
              </View>

              <View
                style={[
                  styles.infoModalRow,
                  styles.lastModalRow,
                ]}
              >
                <Text style={styles.infoModalLabel}>
                  Departemen
                </Text>

                <Text style={styles.infoModalVal}>
                  {activeUser.department || '-'}
                </Text>
              </View>
            </View>

            <CustomButton
              title="Tutup"
              variant="primary"
              size="md"
              onPress={() => setActiveModal(null)}
            />
          </View>
        </View>
      </Modal>

      {/* PENGATURAN MODAL */}
      <Modal
        visible={activeModal === 'settings'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              APP_SHADOWS.modal,
            ]}
          >
            <Text style={styles.modalTitle}>
              Pengaturan
            </Text>

            <Text style={styles.modalSub}>
              Pilih tampilan tema aplikasi dan informasi sistem.
            </Text>

            <View style={styles.themeSection}>
              <Text style={styles.themeSectionTitle}>Tema Aplikasi</Text>
              <View style={styles.themeGrid}>
                {themeOptions.map((opt) => {
                  const isSelected = themeId === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => void setTheme(opt.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`Tema ${opt.name}`}
                      style={({ pressed }) => [
                        styles.themeTile,
                        isSelected && styles.themeTileActive,
                        pressed && styles.pressed,
                      ]}>
                      <Text style={styles.themeTileName}>{opt.name}</Text>
                      {isSelected ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color={colors.primary}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.infoModalList}>
              <View style={styles.infoModalRow}>
                <Text style={styles.infoModalLabel}>
                  Versi
                </Text>

                <Text style={styles.infoModalVal}>
                  1.0.0
                </Text>
              </View>

              <View
                style={[
                  styles.infoModalRow,
                  styles.lastModalRow,
                ]}
              >
                <Text style={styles.infoModalLabel}>
                  Platform
                </Text>

                <Text style={styles.infoModalVal}>
                  Expo / React Native
                </Text>
              </View>
            </View>

            <CustomButton
              title="Selesai"
              variant="primary"
              size="md"
              onPress={() => setActiveModal(null)}
            />
          </View>
        </View>
      </Modal>

      <BottomNavigation
        role={activeRole}
        activeTab="Profile"
        onTabChange={(tabKey) =>
          navigation.navigate(tabKey)
        }
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.xs,
      paddingBottom: APP_SPACING.xxl,
    },
    profileCard: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: APP_SPACING.xl,
      paddingHorizontal: APP_SPACING.lg,
      borderRadius: APP_RADIUS.hero,
      backgroundColor: colors.primary,
      marginBottom: APP_SPACING.lg,
    },
    avatarCircle: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: colors.accent,
      borderWidth: 2,
      borderColor: colors.white,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: APP_SPACING.md,
    },
    avatarInitial: {
      fontFamily: APP_FONTS.bold,
      fontSize: 22,
      color: colors.accentInk,
    },
    userNameText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 19,
      color: colors.durantaYellow,
      textAlign: 'center',
      marginBottom: 6,
    },
    rolePill: {
      backgroundColor: colors.heroSurfaceSoft,
      borderWidth: 1,
      borderColor: colors.heroBorderSoft,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: APP_RADIUS.pill,
      marginBottom: 6,
    },
    userRoleText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 11,
      letterSpacing: 0.4,
      color: colors.white,
    },
    departmentText: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      color: colors.heroTextMuted,
      textAlign: 'center',
    },
    menuList: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      marginBottom: APP_SPACING.md,
    },
    logoutCard: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
      overflow: 'hidden',
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 54,
      paddingVertical: 12,
      paddingHorizontal: APP_SPACING.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    lastMenuItem: {
      borderBottomWidth: 0,
    },
    menuLeft: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    menuRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    badgePill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.notOpenedSoft,
    },
    badgePillText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 11,
      color: colors.notOpened,
    },
    themePreviewChip: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.accentAlt,
      borderWidth: 1,
      borderColor: colors.infoBorder,
    },
    themePreviewChipText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 10,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.accentAltInk,
    },
    menuIconBox: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: APP_SPACING.md,
    },
    menuLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 14,
      color: colors.inkPrimary,
    },
    resetItem: {
      borderBottomWidth: 0,
    },
    resetIconBox: {
      backgroundColor: colors.dangerSoft,
    },
    resetLabel: {
      color: colors.dangerText,
    },
    disabledItem: {
      opacity: 0.6,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: APP_SPACING.xl,
    },
    modalContent: {
      width: '100%',
      maxWidth: 400,
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.modal,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.xl,
    },
    modalTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 18,
      color: colors.inkPrimary,
      marginBottom: 8,
    },
    modalSub: {
      fontFamily: APP_FONTS.regular,
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 19,
      marginBottom: APP_SPACING.md,
    },
    themeSection: {
      marginBottom: APP_SPACING.md,
      gap: 8,
    },
    themeSectionTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    themeGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    themeTile: {
      width: '48%',
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSubtle,
      paddingHorizontal: APP_SPACING.md,
      paddingVertical: 14,
      gap: 8,
    },
    themeTileActive: {
      borderColor: colors.primary,
      borderWidth: 1.5,
      backgroundColor: colors.softBlue,
    },
    themeTileName: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
      flexShrink: 1,
    },
    infoModalList: {
      marginBottom: APP_SPACING.lg,
    },
    infoModalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    lastModalRow: {
      borderBottomWidth: 0,
    },
    infoModalLabel: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.textSecondary,
      flexShrink: 1,
      marginRight: 12,
    },
    infoModalVal: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
      flexShrink: 1,
      textAlign: 'right',
    },
    pressed: {
      backgroundColor: colors.surfaceSubtle,
    },
  });

export default ProfileScreen;
