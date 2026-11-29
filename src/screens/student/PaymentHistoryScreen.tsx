/**
 * Yuma — PaymentHistoryScreen (Sprint 4 — S4-Y04)
 * Riwayat transaksi pembayaran Midtrans Sandbox untuk Praktikan.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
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
import { useStudentPayments } from '@/hooks/useStudentPayments';
import type { NavigationProp } from '@/navigation/navigationTypes';
import { openMidtransCheckoutUrl } from '@/services/paymentClientService';
import {
  filterPaymentsByStatus,
  formatIdrCurrency,
  getPaymentStatusMeta,
  type PaymentFilterOption,
  type StudentPaymentAttemptItem,
} from '@/services/paymentUiCore';

interface PaymentHistoryScreenProps {
  navigation: NavigationProp;
}

const FILTER_OPTIONS: readonly { key: PaymentFilterOption; label: string }[] = [
  { key: 'ALL', label: 'Semua' },
  { key: 'pending', label: 'Menunggu' },
  { key: 'success', label: 'Berhasil' },
  { key: 'failed', label: 'Gagal' },
];

export const PaymentHistoryScreen: React.FC<PaymentHistoryScreenProps> = ({
  navigation,
}) => {
  const { activeUser } = useApp();
  const {
    payments,
    loading,
    error,
    refreshingPaymentId,
    refreshPaymentStatus,
  } = useStudentPayments(activeUser.id);

  const [selectedFilter, setSelectedFilter] =
    useState<PaymentFilterOption>('ALL');
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);

  const pendingReturnPaymentIdRef = useRef<string | null>(null);

  const filteredPayments = useMemo(
    () => filterPaymentsByStatus(payments, selectedFilter),
    [payments, selectedFilter],
  );

  const handleRefreshAttempt = useCallback(
    async (paymentId: string, silentIfPending = false) => {
      try {
        const res = await refreshPaymentStatus(paymentId, true);
        if (res.status === 'success') {
          setStatusBanner({
            tone: 'success',
            message: `Pembayaran ${res.orderId} telah terkonfirmasi berhasil.`,
          });
        } else if (res.status === 'failed') {
          setStatusBanner({
            tone: 'error',
            message: `Transaksi ${res.orderId} gagal atau kedaluwarsa. Anda dapat membayar ulang dari Detail Tagihan.`,
          });
        } else if (!silentIfPending) {
          setStatusBanner({
            tone: 'info',
            message: `Transaksi ${res.orderId} masih menunggu penyelesaian di Midtrans Sandbox.`,
          });
        }
      } catch (err) {
        if (!silentIfPending) {
          setStatusBanner({
            tone: 'error',
            message:
              err instanceof Error
                ? err.message
                : 'Gagal memeriksa status transaksi.',
          });
        }
      }
    },
    [refreshPaymentStatus],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && pendingReturnPaymentIdRef.current) {
        const paymentIdToSync = pendingReturnPaymentIdRef.current;
        pendingReturnPaymentIdRef.current = null;
        void handleRefreshAttempt(paymentIdToSync, true);
      }
    });

    return () => {
      subscription.remove();
    };
  }, [handleRefreshAttempt]);

  const handleContinuePayment = useCallback(
    async (item: StudentPaymentAttemptItem) => {
      if (!item.redirectUrl) return;
      setStatusBanner(null);
      try {
        pendingReturnPaymentIdRef.current = item.id;
        await openMidtransCheckoutUrl(item.redirectUrl);
        if (pendingReturnPaymentIdRef.current) {
          const syncId = pendingReturnPaymentIdRef.current;
          pendingReturnPaymentIdRef.current = null;
          await handleRefreshAttempt(syncId, true);
        }
      } catch (err) {
        pendingReturnPaymentIdRef.current = null;
        setStatusBanner({
          tone: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Gagal membuka halaman pembayaran Midtrans.',
        });
      }
    },
    [handleRefreshAttempt],
  );

  const renderPaymentCard = (item: StudentPaymentAttemptItem, index: number) => {
    const meta = getPaymentStatusMeta(item.status, item.gatewayStatus);
    const isRefreshing = refreshingPaymentId === item.id;

    return (
      <View
        key={item.id}
        style={[
          styles.paymentCard,
          index % 2 === 1 && styles.paymentCardTint,
          APP_SHADOWS.card,
        ]}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.cardTitleBlock}>
            <Text style={styles.courseTitle} numberOfLines={2}>
              {item.courseName || 'Pembayaran Denda Praktikum'}
            </Text>
            <Text style={styles.orderIdText} numberOfLines={1}>
              Order: {item.orderId || item.id}
            </Text>
          </View>
          <PaymentToneBadge label={meta.label} tone={meta.tone} />
        </View>

        <View style={styles.metaRow}>
          <Ionicons
            name="calendar-outline"
            size={14}
            color={APP_COLORS.textSecondary}
          />
          <Text style={styles.metaText}>
            {item.paidAt || item.createdAt || '-'}
            {item.gatewayStatus ? ` · Status Midtrans: ${item.gatewayStatus}` : ''}
          </Text>
        </View>

        <Text style={styles.hintText}>{meta.hint}</Text>

        <View style={styles.cardFooter}>
          <View>
            <Text style={styles.amountCaption}>Nominal</Text>
            <Text style={styles.amountValue}>
              {formatIdrCurrency(item.amount)}
            </Text>
          </View>

          <View style={styles.actionsRow}>
            {item.status === 'pending' && item.redirectUrl ? (
              <Pressable
                onPress={() => void handleContinuePayment(item)}
                style={styles.primaryChipBtn}
              >
                <Text style={styles.primaryChipBtnText}>Lanjutkan</Text>
              </Pressable>
            ) : null}

            {item.status === 'pending' ? (
              <Pressable
                onPress={() => void handleRefreshAttempt(item.id, false)}
                disabled={isRefreshing}
                style={styles.secondaryChipBtn}
              >
                <Text style={styles.secondaryChipBtnText}>
                  {isRefreshing ? 'Memeriksa...' : 'Cek Status'}
                </Text>
              </Pressable>
            ) : null}

            {item.fineId ? (
              <Pressable
                onPress={() =>
                  navigation.navigate('FineDetail', { fineId: item.fineId })
                }
                style={styles.secondaryChipBtn}
              >
                <Text style={styles.secondaryChipBtnText}>Detail</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  return (
    <ResponsiveContainer>
      <AppHeader
        title="Riwayat Pembayaran"
        subtitle="Transaksi Midtrans Sandbox"
        onBack={() => navigation.goBack()}
        onNotificationPress={() => navigation.navigate('Notifications')}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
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

        {statusBanner ? (
          <View
            style={[
              styles.banner,
              statusBanner.tone === 'success'
                ? styles.bannerSuccess
                : statusBanner.tone === 'error'
                  ? styles.bannerError
                  : styles.bannerInfo,
            ]}
          >
            <Text
              style={[
                styles.bannerText,
                statusBanner.tone === 'success'
                  ? styles.bannerSuccessText
                  : statusBanner.tone === 'error'
                    ? styles.bannerErrorText
                    : styles.bannerInfoText,
              ]}
            >
              {statusBanner.message}
            </Text>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="large" color={APP_COLORS.primary} />
            <Text style={styles.loadingText}>Memuat riwayat pembayaran...</Text>
          </View>
        ) : error ? (
          <View style={[styles.banner, styles.bannerError]}>
            <Text style={styles.bannerErrorText}>{error}</Text>
          </View>
        ) : filteredPayments.length === 0 ? (
          <View style={styles.stateBox}>
            <EmptyState
              icon="receipt-outline"
              title={
                selectedFilter === 'ALL'
                  ? 'Belum Ada Riwayat Pembayaran'
                  : 'Tidak Ada Transaksi pada Filter Ini'
              }
              description={
                selectedFilter === 'ALL'
                  ? 'Transaksi pembayaran denda melalui Midtrans Sandbox akan tercatat di sini.'
                  : 'Pilih filter lain atau periksa daftar tagihan denda.'
              }
              actionTitle={
                selectedFilter === 'ALL' ? 'Lihat Tagihan Denda' : 'Tampilkan Semua'
              }
              onActionPress={() =>
                selectedFilter === 'ALL'
                  ? navigation.navigate('FineList')
                  : setSelectedFilter('ALL')
              }
            />
          </View>
        ) : (
          <View style={styles.listColumn}>
            {filteredPayments.map((item, idx) => renderPaymentCard(item, idx))}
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
  banner: {
    borderRadius: APP_RADIUS.md,
    borderWidth: 1,
    padding: APP_SPACING.md,
  },
  bannerSuccess: {
    backgroundColor: APP_COLORS.openedSoft,
    borderColor: APP_COLORS.openedBorder,
  },
  bannerError: {
    backgroundColor: APP_COLORS.dangerSoft,
    borderColor: APP_COLORS.dangerBorder,
  },
  bannerInfo: {
    backgroundColor: APP_COLORS.infoSoft,
    borderColor: APP_COLORS.infoBorder,
  },
  bannerText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 13,
    lineHeight: 19,
  },
  bannerSuccessText: {
    color: APP_COLORS.opened,
  },
  bannerErrorText: {
    color: APP_COLORS.dangerText,
  },
  bannerInfoText: {
    color: APP_COLORS.info,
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
  listColumn: {
    gap: APP_SPACING.md,
  },
  paymentCard: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: APP_RADIUS.card,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    padding: APP_SPACING.lg,
    gap: APP_SPACING.xs,
  },
  paymentCardTint: {
    backgroundColor: APP_COLORS.surfaceSubtle,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
  },
  cardTitleBlock: {
    flex: 1,
    gap: 2,
  },
  courseTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
    color: APP_COLORS.inkPrimary,
    lineHeight: 20,
  },
  orderIdText: {
    fontFamily: APP_FONTS.medium,
    fontSize: 11,
    color: APP_COLORS.textMuted,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  metaText: {
    flex: 1,
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    color: APP_COLORS.textSecondary,
  },
  hintText: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    lineHeight: 17,
    color: APP_COLORS.textSecondary,
  },
  cardFooter: {
    marginTop: 6,
    paddingTop: APP_SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: APP_COLORS.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: APP_SPACING.sm,
    flexWrap: 'wrap',
  },
  amountCaption: {
    fontFamily: APP_FONTS.medium,
    fontSize: 11,
    color: APP_COLORS.textMuted,
  },
  amountValue: {
    fontFamily: APP_FONTS.bold,
    fontSize: 16,
    color: APP_COLORS.inkPrimary,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  primaryChipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: APP_RADIUS.sm,
    backgroundColor: APP_COLORS.primary,
  },
  primaryChipBtnText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 12,
    color: APP_COLORS.white,
  },
  secondaryChipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: APP_RADIUS.sm,
    backgroundColor: APP_COLORS.softBlue,
  },
  secondaryChipBtnText: {
    fontFamily: APP_FONTS.semiBold,
    fontSize: 12,
    color: APP_COLORS.primary,
  },
});
