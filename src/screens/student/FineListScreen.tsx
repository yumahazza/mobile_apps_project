/**
 * Yuma — FineListScreen (Sprint 4 — S4-Y03)
 * Daftar tagihan denda keterlambatan presensi untuk Praktikan.
 */
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader } from '@/components/AppHeader';
import { EmptyState } from '@/components/EmptyState';
import { PaymentToneBadge } from '@/components/PaymentToneBadge';
import { ResponsiveContainer } from '@/components/ResponsiveContainer';
import {
  APP_COLORS,
  APP_FONTS,
  APP_RADIUS,
  APP_SHADOWS,
  APP_SPACING,
} from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { useStudentFines } from '@/hooks/useStudentFines';
import type { NavigationProp } from '@/navigation/navigationTypes';
import {
  filterFinesByStatus,
  formatIdrCurrency,
  getFineStatusMeta,
  type FineFilterOption,
  type StudentFineItem,
} from '@/services/paymentUiCore';

interface FineListScreenProps {
  navigation: NavigationProp;
}

const FILTER_OPTIONS: readonly { key: FineFilterOption; label: string }[] = [
  { key: 'ALL', label: 'Semua' },
  { key: 'unpaid', label: 'Belum Bayar' },
  { key: 'paid', label: 'Lunas' },
  { key: 'waived', label: 'Dibebaskan' },
];

export const FineListScreen: React.FC<FineListScreenProps> = ({
  navigation,
}) => {
  const { activeUser } = useApp();
  const { fines, summary, loading, error } = useStudentFines(activeUser.id);
  const [selectedFilter, setSelectedFilter] = useState<FineFilterOption>('ALL');

  const filteredFines = useMemo(
    () => filterFinesByStatus(fines, selectedFilter),
    [fines, selectedFilter],
  );

  const renderSummaryCard = () => (
    <View style={[styles.summaryCard, APP_SHADOWS.card]}>
      <View style={styles.summaryTopRow}>
        <View style={styles.summaryLabelPill}>
          <Text style={styles.summaryLabelText}>TAGIHAN AKTIF</Text>
        </View>
        <Pressable
          onPress={() => navigation.navigate('PaymentHistory')}
          accessibilityRole="button"
          accessibilityLabel="Buka riwayat pembayaran"
          style={({ pressed }) => [
            styles.historyShortcut,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="receipt-outline"
            size={14}
            color={APP_COLORS.durantaYellow}
          />
          <Text style={styles.historyShortcutText}>Riwayat Bayar</Text>
        </Pressable>
      </View>

      <Text style={styles.summaryAmount}>
        {formatIdrCurrency(summary.totalUnpaidAmount)}
      </Text>
      <Text style={styles.summarySub}>
        {summary.unpaidCount > 0
          ? `${summary.unpaidCount} tagihan menunggu pembayaran · ${summary.paidCount} lunas`
          : summary.totalCount > 0
            ? `Semua tagihan selesai (${summary.paidCount} lunas, ${summary.waivedCount} dibebaskan)`
            : 'Tidak ada tagihan denda keterlambatan saat ini.'}
      </Text>
    </View>
  );

  const renderFineCard = (item: StudentFineItem, index: number) => {
    const statusMeta = getFineStatusMeta(item.status);
    const hasPendingAttempt = Boolean(item.activePaymentId && item.status === 'unpaid');
    const ctaLabel =
      item.status === 'unpaid'
        ? hasPendingAttempt
          ? 'Lanjutkan Bayar'
          : 'Bayar Sekarang'
        : 'Lihat Detail';

    return (
      <Pressable
        key={item.id}
        onPress={() => navigation.navigate('FineDetail', { fineId: item.id })}
        accessibilityRole="button"
        accessibilityLabel={`Buka detail tagihan ${item.courseName || item.id}`}
        style={({ pressed }) => [
          styles.fineCard,
          index % 2 === 1 && styles.fineCardTint,
          APP_SHADOWS.card,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleBlock}>
            <Text style={styles.courseName} numberOfLines={2}>
              {item.courseName || 'Praktikum Laboratorium'}
            </Text>
            <Text style={styles.metaText} numberOfLines={1}>
              {[item.className, item.laboratoryName].filter(Boolean).join(' · ') ||
                `Lab ${item.laboratoryId || '-'}`}
            </Text>
          </View>
          <PaymentToneBadge label={statusMeta.label} tone={statusMeta.tone} />
        </View>

        <View style={styles.infoRow}>
          <Ionicons
            name="calendar-outline"
            size={14}
            color={APP_COLORS.textSecondary}
          />
          <Text style={styles.infoText}>
            {[item.sessionDate, item.sessionTime].filter(Boolean).join(' · ') ||
              item.createdAtLabel ||
              'Jadwal praktikum'}
          </Text>
        </View>

        {item.lateMinutes !== null ? (
          <View style={styles.infoRow}>
            <Ionicons
              name="time-outline"
              size={14}
              color={APP_COLORS.notOpened}
            />
            <Text style={styles.lateInfoText}>
              Terlambat {item.lateMinutes} menit
              {item.gracePeriodMinutes !== null
                ? ` (Toleransi ${item.gracePeriodMinutes} menit)`
                : ''}
            </Text>
          </View>
        ) : null}

        <View style={styles.cardFooter}>
          <View>
            <Text style={styles.amountCaption}>Nominal Denda</Text>
            <Text style={styles.amountText}>
              {formatIdrCurrency(item.amount)}
            </Text>
          </View>

          <View
            style={[
              styles.ctaPill,
              item.status === 'unpaid' ? styles.ctaPillPrimary : styles.ctaPillMuted,
            ]}
          >
            <Text
              style={[
                styles.ctaPillText,
                item.status === 'unpaid'
                  ? styles.ctaPillTextPrimary
                  : styles.ctaPillTextMuted,
              ]}
            >
              {ctaLabel}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={14}
              color={
                item.status === 'unpaid'
                  ? APP_COLORS.white
                  : APP_COLORS.inkPrimary
              }
            />
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <ResponsiveContainer>
      <AppHeader
        title="Tagihan Denda"
        subtitle={`${activeUser.name} · NIM ${activeUser.nim || '-'}`}
        onBack={() => navigation.goBack()}
        onNotificationPress={() => navigation.navigate('Notifications')}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {renderSummaryCard()}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_OPTIONS.map((option) => {
            const active = selectedFilter === option.key;
            return (
              <Pressable
                key={option.key}
                onPress={() => setSelectedFilter(option.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="large" color={APP_COLORS.primary} />
            <Text style={styles.loadingText}>Memuat daftar tagihan...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <View style={styles.errorHeader}>
              <Ionicons
                name="alert-circle-outline"
                size={20}
                color={APP_COLORS.dangerText}
              />
              <Text style={styles.errorTitle}>Tidak Dapat Memuat Tagihan</Text>
            </View>
            <Text style={styles.errorBody}>{error}</Text>
          </View>
        ) : filteredFines.length === 0 ? (
          <View style={styles.stateBox}>
            <EmptyState
              icon="checkmark-circle-outline"
              iconColor={APP_COLORS.opened}
              iconBgColor={APP_COLORS.openedSoft}
              title={
                selectedFilter === 'ALL'
                  ? 'Belum Ada Tagihan Denda'
                  : 'Tidak Ada Tagihan pada Filter Ini'
              }
              description={
                selectedFilter === 'ALL'
                  ? 'Presensi tepat waktu membebaskan kamu dari denda keterlambatan.'
                  : 'Coba pilih filter status lainnya atau cek riwayat pembayaran.'
              }
              actionTitle={
                selectedFilter === 'ALL' ? 'Lihat Riwayat Pembayaran' : 'Tampilkan Semua'
              }
              onActionPress={() =>
                selectedFilter === 'ALL'
                  ? navigation.navigate('PaymentHistory')
                  : setSelectedFilter('ALL')
              }
            />
          </View>
        ) : (
          <View style={styles.listColumn}>
            {filteredFines.map((item, idx) => renderFineCard(item, idx))}
          </View>
        )}
      </ScrollView>
    </ResponsiveContainer>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: APP_SPACING.lg,
    paddingTop: APP_SPACING.md,
    paddingBottom: APP_SPACING.xxxl,
    gap: APP_SPACING.md,
  },
  summaryCard: {
    backgroundColor: APP_COLORS.tetsuKon,
    borderRadius: APP_RADIUS.hero,
    padding: APP_SPACING.lg,
    gap: APP_SPACING.xs,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
  },
  summaryLabelPill: {
    backgroundColor: APP_COLORS.heroSurfaceSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: APP_RADIUS.pill,
  },
  summaryLabelText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 10,
    letterSpacing: 0.6,
    color: APP_COLORS.durantaYellow,
  },
  historyShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: APP_RADIUS.pill,
    borderWidth: 1,
    borderColor: APP_COLORS.heroBorderSoft,
    backgroundColor: APP_COLORS.heroSurfaceSoft,
  },
  historyShortcutText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 11,
    color: APP_COLORS.white,
  },
  summaryAmount: {
    fontFamily: APP_FONTS.bold,
    fontSize: 26,
    color: APP_COLORS.white,
    marginTop: 4,
  },
  summarySub: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    lineHeight: 18,
    color: APP_COLORS.heroTextMuted,
  },
  filterRow: {
    gap: APP_SPACING.sm,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: APP_RADIUS.pill,
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  filterChipActive: {
    backgroundColor: APP_COLORS.primary,
    borderColor: APP_COLORS.primary,
  },
  filterChipText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
  },
  filterChipTextActive: {
    color: APP_COLORS.white,
  },
  listColumn: {
    gap: APP_SPACING.md,
  },
  fineCard: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: APP_RADIUS.card,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    padding: APP_SPACING.lg,
    gap: APP_SPACING.sm,
  },
  fineCardTint: {
    backgroundColor: APP_COLORS.surfaceSubtle,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
  },
  cardTitleBlock: {
    flex: 1,
    gap: 2,
  },
  courseName: {
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
    color: APP_COLORS.inkPrimary,
    lineHeight: 20,
  },
  metaText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoText: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
  },
  lateInfoText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 12,
    color: APP_COLORS.notOpened,
  },
  cardFooter: {
    marginTop: 4,
    paddingTop: APP_SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: APP_COLORS.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
  },
  amountCaption: {
    fontFamily: APP_FONTS.medium,
    fontSize: 11,
    color: APP_COLORS.textMuted,
  },
  amountText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 16,
    color: APP_COLORS.inkPrimary,
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: APP_RADIUS.md,
  },
  ctaPillPrimary: {
    backgroundColor: APP_COLORS.primary,
  },
  ctaPillMuted: {
    backgroundColor: APP_COLORS.softBlue,
  },
  ctaPillText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 12,
  },
  ctaPillTextPrimary: {
    color: APP_COLORS.white,
  },
  ctaPillTextMuted: {
    color: APP_COLORS.inkPrimary,
  },
  stateBox: {
    paddingVertical: APP_SPACING.xl,
    alignItems: 'center',
    gap: APP_SPACING.sm,
  },
  loadingText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 13,
    color: APP_COLORS.textSecondary,
  },
  errorCard: {
    backgroundColor: APP_COLORS.dangerSoft,
    borderRadius: APP_RADIUS.card,
    borderWidth: 1,
    borderColor: APP_COLORS.dangerBorder,
    padding: APP_SPACING.lg,
    gap: APP_SPACING.xs,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
    color: APP_COLORS.dangerText,
  },
  errorBody: {
    fontFamily: APP_FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: APP_COLORS.dangerText,
  },
  pressed: {
    opacity: 0.85,
  },
});
