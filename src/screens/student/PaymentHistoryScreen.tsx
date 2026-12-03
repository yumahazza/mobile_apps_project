/** Yuma — Riwayat transaksi Praktikan (Sprint 4: S4-Y04). */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { AppHeader } from '@/components/AppHeader';
import { BottomNavigation } from '@/components/BottomNavigation';
import { EmptyState } from '@/components/EmptyState';
import { useApp } from '@/context/AppContext';
import {
  formatPaymentDate,
  formatPaymentRupiah,
  getPaymentStatus,
  listStudentPaymentHistory,
} from '@/services/paymentClientService';
import type { PaymentAttemptRecord, PaymentStatus } from '@/types/payment';
import type { NavigationProp } from '@/navigation/navigationTypes';
import { APP_COLORS, APP_FONTS, APP_RADIUS, APP_SPACING } from '@/constants/theme';

interface Props { navigation: NavigationProp; }
type Filter = 'all' | PaymentStatus;

const META: Record<PaymentStatus, { label: string; color: string; bg: string }> = {
  pending: { label: 'Menunggu', color: APP_COLORS.warning, bg: APP_COLORS.notOpenedSoft },
  success: { label: 'Berhasil', color: APP_COLORS.opened, bg: APP_COLORS.openedSoft },
  failed: { label: 'Gagal', color: APP_COLORS.dangerText, bg: APP_COLORS.dangerSoft },
};

export const PaymentHistoryScreen: React.FC<Props> = ({ navigation }) => {
  const { activeUser } = useApp();
  const [payments, setPayments] = useState<PaymentAttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async (refreshPending = false) => {
    setLoading(true);
    setError(null);
    try {
      let items = await listStudentPaymentHistory();
      if (refreshPending) {
        const pending = items.filter((item) => item.status === 'pending');
        await Promise.allSettled(pending.map((item) => getPaymentStatus(item.id, true)));
        items = await listStudentPaymentHistory();
      }
      setPayments(items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Riwayat pembayaran gagal dimuat.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load(false);
    }, 0);

    return () => clearTimeout(timer);
  }, [activeUser.id, load]);

  const filtered = useMemo(
    () => payments.filter((item) => filter === 'all' || item.status === filter),
    [payments, filter],
  );

  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    void load(true);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <AppHeader title="Riwayat Pembayaran" subtitle={`${payments.length} transaksi tercatat`} onBack={() => navigation.goBack()} onNotificationPress={() => navigation.navigate('Notifications')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <Text style={styles.heading}>Semua transaksi</Text>
          <Pressable onPress={refresh} disabled={refreshing} style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed]}>
            {refreshing ? <ActivityIndicator size="small" color={APP_COLORS.primary} /> : <Ionicons name="refresh-outline" size={17} color={APP_COLORS.primary} />}
            <Text style={styles.refreshText}>Perbarui</Text>
          </Pressable>
        </View>
        <View style={styles.filterRow}>
          {(['all', 'pending', 'success', 'failed'] as const).map((value) => {
            const selected = filter === value;
            const label = value === 'all' ? 'Semua' : META[value].label;
            return <Pressable key={value} onPress={() => setFilter(value)} style={[styles.filterChip, selected && styles.filterChipActive]}><Text style={[styles.filterText, selected && styles.filterTextActive]}>{label}</Text></Pressable>;
          })}
        </View>

        {loading ? (
          <View style={styles.state}><ActivityIndicator size="large" color={APP_COLORS.primary} /><Text style={styles.stateText}>Memuat riwayat transaksi...</Text></View>
        ) : error ? (
          <EmptyState icon="alert-circle-outline" title="Riwayat Gagal Dimuat" description={error} actionTitle="Coba Lagi" onActionPress={() => void load(true)} />
        ) : filtered.length === 0 ? (
          <EmptyState icon="receipt-outline" title="Belum Ada Transaksi" description={filter === 'all' ? 'Transaksi pembayaran akan muncul setelah Anda memulai pembayaran tagihan.' : 'Tidak ada transaksi dengan status ini.'} actionTitle="Lihat Tagihan" onActionPress={() => navigation.navigate('FineList')} />
        ) : (
          <View style={styles.list}>
            {filtered.map((item) => {
              const meta = META[item.status];
              return (
                <Pressable key={item.id} onPress={() => navigation.navigate('FineDetail', { fineId: item.fineId })} style={({ pressed }) => [styles.paymentCard, pressed && styles.pressed]}>
                  <View style={styles.cardTop}>
                    <View style={styles.cardIcon}><Ionicons name="card-outline" size={18} color={APP_COLORS.primary} /></View>
                    <View style={styles.cardTitleBox}><Text style={styles.cardTitle} numberOfLines={1}>{item.courseName || 'Pembayaran Praktikum'}</Text><Text style={styles.cardSub} numberOfLines={1}>{item.className || 'Sesi praktikum'} · {item.laboratoryName || 'Laboratorium'}</Text></View>
                    <View style={[styles.statusPill, { backgroundColor: meta.bg }]}><Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text></View>
                  </View>
                  <View style={styles.cardBottom}>
                    <View><Text style={styles.amount}>{formatPaymentRupiah(item.amount)}</Text><Text style={styles.date}>{formatPaymentDate(item.paidAt || item.createdAt)}</Text></View>
                    <Ionicons name="chevron-forward" size={18} color={APP_COLORS.textMuted} />
                  </View>
                  {item.requiresAction || item.reconciliationRequired ? <Text style={styles.actionNote}>Transaksi memerlukan pemeriksaan lanjutan. Status belum dianggap lunas.</Text> : null}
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
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { fontFamily: APP_FONTS.bold, color: APP_COLORS.inkPrimary, fontSize: 15 },
  refreshButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: APP_RADIUS.pill, backgroundColor: APP_COLORS.softBlue },
  refreshText: { fontFamily: APP_FONTS.semiBold, color: APP_COLORS.primary, fontSize: 11 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  filterChip: { borderRadius: APP_RADIUS.pill, borderWidth: 1, borderColor: APP_COLORS.border, backgroundColor: APP_COLORS.white, paddingHorizontal: 12, paddingVertical: 8 },
  filterChipActive: { backgroundColor: APP_COLORS.primary, borderColor: APP_COLORS.primary },
  filterText: { fontFamily: APP_FONTS.semiBold, color: APP_COLORS.textSecondary, fontSize: 11 },
  filterTextActive: { color: APP_COLORS.white },
  list: { gap: APP_SPACING.sm },
  paymentCard: { backgroundColor: APP_COLORS.white, borderRadius: APP_RADIUS.card, borderWidth: 1, borderColor: APP_COLORS.border, padding: APP_SPACING.md, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  cardIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: APP_COLORS.softBlue, alignItems: 'center', justifyContent: 'center' },
  cardTitleBox: { flex: 1 },
  cardTitle: { fontFamily: APP_FONTS.bold, color: APP_COLORS.inkPrimary, fontSize: 13 },
  cardSub: { fontFamily: APP_FONTS.regular, color: APP_COLORS.textSecondary, fontSize: 10, marginTop: 3 },
  statusPill: { borderRadius: APP_RADIUS.pill, paddingHorizontal: 8, paddingVertical: 5 },
  statusText: { fontFamily: APP_FONTS.bold, fontSize: 9 },
  cardBottom: { borderTopWidth: 1, borderTopColor: APP_COLORS.border, paddingTop: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  amount: { fontFamily: APP_FONTS.bold, color: APP_COLORS.inkPrimary, fontSize: 15 },
  date: { fontFamily: APP_FONTS.regular, color: APP_COLORS.textMuted, fontSize: 10, marginTop: 3 },
  actionNote: { fontFamily: APP_FONTS.medium, color: APP_COLORS.warning, fontSize: 10, lineHeight: 15 },
  state: { paddingVertical: 36, alignItems: 'center', gap: 10 },
  stateText: { fontFamily: APP_FONTS.medium, color: APP_COLORS.textSecondary, fontSize: 12 },
  pressed: { opacity: 0.78 },
});

export default PaymentHistoryScreen;
