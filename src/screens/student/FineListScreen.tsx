/** Yuma — Daftar tagihan Praktikan (Sprint 4: S4-Y03). */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { AppHeader } from '@/components/AppHeader';
import { BottomNavigation } from '@/components/BottomNavigation';
import { EmptyState } from '@/components/EmptyState';
import {
  formatPaymentDate,
  formatPaymentRupiah,
  subscribeToStudentFines,
} from '@/services/paymentClientService';
import type { FineRecordContract } from '@/types/payment';
import type { NavigationProp } from '@/navigation/navigationTypes';
import { APP_COLORS, APP_FONTS, APP_RADIUS, APP_SPACING } from '@/constants/theme';

interface Props { navigation: NavigationProp; }
type FineFilter = 'all' | 'unpaid' | 'paid' | 'waived';

const STATUS: Record<FineRecordContract['status'], { label: string; color: string; bg: string }> = {
  unpaid: { label: 'Belum dibayar', color: APP_COLORS.warning, bg: APP_COLORS.notOpenedSoft },
  paid: { label: 'Lunas', color: APP_COLORS.opened, bg: APP_COLORS.openedSoft },
  waived: { label: 'Dibebaskan', color: APP_COLORS.textSecondary, bg: APP_COLORS.softBlue },
};

export const FineListScreen: React.FC<Props> = ({ navigation }) => {
  const { activeUser } = useApp();
  const [fines, setFines] = useState<FineRecordContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FineFilter>('all');

  useEffect(() => {
    let unsubscribe = () => {};

    const timer = setTimeout(() => {
      setLoading(true);

      unsubscribe = subscribeToStudentFines(
        activeUser.id,
        (items) => {
          setFines(items);
          setLoading(false);
          setError(null);
        },
        (message) => {
          setError(message);
          setLoading(false);
        },
      );
    }, 0);

    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [activeUser.id]);

  const filtered = useMemo(
    () => fines.filter((item) => filter === 'all' || item.status === filter),
    [fines, filter],
  );
  const unpaidTotal = useMemo(
    () => fines.filter((item) => item.status === 'unpaid').reduce((sum, item) => sum + item.amount, 0),
    [fines],
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <AppHeader
        title="Tagihan Praktikum"
        subtitle="Tagihan yang terhubung ke akun Anda"
        onBack={() => navigation.goBack()}
        onNotificationPress={() => navigation.navigate('Notifications')}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.summaryCard}>
          <View style={styles.summaryIcon}><Ionicons name="wallet-outline" size={22} color={APP_COLORS.primary} /></View>
          <Text style={styles.summaryLabel}>Total tagihan belum dibayar</Text>
          <Text style={styles.summaryAmount}>{formatPaymentRupiah(unpaidTotal)}</Text>
          <Text style={styles.summaryMeta}>{fines.filter((item) => item.status === 'unpaid').length} tagihan aktif</Text>
        </View>

        <Pressable
          onPress={() => navigation.navigate('PaymentHistory')}
          style={({ pressed }) => [styles.historyLink, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <View style={styles.historyIcon}><Ionicons name="receipt-outline" size={18} color={APP_COLORS.primary} /></View>
          <View style={styles.historyText}><Text style={styles.historyTitle}>Riwayat Pembayaran</Text><Text style={styles.historySub}>Lihat transaksi pending, berhasil, dan gagal</Text></View>
          <Ionicons name="chevron-forward" size={18} color={APP_COLORS.textMuted} />
        </Pressable>

        <View style={styles.filterRow}>
          {(['all', 'unpaid', 'paid', 'waived'] as const).map((value) => {
            const selected = filter === value;
            const label = value === 'all' ? 'Semua' : value === 'unpaid' ? 'Belum bayar' : value === 'paid' ? 'Lunas' : 'Dibebaskan';
            return (
              <Pressable key={value} onPress={() => setFilter(value)} style={[styles.filterChip, selected && styles.filterChipActive]}>
                <Text style={[styles.filterText, selected && styles.filterTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.state}><ActivityIndicator size="large" color={APP_COLORS.primary} /><Text style={styles.stateText}>Memuat tagihan...</Text></View>
        ) : error ? (
          <EmptyState icon="alert-circle-outline" title="Tagihan Gagal Dimuat" description={error} />
        ) : filtered.length === 0 ? (
          <EmptyState icon="wallet-outline" title="Tidak Ada Tagihan" description={filter === 'all' ? 'Belum ada tagihan denda yang tercatat untuk akun Anda.' : 'Tidak ada tagihan dengan status ini.'} />
        ) : (
          <View style={styles.list}>
            {filtered.map((fine) => {
              const status = STATUS[fine.status];
              return (
                <Pressable
                  key={fine.id}
                  onPress={() => navigation.navigate('FineDetail', { fineId: fine.id })}
                  style={({ pressed }) => [styles.fineCard, pressed && styles.pressed]}
                >
                  <View style={styles.cardTop}>
                    <Text style={styles.courseName} numberOfLines={1}>{fine.courseName || 'Praktikum'}</Text>
                    <View style={[styles.statusPill, { backgroundColor: status.bg }]}><Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text></View>
                  </View>
                  <Text style={styles.sessionName}>{fine.className || 'Sesi praktikum'} · {fine.laboratoryName || 'Laboratorium'}</Text>
                  <View style={styles.cardBottom}>
                    <View><Text style={styles.amount}>{formatPaymentRupiah(fine.amount)}</Text><Text style={styles.date}>{formatPaymentDate(fine.createdAt)}</Text></View>
                    <Ionicons name="chevron-forward" size={19} color={APP_COLORS.textMuted} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
      <BottomNavigation role="student" activeTab="StudentHome" onTabChange={(tab) => navigation.navigate(tab)} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: APP_COLORS.background },
  content: { paddingHorizontal: APP_SPACING.lg, paddingTop: APP_SPACING.md, paddingBottom: APP_SPACING.xxl, gap: APP_SPACING.md },
  summaryCard: { backgroundColor: APP_COLORS.primary, borderRadius: APP_RADIUS.card, padding: APP_SPACING.lg },
  summaryIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: APP_COLORS.white, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  summaryLabel: { fontFamily: APP_FONTS.medium, fontSize: 12, color: APP_COLORS.white, opacity: 0.9 },
  summaryAmount: { fontFamily: APP_FONTS.bold, fontSize: 25, color: APP_COLORS.white, marginTop: 5 },
  summaryMeta: { fontFamily: APP_FONTS.regular, fontSize: 11, color: APP_COLORS.white, opacity: 0.85, marginTop: 4 },
  historyLink: { backgroundColor: APP_COLORS.white, borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: APP_RADIUS.md, padding: APP_SPACING.md, flexDirection: 'row', alignItems: 'center', gap: 11 },
  historyIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: APP_COLORS.softBlue, alignItems: 'center', justifyContent: 'center' },
  historyText: { flex: 1 },
  historyTitle: { fontFamily: APP_FONTS.bold, color: APP_COLORS.inkPrimary, fontSize: 13 },
  historySub: { fontFamily: APP_FONTS.regular, color: APP_COLORS.textSecondary, fontSize: 11, marginTop: 3 },
  filterRow: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  filterChip: { borderRadius: APP_RADIUS.pill, borderWidth: 1, borderColor: APP_COLORS.border, backgroundColor: APP_COLORS.white, paddingHorizontal: 12, paddingVertical: 8 },
  filterChipActive: { backgroundColor: APP_COLORS.primary, borderColor: APP_COLORS.primary },
  filterText: { fontFamily: APP_FONTS.semiBold, color: APP_COLORS.textSecondary, fontSize: 11 },
  filterTextActive: { color: APP_COLORS.white },
  list: { gap: APP_SPACING.sm },
  fineCard: { backgroundColor: APP_COLORS.white, borderRadius: APP_RADIUS.card, borderWidth: 1, borderColor: APP_COLORS.border, padding: APP_SPACING.md, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  courseName: { flex: 1, fontFamily: APP_FONTS.bold, fontSize: 14, color: APP_COLORS.inkPrimary },
  statusPill: { borderRadius: APP_RADIUS.pill, paddingHorizontal: 9, paddingVertical: 5 },
  statusText: { fontFamily: APP_FONTS.bold, fontSize: 10 },
  sessionName: { fontFamily: APP_FONTS.regular, color: APP_COLORS.textSecondary, fontSize: 12 },
  cardBottom: { borderTopWidth: 1, borderTopColor: APP_COLORS.border, paddingTop: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  amount: { fontFamily: APP_FONTS.bold, color: APP_COLORS.inkPrimary, fontSize: 16 },
  date: { fontFamily: APP_FONTS.regular, color: APP_COLORS.textMuted, fontSize: 10, marginTop: 3 },
  state: { paddingVertical: 36, alignItems: 'center', gap: 10 },
  stateText: { fontFamily: APP_FONTS.medium, color: APP_COLORS.textSecondary, fontSize: 12 },
  pressed: { opacity: 0.78 },
});

export default FineListScreen;
