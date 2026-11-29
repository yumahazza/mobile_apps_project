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
  APP_FONTS,
  APP_RADIUS,
  APP_SHADOWS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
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
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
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
            color={colors.textSecondary}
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
            <ActivityIndicator size="large" color={colors.primary} />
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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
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
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    filterChipText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.textSecondary,
    },
    filterChipTextActive: {
      color: colors.white,
    },
    banner: {
      borderRadius: APP_RADIUS.md,
      borderWidth: 1,
      padding: APP_SPACING.md,
    },
    bannerSuccess: {
      backgroundColor: colors.openedSoft,
      borderColor: colors.openedBorder,
    },
    bannerError: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.dangerBorder,
    },
    bannerInfo: {
      backgroundColor: colors.infoSoft,
      borderColor: colors.infoBorder,
    },
    bannerText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      lineHeight: 19,
    },
    bannerSuccessText: {
      color: colors.opened,
    },
    bannerErrorText: {
      color: colors.dangerText,
    },
    bannerInfoText: {
      color: colors.info,
    },
    stateBox: {
      paddingVertical: APP_SPACING.xl,
      alignItems: 'center',
      gap: APP_SPACING.sm,
    },
    loadingText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.textSecondary,
    },
    listColumn: {
      gap: APP_SPACING.md,
    },
    paymentCard: {
      backgroundColor: colors.surface,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.lg,
      gap: APP_SPACING.xs,
    },
    paymentCardTint: {
      backgroundColor: colors.surfaceSubtle,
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
      color: colors.inkPrimary,
      lineHeight: 20,
    },
    orderIdText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textMuted,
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
      color: colors.textSecondary,
    },
    hintText: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    cardFooter: {
      marginTop: 6,
      paddingTop: APP_SPACING.sm,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
      flexWrap: 'wrap',
    },
    amountCaption: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textMuted,
    },
    amountValue: {
      fontFamily: APP_FONTS.bold,
      fontSize: 16,
      color: colors.inkPrimary,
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
      backgroundColor: colors.primary,
    },
    primaryChipBtnText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.white,
    },
    secondaryChipBtn: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: APP_RADIUS.sm,
      backgroundColor: colors.softBlue,
    },
    secondaryChipBtnText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.primary,
    },
  });
