import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader } from '@/components/AppHeader';
import { EmptyState } from '@/components/EmptyState';
import { ResponsiveContainer } from '@/components/ResponsiveContainer';
import type { NavigationProp } from '@/navigation/navigationTypes';
import { useApp } from '@/context/AppContext';
import { getAslabDashboard, type AslabDashboardData } from '@/services/laboratoryMembershipService';
import { APP_COLORS, APP_FONTS, APP_RADIUS, APP_SPACING } from '@/constants/theme';

interface Props { navigation: NavigationProp }
type Period = 'day' | 'week' | 'month';
const rupiah = (value: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0);
const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const AslabFinanceScreen: React.FC<Props> = ({ navigation }) => {
  const { activeUser } = useApp();
  const courseIds = useMemo(() => Array.isArray(activeUser.courseIds) ? [...new Set(activeUser.courseIds.filter(Boolean))] : [], [activeUser.courseIds]);
  const initialCourseId = String(navigation.params?.courseId ?? 'all').trim() || 'all';
  const [courseId, setCourseId] = useState(initialCourseId);
  const [period, setPeriod] = useState<Period>('month');
  const [date] = useState(todayKey);
  const [data, setData] = useState<AslabDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (courseIds.length === 0) {
      setData(null);
      setError('Akun Aslab belum memiliki cakupan mata praktikum.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await getAslabDashboard({ courseId, period, date });
      if (requestId !== requestIdRef.current) return;
      setData(result);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Gagal memuat riwayat keuangan.');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [courseId, courseIds.length, date, period]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);

    return () => {
      clearTimeout(timer);
      requestIdRef.current += 1;
    };
  }, [load]);

  const payments = data?.finance.payments ?? [];
  const periodLabel = period === 'day' ? 'Hari Ini' : period === 'week' ? 'Minggu Ini' : 'Bulan Ini';

  return (
    <ResponsiveContainer>
      <AppHeader title="Riwayat Keuangan" subtitle="Ringkasan denda dan pembayaran praktikum" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionLabel}>Cakupan Mata Praktikum</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Pressable onPress={() => setCourseId('all')} style={[styles.chip, courseId === 'all' && styles.chipActive]}>
            <Text style={[styles.chipText, courseId === 'all' && styles.chipTextActive]}>Semua Praktikum</Text>
          </Pressable>
          {courseIds.map((id) => (
            <Pressable key={id} onPress={() => setCourseId(id)} style={[styles.chip, courseId === id && styles.chipActive]}>
              <Text style={[styles.chipText, courseId === id && styles.chipTextActive]}>{id}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={styles.sectionLabel}>Periode</Text>
        <View style={styles.periodRow}>
          {(['day', 'week', 'month'] as const).map((item) => {
            const selected = period === item;
            const label = item === 'day' ? 'Hari' : item === 'week' ? 'Minggu' : 'Bulan';
            return <Pressable key={item} onPress={() => setPeriod(item)} style={[styles.periodButton, selected && styles.periodButtonActive]}><Text style={[styles.periodText, selected && styles.periodTextActive]}>{label}</Text></Pressable>;
          })}
        </View>

        {loading ? <View style={styles.loading}><ActivityIndicator color={APP_COLORS.primary} /><Text style={styles.muted}>Memuat data keuangan...</Text></View> : error ? (
          <EmptyState icon="alert-circle-outline" title="Riwayat keuangan gagal dimuat" description={error} actionTitle="Coba Lagi" onActionPress={() => void load()} />
        ) : data ? (
          <>
            <Text style={styles.periodLabel}>{periodLabel} · {courseId === 'all' ? 'Semua course' : courseId}</Text>
            <View style={styles.summaryGrid}>
              <View style={styles.summaryCard}><Text style={styles.summaryLabel}>Total Dibayar</Text><Text style={styles.summaryValue}>{rupiah(data.finance.paidTotal)}</Text><Text style={styles.summaryMeta}>{data.finance.paidCount} transaksi lunas</Text></View>
              <View style={styles.summaryCard}><Text style={styles.summaryLabel}>Belum Dibayar</Text><Text style={styles.summaryValue}>{rupiah(data.finance.outstandingTotal)}</Text><Text style={styles.summaryMeta}>{data.finance.unpaidCount} tagihan</Text></View>
            </View>
            <View style={styles.listHeader}><Text style={styles.sectionTitle}>Riwayat Tagihan & Pembayaran</Text><Text style={styles.count}>{payments.length} data</Text></View>
            {payments.length === 0 ? <EmptyState icon="receipt-outline" title="Belum ada transaksi" description="Belum ada pembayaran atau tagihan pada periode yang dipilih." /> : payments.map((payment) => {
              const paid = payment.status === 'paid';
              const waived = payment.status === 'waived';
              return (
                <View key={payment.id} style={styles.paymentCard}>
                  <View style={styles.paymentTop}>
                    <View style={styles.paymentIcon}><Ionicons name={paid ? 'checkmark-circle-outline' : waived ? 'remove-circle-outline' : 'time-outline'} size={20} color={paid ? APP_COLORS.success : waived ? APP_COLORS.textSecondary : APP_COLORS.warning} /></View>
                    <View style={styles.paymentMain}><Text style={styles.studentName}>{payment.studentName || 'Praktikan'}</Text><Text style={styles.paymentMeta}>{payment.sessionName || 'Sesi praktikum'} · {payment.laboratoryName || 'Laboratorium'}</Text></View>
                    <Text style={styles.amount}>{rupiah(payment.amount)}</Text>
                  </View>
                  <View style={styles.paymentBottom}><Text style={styles.paymentDate}>{payment.paidAt || payment.createdAt || 'Waktu tidak tersedia'}</Text><Text style={[styles.status, paid ? styles.statusPaid : waived ? styles.statusWaived : styles.statusPending]}>{paid ? 'Lunas' : waived ? 'Dibebaskan' : 'Belum dibayar'}</Text></View>
                </View>
              );
            })}
            <Text style={styles.note}>Daftar menampilkan hingga 100 tagihan terbaru pada cakupan/periode terpilih. Status lunas hanya berasal dari verifikasi backend; pembayaran tidak mengubah catatan kehadiran Praktikan.</Text>
          </>
        ) : null}
      </ScrollView>
    </ResponsiveContainer>
  );
};

const styles = StyleSheet.create({
  content: { padding: APP_SPACING.lg, gap: APP_SPACING.md, paddingBottom: 36 },
  sectionLabel: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.semiBold, fontSize: 12 },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: APP_COLORS.white },
  chipActive: { backgroundColor: APP_COLORS.primary, borderColor: APP_COLORS.primary },
  chipText: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.medium, fontSize: 12 },
  chipTextActive: { color: APP_COLORS.white },
  periodRow: { flexDirection: 'row', gap: 8 },
  periodButton: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: APP_RADIUS.md, backgroundColor: APP_COLORS.white, borderWidth: 1, borderColor: APP_COLORS.border },
  periodButtonActive: { backgroundColor: APP_COLORS.primary, borderColor: APP_COLORS.primary },
  periodText: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.semiBold, fontSize: 12 },
  periodTextActive: { color: APP_COLORS.white },
  loading: { padding: 28, alignItems: 'center', gap: 8 },
  muted: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 12 },
  periodLabel: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.medium, fontSize: 11 },
  summaryGrid: { flexDirection: 'row', gap: 10 },
  summaryCard: { flex: 1, padding: APP_SPACING.md, borderRadius: APP_RADIUS.lg, backgroundColor: APP_COLORS.white, borderWidth: 1, borderColor: APP_COLORS.border, gap: 6 },
  summaryLabel: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.medium, fontSize: 11 },
  summaryValue: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.bold, fontSize: 17 },
  summaryMeta: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 10 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.bold, fontSize: 16 },
  count: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.medium, fontSize: 11 },
  paymentCard: { padding: APP_SPACING.md, borderRadius: APP_RADIUS.lg, backgroundColor: APP_COLORS.white, borderWidth: 1, borderColor: APP_COLORS.border, gap: 10 },
  paymentTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  paymentIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: APP_COLORS.neutral100, alignItems: 'center', justifyContent: 'center' },
  paymentMain: { flex: 1, gap: 3 },
  studentName: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.semiBold, fontSize: 13 },
  paymentMeta: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 10 },
  amount: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.bold, fontSize: 12 },
  paymentBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  paymentDate: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 10, flex: 1 },
  status: { fontFamily: APP_FONTS.semiBold, fontSize: 10 },
  statusPaid: { color: APP_COLORS.success },
  statusWaived: { color: APP_COLORS.textSecondary },
  statusPending: { color: APP_COLORS.warning },
  note: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 11, lineHeight: 16 },
});

export default AslabFinanceScreen;
