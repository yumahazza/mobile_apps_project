import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import {
  registerWithEmail,
  signInWithEmail,
} from '@/services/authService';
import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  getRetroShadow,
  type ThemeColors,
} from '@/constants/theme';

type AuthMode = 'login' | 'register';
type AuthFieldKey =
  | 'name'
  | 'nim'
  | 'department'
  | 'email'
  | 'password'
  | 'confirmPassword';

export const AuthScreen: React.FC = () => {
  const { authError } = useApp();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [nim, setNim] = useState('');
  const [department, setDepartment] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<AuthFieldKey | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const isRegister = mode === 'register';

  const handleSubmit = async () => {
    if (loading) return;

    setErrorMessage('');

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !password) {
      setErrorMessage('Email dan password wajib diisi.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage('Format email belum valid.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password minimal 6 karakter.');
      return;
    }

    if (isRegister) {
      if (!name.trim()) {
        setErrorMessage('Nama wajib diisi.');
        return;
      }

      if (password !== confirmPassword) {
        setErrorMessage('Konfirmasi password tidak cocok.');
        return;
      }
    }

    setLoading(true);

    try {
      if (isRegister) {
        await registerWithEmail(normalizedEmail, password, {
          name: name.trim(),
          nim: nim.trim() || undefined,
          department: department.trim() || undefined,
        });
      } else {
        await signInWithEmail(normalizedEmail, password);
      }
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : '';

      const message = error instanceof Error ? error.message : '';

      if (code.includes('email-already-in-use')) {
        setErrorMessage('Email ini sudah terdaftar.');
      } else if (code.includes('invalid-email')) {
        setErrorMessage('Format email belum valid.');
      } else if (code.includes('weak-password')) {
        setErrorMessage('Password terlalu lemah.');
      } else if (
        code.includes('invalid-credential') ||
        code.includes('wrong-password') ||
        code.includes('user-not-found')
      ) {
        setErrorMessage('Email atau password salah.');
      } else if (code.includes('network-request-failed')) {
        setErrorMessage('Koneksi internet bermasalah.');
      } else if (code.includes('too-many-requests')) {
        setErrorMessage('Terlalu banyak percobaan login.');
      } else if (code.includes('operation-not-allowed')) {
        setErrorMessage('Login email/password belum aktif.');
      } else {
        setErrorMessage(message || 'Terjadi kesalahan. Silakan coba lagi.');
      }
    } finally {
      setLoading(false);
    }
  };

  const changeMode = () => {
    if (loading) return;

    setMode(isRegister ? 'login' : 'register');
    setErrorMessage('');
    setConfirmPassword('');
    setFocusedField(null);
  };

  const activeError = errorMessage || authError;

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.card}>
            {/* Brand Emblem + Title Header */}
            <View style={styles.brandHeaderRow}>
              <View style={styles.brandMark}>
                <Ionicons
                  name="school-outline"
                  size={24}
                  color={colors.durantaYellow}
                />
              </View>
              <View style={styles.brandTextCol}>
                <Text style={styles.title}>
                  {isRegister ? 'Daftar Akun' : 'Presensi Praktikum'}
                </Text>
                <Text style={styles.description}>
                  {isRegister
                    ? 'Lengkapi data akun praktikan untuk mengikuti sesi laboratorium.'
                    : 'Masuk dengan akun praktikan atau asisten terdaftar.'}
                </Text>
              </View>
            </View>

            {isRegister && (
              <>
                <Text style={styles.label}>Nama Lengkap</Text>
                <TextInput
                  style={[
                    styles.input,
                    focusedField === 'name' && styles.inputFocused,
                  ]}
                  value={name}
                  onChangeText={setName}
                  onFocus={() => setFocusedField('name')}
                  onBlur={() => setFocusedField(null)}
                  placeholder="Nama lengkap"
                  placeholderTextColor={colors.neutral400}
                  autoCapitalize="words"
                  returnKeyType="next"
                  editable={!loading}
                />

                <Text style={styles.label}>NIM (Opsional)</Text>
                <TextInput
                  style={[
                    styles.input,
                    focusedField === 'nim' && styles.inputFocused,
                  ]}
                  value={nim}
                  onChangeText={setNim}
                  onFocus={() => setFocusedField('nim')}
                  onBlur={() => setFocusedField(null)}
                  placeholder="Nomor Induk Mahasiswa"
                  placeholderTextColor={colors.neutral400}
                  returnKeyType="next"
                  editable={!loading}
                />

                <Text style={styles.label}>Program Studi (Opsional)</Text>
                <TextInput
                  style={[
                    styles.input,
                    focusedField === 'department' && styles.inputFocused,
                  ]}
                  value={department}
                  onChangeText={setDepartment}
                  onFocus={() => setFocusedField('department')}
                  onBlur={() => setFocusedField(null)}
                  placeholder="Contoh: Informatika"
                  placeholderTextColor={colors.neutral400}
                  returnKeyType="next"
                  editable={!loading}
                />
              </>
            )}

            <Text style={styles.label}>Email</Text>
            <TextInput
              style={[
                styles.input,
                focusedField === 'email' && styles.inputFocused,
              ]}
              value={email}
              onChangeText={setEmail}
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField(null)}
              placeholder="nama@email.com"
              placeholderTextColor={colors.neutral400}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
              autoComplete="email"
              returnKeyType="next"
              editable={!loading}
            />

            <Text style={styles.label}>Password</Text>
            <View
              style={[
                styles.passwordWrapper,
                focusedField === 'password' && styles.inputFocused,
              ]}>
              <TextInput
                style={styles.passwordInput}
                value={password}
                onChangeText={setPassword}
                onFocus={() => setFocusedField('password')}
                onBlur={() => setFocusedField(null)}
                placeholder="Minimal 6 karakter"
                placeholderTextColor={colors.neutral400}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                textContentType={isRegister ? 'newPassword' : 'password'}
                returnKeyType={isRegister ? 'next' : 'done'}
                onSubmitEditing={isRegister ? undefined : handleSubmit}
                editable={!loading}
              />
              <Pressable
                onPress={() => setShowPassword((prev) => !prev)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={
                  showPassword ? 'Sembunyikan password' : 'Tampilkan password'
                }
                style={styles.eyeButton}>
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            {isRegister && (
              <>
                <Text style={styles.label}>Konfirmasi Password</Text>
                <View
                  style={[
                    styles.passwordWrapper,
                    focusedField === 'confirmPassword' && styles.inputFocused,
                  ]}>
                  <TextInput
                    style={styles.passwordInput}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    onFocus={() => setFocusedField('confirmPassword')}
                    onBlur={() => setFocusedField(null)}
                    placeholder="Ulangi password"
                    placeholderTextColor={colors.neutral400}
                    secureTextEntry={!showConfirmPassword}
                    autoCapitalize="none"
                    returnKeyType="done"
                    onSubmitEditing={handleSubmit}
                    editable={!loading}
                  />
                  <Pressable
                    onPress={() => setShowConfirmPassword((prev) => !prev)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showConfirmPassword
                        ? 'Sembunyikan konfirmasi password'
                        : 'Tampilkan konfirmasi password'
                    }
                    style={styles.eyeButton}>
                    <Ionicons
                      name={
                        showConfirmPassword ? 'eye-off-outline' : 'eye-outline'
                      }
                      size={20}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                </View>
              </>
            )}

            {activeError ? (
              <View style={styles.errorBox}>
                <Ionicons
                  name="alert-circle-outline"
                  size={17}
                  color={colors.dangerText}
                />
                <Text style={styles.error}>{activeError}</Text>
              </View>
            ) : null}

            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                loading && styles.disabledButton,
                pressed && !loading && styles.pressed,
              ]}
              accessibilityRole="button"
              onPress={handleSubmit}
              disabled={loading}>
              {loading ? (
                <ActivityIndicator color={colors.accentInk} />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {isRegister ? 'Daftar Akun' : 'Masuk'}
                </Text>
              )}
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>atau</Text>
              <View style={styles.dividerLine} />
            </View>

            <Pressable
              onPress={changeMode}
              disabled={loading}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.secondaryButton,
                loading && styles.disabledButton,
                pressed && !loading && styles.pressed,
              ]}>
              <Text style={styles.secondaryButtonText}>
                {isRegister ? 'Masuk dengan Akun Terdaftar' : 'Daftar Akun Baru'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    screen: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: APP_SPACING.lg,
      paddingVertical: APP_SPACING.xl,
    },
    card: {
      width: '100%',
      maxWidth: 420,
      alignSelf: 'center',
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.modal,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      padding: APP_SPACING.xxl,
      gap: 8,
      ...getRetroShadow(colors.inkPrimary, 4),
    },
    brandHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.md,
      marginBottom: APP_SPACING.sm,
    },
    brandMark: {
      width: 48,
      height: 48,
      flexShrink: 0,
      borderRadius: APP_RADIUS.hero,
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    brandTextCol: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontFamily: APP_FONTS.extraBold,
      fontSize: 20,
      lineHeight: 26,
      color: colors.inkPrimary,
      letterSpacing: -0.3,
    },
    description: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 17,
      marginTop: 2,
    },
    label: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 11,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      color: colors.inkPrimary,
      marginTop: 6,
    },
    input: {
      fontFamily: APP_FONTS.regular,
      minHeight: 48,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      borderRadius: APP_RADIUS.md,
      paddingHorizontal: 14,
      fontSize: 14,
      color: colors.inkPrimary,
      backgroundColor: colors.surfaceSubtle,
    },
    inputFocused: {
      borderColor: colors.inkPrimary,
      borderWidth: 2,
      backgroundColor: colors.white,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    passwordWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.surfaceSubtle,
      paddingLeft: 14,
      paddingRight: 4,
    },
    passwordInput: {
      flex: 1,
      fontFamily: APP_FONTS.regular,
      fontSize: 14,
      color: colors.inkPrimary,
      minHeight: 46,
    },
    eyeButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: APP_SPACING.sm,
      backgroundColor: colors.errorSoft,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
      borderRadius: APP_RADIUS.md,
      padding: APP_SPACING.md,
      marginTop: 6,
    },
    error: {
      flex: 1,
      fontFamily: APP_FONTS.medium,
      color: colors.dangerText,
      fontSize: 13,
      lineHeight: 19,
    },
    primaryButton: {
      minHeight: 52,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.accent,
      borderWidth: 2,
      borderColor: colors.accentInk,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 12,
      ...getRetroShadow(colors.accentInk, 2),
    },
    secondaryButton: {
      minHeight: 48,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    disabledButton: {
      opacity: 0.45,
    },
    pressed: {
      opacity: 0.82,
      transform: [{ translateX: 1.5 }, { translateY: 1.5 }],
    },
    primaryButtonText: {
      fontFamily: APP_FONTS.bold,
      color: colors.accentInk,
      fontSize: 15,
    },
    secondaryButtonText: {
      fontFamily: APP_FONTS.bold,
      color: colors.white,
      fontSize: 14,
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.sm,
      marginVertical: 6,
    },
    dividerLine: {
      flex: 1,
      borderBottomWidth: 1.5,
      borderStyle: 'dashed',
      borderBottomColor: colors.border,
    },
    dividerText: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      color: colors.textMuted,
    },
  });

export default AuthScreen;
