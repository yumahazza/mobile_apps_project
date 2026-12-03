import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { CustomButton } from '@/components/CustomButton';
import { EmptyState } from '@/components/EmptyState';
import type { NavigationProp } from '@/navigation/navigationTypes';
import { getGlobalFinePolicy, updateGlobalFinePolicy } from '@/services/aslabAdminService';
import { APP_COLORS, APP_FONTS, APP_RADIUS, APP_SPACING } from '@/constants/theme';

interface Props { navigation: NavigationProp }
const DEFAULT_GRACE = 15;
const MIN_GRACE = 0;
const MAX_GRACE = 180;
const rupiah = (value: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);

export const GlobalFinePolicyScreen: React.FC<Props> = ({ navigation }) => {
  const [grace, setGrace] = useState(String(DEFAULT_GRACE));
  const [amount, setAmount] = useState('');
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const policy = await getGlobalFinePolicy();
      setConfigured(policy.configured);
      setGrace(String(policy.globalGracePeriodMinutes ?? DEFAULT_GRACE));
      setAmount(policy.globalFineAmountIdr ? String(policy.globalFineAmountIdr) : '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan denda global.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);

    return () => clearTimeout(timer);
  }, [load]);
  
  const save = async () => {
    if (saving) return;
    const parsedGrace = Number(grace.trim());
    const parsedFine = Number(amount.trim());
    if (!Number.isSafeInteger(parsedGrace) || parsedGrace < MIN_GRACE || parsedGrace > MAX_GRACE) {
      setError(`Grace period harus bilangan bulat ${MIN_GRACE}–${MAX_GRACE} menit.`);
      return;
    }
    if (!Number.isSafeInteger(parsedFine) || parsedFine <= 0) {
      setError('Nominal denda harus berupa bilangan bulat rupiah positif.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await updateGlobalFinePolicy(parsedGrace, parsedFine);
      setConfigured(true);
      setMessage(`Kebijakan tersimpan: grace period ${parsedGrace} menit, denda ${rupiah(parsedFine)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan denda global.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <AppHeader title="Kebijakan Presensi Global" subtitle="Satu grace period dan nominal denda untuk semua praktikum" onBack={() => navigation.goBack()} />
      <View style={styles.content}>
        {loading ? (
          <View style={styles.loading}><ActivityIndicator color={APP_COLORS.primary} /><Text style={styles.muted}>Memuat kebijakan...</Text></View>
        ) : (
          <>
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Berlaku sama untuk semua praktikum</Text>
              <Text style={styles.infoText}>Grace period dan nominal denda ditetapkan satu kali secara global. Pengaturan ini digunakan oleh seluruh mata praktikum dan laboratorium. Perubahan hanya berlaku pada sesi yang dibuka setelah pengaturan disimpan.</Text>
            </View>
            {configured ? (
              <View style={styles.currentCard}>
                <Text style={styles.currentLabel}>Kebijakan saat ini</Text>
                <Text style={styles.currentValue}>{grace} menit</Text>
                <Text style={styles.currentLabel}>Denda global</Text>
                <Text style={styles.currentValue}>{amount ? rupiah(Number(amount)) : 'Belum diatur'}</Text>
              </View>
            ) : (
              <EmptyState icon="alert-circle-outline" title="Kebijakan presensi belum lengkap" description="Asprak belum dapat membuka sesi baru sampai Aslab menyimpan grace period dan nominal denda global." />
            )}
            <Text style={styles.label}>Grace Period Global (menit)</Text>
            <TextInput value={grace} onChangeText={(value) => { setGrace(value.replace(/[^0-9]/g, '')); setError(''); }} keyboardType="number-pad" placeholder="15" style={styles.input} />
            <Text style={styles.hint}>Default awal 15 menit untuk seluruh mata praktikum. Rentang konfigurasi 0–180 menit.</Text>
            <Text style={styles.label}>Nominal Denda Global (Rupiah)</Text>
            <TextInput value={amount} onChangeText={(value) => { setAmount(value.replace(/[^0-9]/g, '')); setError(''); }} keyboardType="number-pad" placeholder="Contoh: 15000" style={styles.input} />
            <Text style={styles.hint}>Masukkan bilangan bulat rupiah positif tanpa titik atau simbol Rp. Tidak ada batas maksimum nominal di aplikasi.</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {message ? <Text style={styles.success}>{message}</Text> : null}
            <CustomButton title="Simpan Kebijakan Presensi" onPress={() => void save()} loading={saving} disabled={!grace.trim() || !amount.trim()} />
            <View style={styles.noteCard}>
              <Text style={styles.noteTitle}>Perubahan tidak berlaku surut</Text>
              <Text style={styles.noteText}>Sesi yang sudah dibuka atau selesai tetap memakai snapshot grace period dan nominal denda saat sesi dibuka. Perubahan ini hanya digunakan oleh sesi yang dibuka setelah kebijakan baru disimpan.</Text>
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: APP_COLORS.background },
  content: { flex: 1, padding: APP_SPACING.lg, gap: APP_SPACING.md },
  infoCard: { padding: APP_SPACING.md, backgroundColor: APP_COLORS.softBlue, borderRadius: APP_RADIUS.lg, gap: 6 },
  infoTitle: { fontFamily: APP_FONTS.bold, fontSize: 15, color: APP_COLORS.inkPrimary },
  infoText: { fontFamily: APP_FONTS.regular, fontSize: 13, lineHeight: 19, color: APP_COLORS.inkPrimary },
  currentCard: { backgroundColor: APP_COLORS.white, borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: APP_RADIUS.lg, padding: APP_SPACING.lg, gap: 5 },
  currentLabel: { fontFamily: APP_FONTS.medium, fontSize: 12, color: APP_COLORS.textSecondary },
  currentValue: { fontFamily: APP_FONTS.bold, fontSize: 25, color: APP_COLORS.primary },
  label: { fontFamily: APP_FONTS.semiBold, fontSize: 13, color: APP_COLORS.inkPrimary },
  input: { minHeight: 50, borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: APP_RADIUS.md, paddingHorizontal: 14, backgroundColor: APP_COLORS.white, fontFamily: APP_FONTS.medium, fontSize: 17, color: APP_COLORS.inkPrimary },
  hint: { fontFamily: APP_FONTS.regular, fontSize: 11, lineHeight: 16, color: APP_COLORS.textSecondary, marginTop: -7 },
  error: { fontFamily: APP_FONTS.medium, fontSize: 12, color: APP_COLORS.dangerText },
  success: { fontFamily: APP_FONTS.medium, fontSize: 12, color: APP_COLORS.success },
  noteCard: { padding: APP_SPACING.md, borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: APP_RADIUS.lg, backgroundColor: APP_COLORS.white, gap: 5 },
  noteTitle: { fontFamily: APP_FONTS.bold, fontSize: 13, color: APP_COLORS.inkPrimary },
  noteText: { fontFamily: APP_FONTS.regular, fontSize: 12, lineHeight: 18, color: APP_COLORS.textSecondary },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  muted: { fontFamily: APP_FONTS.regular, fontSize: 12, color: APP_COLORS.textSecondary },
});

export default GlobalFinePolicyScreen;
