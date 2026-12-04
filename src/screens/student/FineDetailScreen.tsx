/** Yuma — Detail tagihan dan checkout Midtrans Sandbox (Sprint 4: S4-Y03). */
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { AppHeader } from '@/components/AppHeader';
import { BottomNavigation } from '@/components/BottomNavigation';
import { EmptyState } from '@/components/EmptyState';
import { CustomButton } from '@/components/CustomButton';
import { useApp } from '@/context/AppContext';
import {
  createPaymentTransaction,
  formatPaymentDate,
  formatPaymentRupiah,
  getPaymentStatus,
  subscribeToFine,
} from '@/services/paymentClientService';
import type { FineRecordContract, PaymentStatus } from '@/types/payment';
import type { NavigationProp } from '@/navigation/navigationTypes';
import { APP_COLORS, APP_FONTS, APP_RADIUS, APP_SPACING } from '@/constants/theme';

interface Props { navigation: NavigationProp; }

export const FineDetailScreen: React.FC<Props> = ({ navigation }) => {
  const { activeUser } = useApp();
  const fineId = String(navigation.params?.fineId ?? '').trim();
  const [fine, setFine] = useState<FineRecordContract | null>(null);
  const [loading, setLoading] = useState(Boolean(fineId));
  const [error, setError] = useState<string | null>(
    fineId ? null : 'ID tagihan tidak tersedia.',);
  const [paying, setPaying] = useState(false);
  const payingRef = useRef(false);
  const mountedRef = useRef(true);
  const [message, setMessage] = useState('');
  const [latestPaymentStatus, setLatestPaymentStatus] = useState<PaymentStatus | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      payingRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!fineId) return undefined;

    let unsubscribe = () => {};

    const timer = setTimeout(() => {
      setLoading(true);

      unsubscribe = subscribeToFine(
        fineId,
        activeUser.id,
        (item) => {
          setFine(item);
          setLoading(false);
          if (item) setError(null);
        },
        (reason) => {
          setError(reason);
          setLoading(false);
        },
      );
    }, 0);

    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [fineId, activeUser.id]);

  const handlePay = async () => {
    if (!fine || fine.status !== 'unpaid' || paying || payingRef.current) return;
    payingRef.current = true;
    setPaying(true);
    setMessage('Menyiapkan transaksi Sandbox yang aman...');

    // Di Web Browser, window.open() harus dipanggil sinkron saat klik agar tidak diblokir popup blocker.
    const preOpenedTab =
      Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.open === 'function'
        ? window.open('about:blank', '_blank')
        : null;
    if (preOpenedTab) {
      try {
        preOpenedTab.opener = null;
      } catch {
        // Ignore cross-origin / read-only opener restrictions
      }
    }

    try {
      const created = await createPaymentTransaction(
        fine.id,
        `mobile-${fine.id}-${Date.now()}`,
      );
      if (!created.redirectUrl) throw new Error('URL pembayaran tidak diterima dari server.');
      if (preOpenedTab && !preOpenedTab.closed) {
        preOpenedTab.location.replace(created.redirectUrl);
      } else {
        await WebBrowser.openBrowserAsync(created.redirectUrl);
      }
      if (!mountedRef.current) return;
      setMessage('Halaman pembayaran dibuka/ditutup. Status sedang diperiksa oleh server...');
      try {
        const latest = await getPaymentStatus(created.paymentId, true);
        if (!mountedRef.current) return;
        setLatestPaymentStatus(latest.status);
        setMessage(
          latest.status === 'success'
            ? 'Pembayaran berhasil diverifikasi. Tagihan sudah lunas.'
            : latest.status === 'failed'
              ? 'Transaksi gagal. Tagihan tetap belum dibayar dan dapat dicoba kembali.'
              : 'Pembayaran masih menunggu verifikasi. Selesaikan di halaman Midtrans Sandbox atau perbarui status beberapa saat lagi.',
        );
      } catch (statusErr) {
        if (!mountedRef.current) return;
        setMessage(
          statusErr instanceof Error
            ? `Sesi pembayaran telah dibuat, namun pemeriksaan status tertunda: ${statusErr.message}`
            : 'Sesi pembayaran telah dibuat. Periksa kembali status pembayaran beberapa saat lagi.',
        );
      }
    } catch (e) {
      if (preOpenedTab && !preOpenedTab.closed) {
        try {
          preOpenedTab.close();
        } catch {
          // Ignore close error
        }
      }
      if (mountedRef.current) {
        setMessage(e instanceof Error ? e.message : 'Pembayaran gagal diproses.');
      }
    } finally {
      payingRef.current = false;
      if (mountedRef.current) {
        setPaying(false);
      }
    }
  };

  const fineStatus = fine?.status === 'paid' ? 'LUNAS' : fine?.status === 'waived' ? 'DIBEBASKAN' : 'BELUM DIBAYAR';
  const fineStatusColor = fine?.status === 'paid' ? APP_COLORS.opened : fine?.status === 'waived' ? APP_COLORS.textSecondary : APP_COLORS.warning;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <AppHeader title="Detail Tagihan" onBack={() => navigation.goBack()} onNotificationPress={() => navigation.navigate('Notifications')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.state}><ActivityIndicator size="large" color={APP_COLORS.primary} /><Text style={styles.stateText}>Memuat detail tagihan...</Text></View>
        ) : error ? (
          <EmptyState icon="alert-circle-outline" title="Tagihan Tidak Ditemukan" description={error} />
        ) : !fine ? (
          <EmptyState icon="receipt-outline" title="Tagihan Tidak Tersedia" description="Tagihan tidak ditemukan atau bukan milik akun ini." />
        ) : (
          <>
            <View style={styles.heroCard}>
              <View style={styles.heroIcon}><Ionicons name="receipt-outline" size={22} color={APP_COLORS.primary} /></View>
              <Text style={styles.heroLabel}>Nominal tagihan</Text>
              <Text style={styles.heroAmount}>{formatPaymentRupiah(fine.amount)}</Text>
              <View style={[styles.statusPill, { borderColor: fineStatusColor }]}><Text style={[styles.statusText, { color: fineStatusColor }]}>{fineStatus}</Text></View>
            </View>

            <View style={styles.detailCard}>
              <Text style={styles.sectionTitle}>Informasi Praktikum</Text>
              <InfoRow label="Mata praktikum" value={fine.courseName || 'Praktikum'} />
              <InfoRow label="Kelas" value={fine.className || '-'} />
              <InfoRow label="Laboratorium" value={fine.laboratoryName || '-'} />
              <InfoRow label="Tanggal sesi" value={fine.sessionDate || '-'} />
              <InfoRow label="Waktu sesi" value={fine.sessionTime || '-'} />
              <InfoRow label="Tanggal tagihan" value={formatPaymentDate(fine.createdAt)} last />
            </View>

            <View style={styles.noticeCard}>
              <Ionicons name="shield-checkmark-outline" size={18} color={APP_COLORS.primary} />
              <Text style={styles.noticeText}>Nominal diambil dari data tagihan server. Status lunas hanya berubah setelah webhook Midtrans diverifikasi oleh backend, bukan saat tombol Bayar ditekan.</Text>
            </View>

            {message ? <Text style={styles.message}>{message}</Text> : null}
            {latestPaymentStatus ? <Text style={styles.statusHint}>Status transaksi terakhir: {latestPaymentStatus.toUpperCase()}</Text> : null}

            {fine.status === 'unpaid' ? (
              <CustomButton title={paying ? 'Memproses...' : 'Bayar dengan Midtrans Sandbox'} variant="primary" size="lg" loading={paying} disabled={paying} leftIcon={<Ionicons name="card-outline" size={18} color={APP_COLORS.white} />} onPress={() => void handlePay()} />
            ) : fine.status === 'paid' ? (
              <View style={styles.successBox}><Ionicons name="checkmark-circle" size={20} color={APP_COLORS.opened} /><Text style={styles.successText}>Tagihan telah lunas.</Text></View>
            ) : (
              <View style={styles.successBox}><Ionicons name="information-circle-outline" size={20} color={APP_COLORS.textSecondary} /><Text style={styles.successText}>Tagihan ini telah dibebaskan dan tidak perlu dibayar.</Text></View>
            )}
            <Pressable onPress={() => navigation.navigate('PaymentHistory')} style={styles.historyButton}><Text style={styles.historyButtonText}>Lihat Riwayat Pembayaran</Text><Ionicons name="chevron-forward" size={17} color={APP_COLORS.primary} /></Pressable>
          </>
        )}
      </ScrollView>
      <BottomNavigation role="student" activeTab="StudentHome" onTabChange={(tab) => navigation.navigate(tab)} />
    </SafeAreaView>
  );
};

const InfoRow: React.FC<{ label: string; value: string; last?: boolean }> = ({ label, value, last }) => (
  <View style={[styles.infoRow, last && styles.infoRowLast]}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>
);

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: APP_COLORS.background },
  content: { paddingHorizontal: APP_SPACING.lg, paddingTop: APP_SPACING.md, paddingBottom: APP_SPACING.xxl, gap: APP_SPACING.md },
  heroCard: { alignItems: 'center', backgroundColor: APP_COLORS.white, borderRadius: APP_RADIUS.card, borderWidth: 1, borderColor: APP_COLORS.border, padding: APP_SPACING.xl },
  heroIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: APP_COLORS.softBlue, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  heroLabel: { fontFamily: APP_FONTS.medium, fontSize: 12, color: APP_COLORS.textSecondary },
  heroAmount: { fontFamily: APP_FONTS.bold, fontSize: 27, color: APP_COLORS.inkPrimary, marginTop: 5 },
  statusPill: { marginTop: 12, borderWidth: 1, borderRadius: APP_RADIUS.pill, paddingHorizontal: 12, paddingVertical: 6 },
  statusText: { fontFamily: APP_FONTS.bold, fontSize: 10 },
  detailCard: { backgroundColor: APP_COLORS.white, borderRadius: APP_RADIUS.card, borderWidth: 1, borderColor: APP_COLORS.border, padding: APP_SPACING.md },
  sectionTitle: { fontFamily: APP_FONTS.bold, color: APP_COLORS.inkPrimary, fontSize: 14, marginBottom: 5 },
  infoRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: APP_COLORS.border, gap: 4 },
  infoRowLast: { borderBottomWidth: 0 },
  infoLabel: { fontFamily: APP_FONTS.regular, color: APP_COLORS.textSecondary, fontSize: 11 },
  infoValue: { fontFamily: APP_FONTS.semiBold, color: APP_COLORS.inkPrimary, fontSize: 13 },
  noticeCard: { backgroundColor: APP_COLORS.softBlue, borderRadius: APP_RADIUS.md, padding: APP_SPACING.md, flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  noticeText: { flex: 1, fontFamily: APP_FONTS.regular, color: APP_COLORS.inkPrimary, fontSize: 11, lineHeight: 17 },
  message: { fontFamily: APP_FONTS.medium, color: APP_COLORS.inkPrimary, fontSize: 12, lineHeight: 18 },
  statusHint: { fontFamily: APP_FONTS.semiBold, color: APP_COLORS.textSecondary, fontSize: 11 },
  successBox: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: APP_COLORS.openedSoft, borderRadius: APP_RADIUS.md, padding: APP_SPACING.md },
  successText: { flex: 1, fontFamily: APP_FONTS.semiBold, color: APP_COLORS.inkPrimary, fontSize: 12 },
  historyButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  historyButtonText: { fontFamily: APP_FONTS.bold, color: APP_COLORS.primary, fontSize: 12 },
  state: { paddingVertical: 36, alignItems: 'center', gap: 10 },
  stateText: { fontFamily: APP_FONTS.medium, color: APP_COLORS.textSecondary, fontSize: 12 },
});

export default FineDetailScreen;
