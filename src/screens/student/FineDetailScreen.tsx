<<<<<<< HEAD
/**
 * Yuma — FineDetailScreen (Sprint 4 — S4-Y03)
 * Rincian tagihan denda, aksi checkout Midtrans Snap Sandbox, dan pengecekan status pembayaran.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
=======
/** Yuma — Detail tagihan dan checkout Midtrans Sandbox (Sprint 4: S4-Y03). */
import React, { useEffect, useRef, useState } from 'react';
>>>>>>> a52c0cc82fd07484f9e4625f67133d7bbb5f8f68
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
import { CustomButton } from '@/components/CustomButton';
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
import { useStudentFineDetail } from '@/hooks/useStudentFines';
import { useStudentPayments } from '@/hooks/useStudentPayments';
import type { NavigationProp } from '@/navigation/navigationTypes';
import {
  createPaymentAttempt,
  openMidtransCheckoutUrl,
} from '@/services/paymentClientService';
import {
  buildFinePaymentIdempotencyKey,
  deriveFinePrimaryAction,
  formatIdrCurrency,
  getFineStatusMeta,
  getPaymentStatusMeta,
  type StudentPaymentAttemptItem,
} from '@/services/paymentUiCore';

interface FineDetailScreenProps {
  navigation: NavigationProp;
}

interface FeedbackBannerState {
  tone: 'info' | 'success' | 'error';
  message: string;
}

export const FineDetailScreen: React.FC<FineDetailScreenProps> = ({
  navigation,
}) => {
  const { activeUser } = useApp();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const fineId = String(navigation.params?.fineId ?? '').trim();
<<<<<<< HEAD

  const {
    fine,
    loading: fineLoading,
    error: fineError,
  } = useStudentFineDetail(fineId, activeUser.id);
  const {
    payments,
    refreshingPaymentId,
    refreshPaymentStatus,
  } = useStudentPayments(activeUser.id);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBannerState | null>(null);

  const idempotencyKeyRef = useRef<{ fineId: string; key: string } | null>(null);
  const pendingCheckoutPaymentIdRef = useRef<string | null>(null);

  const relatedPayments = useMemo(
    () => payments.filter((item) => item.fineId === fineId),
    [fineId, payments],
  );

  const actionState = useMemo(
    () => (fine ? deriveFinePrimaryAction(fine, relatedPayments) : null),
    [fine, relatedPayments],
  );

  const latestPaymentIdToCheck =
    actionState?.activePayment?.id ??
    fine?.activePaymentId ??
    relatedPayments[0]?.id ??
    null;

  const getOrCreateIdempotencyKey = useCallback((targetFineId: string) => {
    if (
      idempotencyKeyRef.current &&
      idempotencyKeyRef.current.fineId === targetFineId
    ) {
      return idempotencyKeyRef.current.key;
    }
    const nextKey = buildFinePaymentIdempotencyKey(targetFineId);
    idempotencyKeyRef.current = { fineId: targetFineId, key: nextKey };
    return nextKey;
  }, []);

  const handleCheckPaymentStatus = useCallback(
    async (targetPaymentId: string, silentIfUnchanged = false) => {
      if (!targetPaymentId) return;
      try {
        const res = await refreshPaymentStatus(targetPaymentId, true);
        if (res.status === 'success' || res.fineStatus === 'paid') {
          idempotencyKeyRef.current = null;
          setFeedback({
            tone: 'success',
            message:
              'Pembayaran terverifikasi lunas oleh Midtrans Sandbox. Status tagihan telah diperbarui.',
          });
        } else if (res.status === 'failed') {
          idempotencyKeyRef.current = null;
          setFeedback({
            tone: 'error',
            message:
              'Transaksi sebelumnya gagal atau kedaluwarsa. Anda dapat menekan "Bayar Ulang".',
          });
        } else if (!silentIfUnchanged) {
          setFeedback({
            tone: 'info',
            message:
              'Transaksi masih berstatus menunggu pembayaran di Midtrans Sandbox.',
          });
        }
      } catch (err) {
        if (!silentIfUnchanged) {
          setFeedback({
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
      if (nextState === 'active' && pendingCheckoutPaymentIdRef.current) {
        const paymentIdToSync = pendingCheckoutPaymentIdRef.current;
        pendingCheckoutPaymentIdRef.current = null;
        void handleCheckPaymentStatus(paymentIdToSync, true);
      }
    });
=======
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
>>>>>>> a52c0cc82fd07484f9e4625f67133d7bbb5f8f68

    return () => {
      subscription.remove();
    };
  }, [handleCheckPaymentStatus]);

  const handlePayPress = useCallback(async () => {
    if (!fine || submitting) return;

    setSubmitting(true);
    setFeedback(null);

<<<<<<< HEAD
    try {
      const existingPendingUrl =
        actionState?.mode === 'continue_pending'
          ? actionState.activePayment?.redirectUrl
          : null;
      const existingPendingId =
        actionState?.mode === 'continue_pending'
          ? actionState.activePayment?.id
          : null;

      let targetUrl = existingPendingUrl || '';
      let targetPaymentId = existingPendingId || '';

      if (!targetUrl) {
        const result = await createPaymentAttempt(
          fine.id,
          getOrCreateIdempotencyKey(fine.id),
        );
        targetUrl = result.redirectUrl;
        targetPaymentId = result.paymentId;
      }

      if (targetPaymentId) {
        pendingCheckoutPaymentIdRef.current = targetPaymentId;
      }

      await openMidtransCheckoutUrl(targetUrl);

      if (pendingCheckoutPaymentIdRef.current) {
        const syncId = pendingCheckoutPaymentIdRef.current;
        pendingCheckoutPaymentIdRef.current = null;
        await handleCheckPaymentStatus(syncId, true);
      }
    } catch (err) {
      pendingCheckoutPaymentIdRef.current = null;
      setFeedback({
        tone: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Tidak dapat memproses pembayaran saat ini.',
      });
    } finally {
      setSubmitting(false);
=======
  const handlePay = async () => {
    if (!fine || fine.status !== 'unpaid' || paying || payingRef.current) return;
    payingRef.current = true;
    setPaying(true);
    setMessage('Menyiapkan transaksi Sandbox yang aman...');
    try {
      const created = await createPaymentTransaction(
        fine.id,
        `mobile-${fine.id}-${Date.now()}`,
      );
      if (!created.redirectUrl) throw new Error('URL pembayaran tidak diterima dari server.');
      await WebBrowser.openBrowserAsync(created.redirectUrl);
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
      if (mountedRef.current) {
        setMessage(e instanceof Error ? e.message : 'Pembayaran gagal diproses.');
      }
    } finally {
      payingRef.current = false;
      if (mountedRef.current) {
        setPaying(false);
      }
>>>>>>> a52c0cc82fd07484f9e4625f67133d7bbb5f8f68
    }
  }, [
    actionState,
    fine,
    getOrCreateIdempotencyKey,
    handleCheckPaymentStatus,
    submitting,
  ]);

  const renderAttemptRow = (attempt: StudentPaymentAttemptItem) => {
    const statusMeta = getPaymentStatusMeta(attempt.status, attempt.gatewayStatus);
    const isRefreshingThis = refreshingPaymentId === attempt.id;

    return (
      <View key={attempt.id} style={styles.attemptCard}>
        <View style={styles.attemptTopRow}>
          <View style={styles.attemptInfo}>
            <Text style={styles.attemptOrderId} numberOfLines={1}>
              {attempt.orderId || attempt.id}
            </Text>
            <Text style={styles.attemptMeta}>
              {attempt.paidAt || attempt.createdAt || 'Baru saja'}
              {attempt.gatewayStatus ? ` · Gateway: ${attempt.gatewayStatus}` : ''}
            </Text>
          </View>
          <PaymentToneBadge label={statusMeta.label} tone={statusMeta.tone} />
        </View>

        <View style={styles.attemptBottomRow}>
          <Text style={styles.attemptAmount}>
            {formatIdrCurrency(attempt.amount)}
          </Text>
          {attempt.status === 'pending' ? (
            <View style={styles.attemptActions}>
              {attempt.redirectUrl ? (
                <Pressable
                  onPress={() => {
                    pendingCheckoutPaymentIdRef.current = attempt.id;
                    void openMidtransCheckoutUrl(attempt.redirectUrl as string).catch(
                      (err) =>
                        setFeedback({
                          tone: 'error',
                          message:
                            err instanceof Error
                              ? err.message
                              : 'Gagal membuka halaman checkout.',
                        }),
                    );
                  }}
                  style={styles.inlineLinkBtn}
                >
                  <Text style={styles.inlineLinkText}>Buka Checkout</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => void handleCheckPaymentStatus(attempt.id, false)}
                disabled={isRefreshingThis}
                style={styles.inlineLinkBtn}
              >
                <Text style={styles.inlineLinkText}>
                  {isRefreshingThis ? 'Memeriksa...' : 'Cek Status'}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <ResponsiveContainer>
      <AppHeader
        title="Detail Tagihan"
        subtitle={fine?.courseName || 'Pembayaran Denda'}
        onBack={() => navigation.goBack()}
        onNotificationPress={() => navigation.navigate('Notifications')}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {!fineId ? (
          <EmptyState
            icon="document-text-outline"
            title="ID Tagihan Tidak Tersedia"
            description="Pilih salah satu tagihan dari daftar untuk melihat rinciannya."
            actionTitle="Buka Daftar Tagihan"
            onActionPress={() => navigation.navigate('FineList')}
          />
        ) : fineLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Memuat rincian tagihan...</Text>
          </View>
        ) : fineError ? (
          <View style={[styles.feedbackBanner, styles.feedbackError]}>
            <Text style={styles.feedbackErrorText}>{fineError}</Text>
          </View>
        ) : !fine || !actionState ? (
          <EmptyState
            icon="alert-circle-outline"
            title="Tagihan Tidak Ditemukan"
            description="Dokumen tagihan tidak tersedia atau tidak dapat diakses."
            actionTitle="Kembali ke Daftar"
            onActionPress={() => navigation.goBack()}
          />
        ) : (
          <>
            {(() => {
              const fineMeta = getFineStatusMeta(fine.status);
              return (
                <View style={[styles.heroCard, APP_SHADOWS.card]}>
                  <View style={styles.heroTopRow}>
                    <PaymentToneBadge
                      label={fineMeta.label}
                      tone={fineMeta.tone}
                    />
                    <Text style={styles.fineIdText} numberOfLines={1}>
                      ID: {fine.id}
                    </Text>
                  </View>

                  <Text style={styles.heroAmount}>
                    {formatIdrCurrency(fine.amount)}
                  </Text>
                  <Text style={styles.heroCourse}>
                    {fine.courseName || 'Praktikum Laboratorium'}
                  </Text>
                  <Text style={styles.heroHelper}>{actionState.helperText}</Text>
                </View>
              );
            })()}

            {feedback ? (
              <View
                style={[
                  styles.feedbackBanner,
                  feedback.tone === 'success'
                    ? styles.feedbackSuccess
                    : feedback.tone === 'error'
                      ? styles.feedbackError
                      : styles.feedbackInfo,
                ]}
              >
                <Text
                  style={[
                    styles.feedbackText,
                    feedback.tone === 'success'
                      ? styles.feedbackSuccessText
                      : feedback.tone === 'error'
                        ? styles.feedbackErrorText
                        : styles.feedbackInfoText,
                  ]}
                >
                  {feedback.message}
                </Text>
              </View>
            ) : null}

            <View style={[styles.detailCard, APP_SHADOWS.card]}>
              <Text style={styles.sectionTitle}>Rincian Tagihan</Text>

              <DetailRow
                label="Mata Praktikum"
                value={
                  [fine.courseName, fine.className].filter(Boolean).join(' · ') ||
                  fine.courseId ||
                  '-'
                }
                styles={styles}
              />
              <DetailRow
                label="Laboratorium"
                value={fine.laboratoryName || fine.laboratoryId || '-'}
                styles={styles}
              />
              <DetailRow
                label="Jadwal Sesi"
                value={
                  [fine.sessionDate, fine.sessionTime].filter(Boolean).join(' · ') ||
                  '-'
                }
                styles={styles}
              />
              {fine.lateMinutes !== null ? (
                <DetailRow
                  label="Keterlambatan"
                  value={`${fine.lateMinutes} menit${
                    fine.gracePeriodMinutes !== null
                      ? ` (Toleransi ${fine.gracePeriodMinutes} menit)`
                      : ''
                  }`}
                  styles={styles}
                />
              ) : null}
              <DetailRow
                label="Dibuat Pada"
                value={fine.createdAtLabel || '-'}
                styles={styles}
              />
              {fine.status === 'paid' ? (
                <DetailRow
                  label="Tanggal Lunas"
                  value={fine.paidAtLabel || '-'}
                  isLast
                  styles={styles}
                />
              ) : (
                <DetailRow
                  label="Kebijakan"
                  value={getFineStatusMeta(fine.status).description}
                  isLast
                  styles={styles}
                />
              )}
            </View>

            {actionState.canPay ? (
              <CustomButton
                title={actionState.label}
                variant="primary"
                size="lg"
                loading={submitting}
                disabled={submitting}
                leftIcon={
                  <Ionicons
                    name="card-outline"
                    size={18}
                    color={colors.white}
                  />
                }
                onPress={() => void handlePayPress()}
              />
            ) : null}

            {latestPaymentIdToCheck &&
            (actionState.canRefresh || actionState.mode === 'reconcile_pending') ? (
              <CustomButton
                title={
                  refreshingPaymentId === latestPaymentIdToCheck
                    ? 'Memeriksa Status...'
                    : 'Periksa Status Pembayaran'
                }
                variant={actionState.mode === 'reconcile_pending' ? 'primary' : 'outline'}
                size="md"
                loading={refreshingPaymentId === latestPaymentIdToCheck}
                disabled={refreshingPaymentId === latestPaymentIdToCheck || submitting}
                leftIcon={
                  <Ionicons
                    name="refresh-outline"
                    size={17}
                    color={
                      actionState.mode === 'reconcile_pending'
                        ? colors.white
                        : colors.primary
                    }
                  />
                }
                onPress={() =>
                  void handleCheckPaymentStatus(latestPaymentIdToCheck, false)
                }
              />
            ) : null}

            <View style={styles.historySection}>
              <View style={styles.historyHeader}>
                <Text style={styles.sectionTitle}>Riwayat Percobaan Bayar</Text>
                <Pressable onPress={() => navigation.navigate('PaymentHistory')}>
                  <Text style={styles.allHistoryLink}>Lihat Semua</Text>
                </Pressable>
              </View>

              {relatedPayments.length === 0 ? (
                <View style={styles.emptyAttemptsBox}>
                  <Text style={styles.emptyAttemptsText}>
                    Belum ada percobaan transaksi untuk tagihan ini.
                  </Text>
                </View>
              ) : (
                <View style={styles.attemptsList}>
                  {relatedPayments.map(renderAttemptRow)}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </ResponsiveContainer>
  );
};

const DetailRow: React.FC<{
  label: string;
  value: string;
  isLast?: boolean;
  styles: ReturnType<typeof createStyles>;
}> = ({ label, value, isLast = false, styles }) => (
  <View style={[styles.detailRow, isLast && styles.lastDetailRow]}>
    <Text style={styles.detailLabel}>{label}</Text>
    <Text style={styles.detailValue}>{value}</Text>
  </View>
);

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    scrollContent: {
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.md,
      paddingBottom: APP_SPACING.xxxl,
      gap: APP_SPACING.md,
    },
    centerBox: {
      paddingVertical: APP_SPACING.xxxl,
      alignItems: 'center',
      gap: APP_SPACING.sm,
    },
    loadingText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.textSecondary,
    },
    heroCard: {
      backgroundColor: colors.surface,
      borderRadius: APP_RADIUS.hero,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.lg,
      gap: APP_SPACING.xs,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    fineIdText: {
      flex: 1,
      textAlign: 'right',
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 10,
      color: colors.textMuted,
    },
    heroAmount: {
      fontFamily: APP_FONTS.extraBold,
      fontSize: 28,
      color: colors.inkPrimary,
      fontVariant: ['tabular-nums'],
      marginTop: 6,
    },
    heroCourse: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 15,
      color: colors.inkPrimary,
    },
    heroHelper: {
      fontFamily: APP_FONTS.regular,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
    },
    feedbackBanner: {
      borderRadius: APP_RADIUS.md,
      borderWidth: 1,
      padding: APP_SPACING.md,
    },
    feedbackSuccess: {
      backgroundColor: colors.openedSoft,
      borderColor: colors.openedBorder,
    },
    feedbackError: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.dangerBorder,
    },
    feedbackInfo: {
      backgroundColor: colors.infoSoft,
      borderColor: colors.infoBorder,
    },
    feedbackText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      lineHeight: 19,
    },
    feedbackSuccessText: {
      color: colors.opened,
    },
    feedbackErrorText: {
      color: colors.dangerText,
    },
    feedbackInfoText: {
      color: colors.info,
    },
    detailCard: {
      backgroundColor: colors.surface,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.lg,
      gap: APP_SPACING.sm,
    },
    sectionTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.inkPrimary,
    },
    detailRow: {
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
      gap: 3,
    },
    lastDetailRow: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    detailLabel: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textMuted,
    },
    detailValue: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
      lineHeight: 19,
    },
    historySection: {
      gap: APP_SPACING.sm,
      marginTop: 4,
    },
    historyHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    allHistoryLink: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.primary,
    },
    emptyAttemptsBox: {
      backgroundColor: colors.surfaceSubtle,
      borderRadius: APP_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.divider,
      padding: APP_SPACING.md,
    },
    emptyAttemptsText: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      color: colors.textSecondary,
    },
    attemptsList: {
      gap: APP_SPACING.sm,
    },
    attemptCard: {
      backgroundColor: colors.surface,
      borderRadius: APP_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.md,
      gap: APP_SPACING.xs,
    },
    attemptTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    attemptInfo: {
      flex: 1,
      gap: 2,
    },
    attemptOrderId: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    attemptMeta: {
      fontFamily: APP_FONTS.regular,
      fontSize: 11,
      color: colors.textSecondary,
    },
    attemptBottomRow: {
      marginTop: 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    attemptAmount: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
    },
    attemptActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.sm,
    },
    inlineLinkBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: APP_RADIUS.sm,
      backgroundColor: colors.softBlue,
    },
    inlineLinkText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 11,
      color: colors.primary,
    },
  });
