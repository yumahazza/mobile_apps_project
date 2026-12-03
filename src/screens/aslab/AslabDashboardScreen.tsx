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
import { useAppTheme } from '@/context/ThemeContext';
import { useApp } from '@/context/AppContext';
import { AppHeader } from '@/components/AppHeader';
import { CustomButton } from '@/components/CustomButton';
import { EmptyState } from '@/components/EmptyState';
import { ResponsiveContainer } from '@/components/ResponsiveContainer';
import { StatusBadge } from '@/components/StatusBadge';
import { useAslabDashboard } from '@/hooks/useAslabDashboard';
import type { NavigationProp } from '@/navigation/navigationTypes';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

interface Props {
  navigation: NavigationProp;
}

type Period = 'day' | 'week' | 'month';

const rupiah = (value: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value || 0);

const getPeriodRangeLabel = (
  period: Period,
  dateKey: string,
): string => {
  const [year, month, day] = dateKey.split('-').map(Number);

  const selectedDate = new Date(year, month - 1, day);

  const formatFull = (value: Date) =>
    new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(value);

  if (period === 'day') {
    return formatFull(selectedDate);
  }

  if (period === 'week') {
    const start = new Date(selectedDate);
    const mondayOffset = (start.getDay() + 6) % 7;

    start.setDate(start.getDate() - mondayOffset);

    const end = new Date(start);
    end.setDate(end.getDate() + 6);

    return `${formatFull(start)} – ${formatFull(end)}`;
  }

  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);

  const formatDay = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
  });

  return `${formatDay.format(firstDay)}–${formatFull(lastDay)}`;
};

export const AslabDashboardScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { activeUser } = useApp();
  const availableCourseIds = useMemo(
    () => (Array.isArray(activeUser.courseIds) ? activeUser.courseIds.filter(Boolean) : []),
    [activeUser.courseIds],
  );
  const paramCourseId = String(navigation.params?.courseId ?? '').trim();
  const [manualCourseId, setManualCourseId] = useState<string>(paramCourseId || 'all');

  const courseId = useMemo(() => {
    if (manualCourseId === 'all') return 'all';
    if (manualCourseId && availableCourseIds.includes(manualCourseId)) return manualCourseId;
    if (paramCourseId && availableCourseIds.includes(paramCourseId)) return paramCourseId;
    return 'all';
  }, [availableCourseIds, manualCourseId, paramCourseId]);
  const [period, setPeriod] = useState<Period>('week');
  const [date] = useState(() => {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  });

  const { data, loading, refreshing, error, refresh } = useAslabDashboard(
    courseId,
    period,
    date,
  );

  const periodLabel =
    period === 'day' ? 'Hari Ini' : period === 'week' ? 'Minggu Ini' : 'Bulan Ini';

  const periodRangeLabel = getPeriodRangeLabel(period, date);

  const navigateWithCourse = (screen: string) => {
    const targetCourseId = courseId === 'all'
      ? (screen === 'AslabFinance' ? 'all' : (availableCourseIds[0] ?? ''))
      : courseId;
    navigation.navigate(screen, {
      courseId: targetCourseId,
      courses: availableCourseIds.map((id) => ({ id, name: id })),
    });
  };

  return (
    <ResponsiveContainer>
      <AppHeader
        title="Dashboard Aslab"
        subtitle={
          courseId === 'all'
            ? `Semua praktikum · ${periodLabel}`
            : `${courseId} · ${periodLabel}`
        }
        onBack={navigation.params?.canGoBack ? () => navigation.goBack() : undefined}
        rightAction={
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => void refresh()}
              disabled={refreshing || availableCourseIds.length === 0}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Perbarui dashboard"
              style={({ pressed }) => [
                styles.refreshIconBtn,
                pressed && styles.pressed,
                (refreshing || availableCourseIds.length === 0) && styles.disabledBtn,
              ]}>
              {refreshing ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons
                  name="refresh-outline"
                  size={19}
                  color={colors.inkPrimary}
                />
              )}
            </Pressable>

            <Pressable
              onPress={() => navigateWithCourse('Notifications')}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Notifikasi"
              style={({ pressed }) => [
                styles.refreshIconBtn,
                pressed && styles.pressed,
              ]}>
              <Ionicons
                name="notifications-outline"
                size={19}
                color={colors.inkPrimary}
              />
            </Pressable>

            <Pressable
              onPress={() => navigateWithCourse('Profile')}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Profil Aslab"
              style={({ pressed }) => [
                styles.refreshIconBtn,
                pressed && styles.pressed,
              ]}>
              <Ionicons
                name="person-outline"
                size={19}
                color={colors.inkPrimary}
              />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        {/* Pemilih Cakupan Mata Kuliah (bila Aslab mengelola > 1 courseId) */}
        {availableCourseIds.length > 0 ? (
          <View style={styles.courseScopeBlock}>
            <Text style={styles.courseScopeLabel}>Cakupan Mata Kuliah</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.courseChipRow}>
              <Pressable
                onPress={() => setManualCourseId('all')}
                accessibilityRole="button"
                accessibilityState={{ selected: courseId === 'all' }}
                style={({ pressed }) => [styles.courseChip, courseId === 'all' && styles.courseChipActive, pressed && courseId !== 'all' && styles.pressed]}>
                <Text style={[styles.courseChipText, courseId === 'all' && styles.courseChipTextActive]}>Semua Praktikum</Text>
              </Pressable>
              {availableCourseIds.map((id) => {
                const active = id === courseId;
                return (
                  <Pressable
                    key={id}
                    onPress={() => setManualCourseId(id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.courseChip,
                      active && styles.courseChipActive,
                      pressed && !active && styles.pressed,
                    ]}>
                    <Text
                      style={[
                        styles.courseChipText,
                        active && styles.courseChipTextActive,
                      ]}>
                      {id}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Menu Navigasi Pengelolaan Aslab */}
        <View style={styles.sectionHeader}>
          <Text style={styles.heading}>Pengelolaan Laboratorium</Text>
          <Text style={styles.countMeta}>
            {courseId === 'all' ? `${availableCourseIds.length} mata praktikum` : courseId}
          </Text>
        </View>

        <View style={styles.quickNavGrid}>
          <Pressable
            onPress={() => navigateWithCourse('LaboratoryManagement')}
            accessibilityRole="button"
            accessibilityLabel="Kelola Laboratorium"
            style={({ pressed }) => [
              styles.quickNavCard,
              pressed && styles.pressed,
            ]}>
            <View style={styles.quickNavIconBox}>
              <Ionicons
                name="business-outline"
                size={20}
                color={colors.primary}
              />
            </View>
            <Text style={styles.quickNavTitle}>Kelola Lab</Text>
            <Text style={styles.quickNavSub} numberOfLines={2}>
              Daftar laboratorium, lokasi & radius
            </Text>
          </Pressable>

          <Pressable
            onPress={() => navigateWithCourse('LaboratoryImport')}
            accessibilityRole="button"
            accessibilityLabel="Import Laboratorium CSV"
            style={({ pressed }) => [
              styles.quickNavCard,
              pressed && styles.pressed,
            ]}>
            <View style={styles.quickNavIconBox}>
              <Ionicons
                name="cloud-upload-outline"
                size={20}
                color={colors.primary}
              />
            </View>
            <Text style={styles.quickNavTitle}>Import Lab CSV</Text>
            <Text style={styles.quickNavSub} numberOfLines={2}>
              Bulk insert master laboratorium
            </Text>
          </Pressable>

          <Pressable
            onPress={() => navigateWithCourse('LaboratoryMembers')}
            accessibilityRole="button"
            accessibilityLabel="Anggota Laboratorium"
            style={({ pressed }) => [
              styles.quickNavCard,
              pressed && styles.pressed,
            ]}>
            <View style={styles.quickNavIconBox}>
              <Ionicons
                name="people-outline"
                size={20}
                color={colors.primary}
              />
            </View>
            <Text style={styles.quickNavTitle}>Anggota Lab</Text>
            <Text style={styles.quickNavSub} numberOfLines={2}>
              Praktikan, Asprak & transfer lab
            </Text>
          </Pressable>

          <Pressable
            onPress={() => navigateWithCourse('MemberImport')}
            accessibilityRole="button"
            accessibilityLabel="Import Anggota CSV"
            style={({ pressed }) => [
              styles.quickNavCard,
              pressed && styles.pressed,
            ]}>
            <View style={styles.quickNavIconBox}>
              <Ionicons
                name="person-add-outline"
                size={20}
                color={colors.primary}
              />
            </View>
            <Text style={styles.quickNavTitle}>Import Anggota</Text>
            <Text style={styles.quickNavSub} numberOfLines={2}>
              Impor massal Praktikan & Asprak
            </Text>
          </Pressable>

          <Pressable
            onPress={() => navigateWithCourse('CourseManagement')}
            accessibilityRole="button"
            accessibilityLabel="Master Mata Praktikum"
            style={({ pressed }) => [styles.quickNavCard, pressed && styles.pressed]}>
            <View style={styles.quickNavIconBox}>
              <Ionicons name="library-outline" size={20} color={colors.primary} />
            </View>
            <Text style={styles.quickNavTitle}>Mata Praktikum</Text>
            <Text style={styles.quickNavSub} numberOfLines={2}>
              Tambah dan kelola master course
            </Text>
          </Pressable>

          <Pressable
            onPress={() => navigateWithCourse('ClassManagement')}
            accessibilityRole="button"
            accessibilityLabel="Master Kelas"
            style={({ pressed }) => [styles.quickNavCard, pressed && styles.pressed]}>
            <View style={styles.quickNavIconBox}>
              <Ionicons name="school-outline" size={20} color={colors.primary} />
            </View>
            <Text style={styles.quickNavTitle}>Master Kelas</Text>
            <Text style={styles.quickNavSub} numberOfLines={2}>
              Kelola kelas untuk setiap mata praktikum
            </Text>
          </Pressable>

          <Pressable
            onPress={() => navigateWithCourse('AslabFinance')}
            accessibilityRole="button"
            accessibilityLabel="Riwayat Keuangan"
            style={({ pressed }) => [styles.quickNavCard, pressed && styles.pressed]}>
            <View style={styles.quickNavIconBox}>
              <Ionicons name="wallet-outline" size={20} color={colors.primary} />
            </View>
            <Text style={styles.quickNavTitle}>Riwayat Keuangan</Text>
            <Text style={styles.quickNavSub} numberOfLines={2}>
              Detail tagihan dan transaksi semua praktikum
            </Text>
          </Pressable>

          <Pressable
            onPress={() => navigateWithCourse('GlobalFinePolicy')}
            accessibilityRole="button"
            accessibilityLabel="Kebijakan Presensi Global"
            style={({ pressed }) => [styles.quickNavCard, pressed && styles.pressed]}>
            <View style={styles.quickNavIconBox}>
              <Ionicons name="cash-outline" size={20} color={colors.primary} />
            </View>
            <Text style={styles.quickNavTitle}>Kebijakan Presensi</Text>
            <Text style={styles.quickNavSub} numberOfLines={2}>
              Grace period dan denda global
            </Text>
          </Pressable>
        </View>

        {/* Segmented Period Selector */}
        <View style={styles.periodTrack} accessibilityRole="tablist">
          {(['day', 'week', 'month'] as const).map((item) => {
            const selected = period === item;
            const label =
              item === 'day' ? 'Hari' : item === 'week' ? 'Minggu' : 'Bulan';
            return (
              <Pressable
                key={item}
                onPress={() => setPeriod(item)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.periodBtn,
                  selected && styles.periodBtnActive,
                  pressed && !selected && styles.pressed,
                ]}>
                <Text
                  style={[
                    styles.periodText,
                    selected && styles.periodTextActive,
                  ]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {availableCourseIds.length === 0 ? (
          <EmptyState
            icon="layers-outline"
            title="Cakupan Mata Kuliah Kosong"
            description="Akun Aslab belum memiliki cakupan mata praktikum. Pengelola project perlu menetapkan courseIds pada profil Aslab melalui Firebase."
            actionTitle="Buka Profil"
            onActionPress={() => navigateWithCourse('Profile')}
          />
        ) : loading && !data ? (
          <View style={styles.stateCard}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Memuat ringkasan laboratorium...</Text>
          </View>
        ) : error ? (
          <EmptyState
            icon="alert-circle-outline"
            title="Gagal Memuat Dashboard"
            description={error}
            actionTitle="Coba Lagi"
            onActionPress={() => void refresh()}
          />
        ) : data ? (
          <>
            {/* Single Primary Hero Card (#273287 + #D8E63C) */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroScopePill}>
                  <Ionicons
                    name="layers-outline"
                    size={13}
                    color={colors.white}
                  />
                  <Text style={styles.heroScopeText}>
                    {courseId === 'all' ? 'Semua Praktikum' : courseId} · {periodLabel}
                  </Text>
                </View>
                <Text style={styles.heroDateText}>
                  {periodRangeLabel}
                </Text>
              </View>

              <View style={styles.heroPrimaryStats}>
                <View style={styles.heroPrimaryCol}>
                  <Text style={styles.heroBigNumber}>
                    {data.totalLaboratories}
                  </Text>
                  <Text style={styles.heroBigLabel}>Laboratorium Aktif</Text>
                </View>
                <View style={styles.heroVertDivider} />
                <View style={styles.heroPrimaryCol}>
                  <Text style={styles.heroBigNumberAccent}>
                    {data.totalActiveStudents}
                  </Text>
                  <Text style={styles.heroBigLabel}>Praktikan Unik</Text>
                </View>
              </View>

              <View style={styles.heroStrip}>
                <View style={styles.heroStripCell}>
                  <Text style={styles.heroStripVal}>{data.activeSessions}</Text>
                  <Text style={styles.heroStripLbl}>Berlangsung</Text>
                </View>
                <View style={styles.heroStripDivider} />
                <View style={styles.heroStripCell}>
                  <Text style={styles.heroStripVal}>
                    {data.upcomingSessions}
                  </Text>
                  <Text style={styles.heroStripLbl}>Mendatang</Text>
                </View>
                <View style={styles.heroStripDivider} />
                <View style={styles.heroStripCell}>
                  <Text style={styles.heroStripVal}>
                    {data.completedSessions}
                  </Text>
                  <Text style={styles.heroStripLbl}>Selesai</Text>
                </View>
              </View>
            </View>

            {/* Status Kegiatan Laboratorium */}
            <View style={styles.sectionHeader}>
              <Text style={styles.heading}>Status Laboratorium</Text>
              <Text style={styles.countMeta}>
                {data.sessions.length} sesi
              </Text>
            </View>

            {data.sessions.length === 0 ? (
              <EmptyState
                icon="calendar-clear-outline"
                title="Belum Ada Sesi"
                description={`Tidak ada jadwal praktikum tercatat pada periode ${periodLabel.toLowerCase()}.`}
              />
            ) : (
              <View style={styles.sessionList}>
                {data.sessions.map((session, idx) => {
                  const locationText = [session.building, session.floor]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <View
                      key={session.id}
                      style={[
                        styles.sessionCard,
                        idx % 2 === 1 && styles.sessionCardTint,
                      ]}>
                      <View style={styles.sessionTopRow}>
                        <View style={styles.sessionTitleCol}>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {session.laboratoryName}
                          </Text>
                          <Text style={styles.cardSub} numberOfLines={1}>
                            {session.courseName} · {session.className}
                          </Text>
                        </View>
                        <StatusBadge
                          status={session.status}
                          label={
                            session.status === 'DIBUKA'
                              ? 'Berlangsung'
                              : session.status === 'SELESAI'
                                ? 'Selesai'
                                : 'Akan Datang'
                          }
                          size="sm"
                        />
                      </View>

                      <View style={styles.metaRow}>
                        <Ionicons
                          name="location-outline"
                          size={14}
                          color={colors.textSecondary}
                        />
                        <Text style={styles.muted} numberOfLines={1}>
                          {locationText || 'Lokasi belum diisi'}
                        </Text>
                      </View>

                      <View style={styles.metaRow}>
                        <Ionicons
                          name="time-outline"
                          size={14}
                          color={colors.textSecondary}
                        />
                        <Text style={styles.muted} numberOfLines={1}>
                          {session.startAt || 'Waktu mulai belum ditentukan'}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            <View style={styles.sectionDivider} />

            {/* Ringkasan Keuangan */}
            <View style={styles.sectionHeader}>
              <Text style={styles.heading}>Ringkasan Keuangan</Text>
              <Text style={styles.countMeta}>
                {data.finance.paidCount} lunas · {data.finance.unpaidCount} belum
              </Text>
            </View>

            <View style={styles.financeRow}>
              <View style={[styles.financeCard, styles.financePaidCard]}>
                <View style={styles.financeLabelRow}>
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={16}
                    color={colors.opened}
                  />
                  <Text style={styles.financePaidLabel}>Terverifikasi</Text>
                </View>
                <Text style={styles.financePaidAmount} numberOfLines={1}>
                  {rupiah(data.finance.paidTotal)}
                </Text>
                <Text style={styles.financeSubMeta}>
                  {data.finance.paidCount} tagihan lunas
                </Text>
              </View>

              <View style={[styles.financeCard, styles.financeOutstandingCard]}>
                <View style={styles.financeLabelRow}>
                  <Ionicons
                    name="time-outline"
                    size={16}
                    color={colors.warning}
                  />
                  <Text style={styles.financeOutstandingLabel}>Outstanding</Text>
                </View>
                <Text style={styles.financeOutstandingAmount} numberOfLines={1}>
                  {rupiah(data.finance.outstandingTotal)}
                </Text>
                <Text style={styles.financeSubMeta}>
                  {data.finance.unpaidCount} belum dibayar
                </Text>
              </View>
            </View>

            {data.finance.payments.length === 0 ? (
              <EmptyState
                icon="wallet-outline"
                title="Belum Ada Riwayat Keuangan"
                description="Tagihan denda dan transaksi terverifikasi pada cakupan Anda akan tampil di sini."
              />
            ) : (
              <View style={styles.panelList}>
                {data.finance.payments.map((payment, index) => {
                  const isLast = index === data.finance.payments.length - 1;
                  const initial = (payment.studentName || 'P')
                    .charAt(0)
                    .toUpperCase();
                  const badgeStatus =
                    payment.status === 'paid'
                      ? 'DITERIMA'
                      : payment.status === 'waived'
                        ? 'SELESAI'
                        : 'MENUNGGU';
                  const badgeLabel =
                    payment.status === 'paid'
                      ? 'Lunas'
                      : payment.status === 'waived'
                        ? 'Dibebaskan'
                        : 'Belum Lunas';

                  return (
                    <View
                      key={payment.id}
                      style={[
                        styles.paymentRow,
                        !isLast && styles.paymentRowDivider,
                      ]}>
                      <View style={styles.initialAvatar}>
                        <Text style={styles.initialText}>{initial}</Text>
                      </View>
                      <View style={styles.paymentMainCol}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {payment.studentName}
                          {payment.nim ? ` · ${payment.nim}` : ''}
                        </Text>
                        <Text style={styles.muted} numberOfLines={1}>
                          {payment.sessionName} · {payment.laboratoryName}
                        </Text>
                        <View style={styles.paymentFooter}>
                          <Text style={styles.money}>
                            {rupiah(payment.amount)}
                          </Text>
                          <StatusBadge
                            status={badgeStatus}
                            label={badgeLabel}
                            size="sm"
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        ) : (
          <EmptyState
            icon="stats-chart-outline"
            title="Belum Ada Data Dashboard"
            description="Pilih cakupan mata kuliah atau perbarui halaman untuk memuat data terbaru."
            actionTitle="Perbarui"
            onActionPress={() => void refresh()}
          />
        )}

        {courseId ? (
          <CustomButton
            title={refreshing ? 'Memperbarui...' : 'Perbarui Dashboard'}
            variant="outline"
            size="md"
            loading={refreshing}
            disabled={refreshing}
            onPress={() => void refresh()}
            style={styles.refreshFooterBtn}
          />
        ) : null}
      </ScrollView>
    </ResponsiveContainer>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: {
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.xs,
      paddingBottom: APP_SPACING.xxxl,
      gap: APP_SPACING.md,
    },
    refreshIconBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    courseScopeBlock: {
      gap: APP_SPACING.xs,
    },
    courseScopeLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.textSecondary,
    },
    courseChipRow: {
      gap: APP_SPACING.sm,
      paddingVertical: 2,
    },
    courseChip: {
      minHeight: 38,
      paddingHorizontal: APP_SPACING.md,
      paddingVertical: APP_SPACING.xs,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
    },
    courseChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    courseChipText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.inkPrimary,
    },
    courseChipTextActive: {
      color: colors.white,
    },
    quickNavGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: APP_SPACING.sm,
    },
    quickNavCard: {
      width: '48.5%',
      flexGrow: 1,
      minWidth: 145,
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.md,
      gap: 6,
    },
    quickNavIconBox: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.softBlue,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 2,
    },
    quickNavTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
    },
    quickNavSub: {
      fontFamily: APP_FONTS.regular,
      fontSize: 11,
      lineHeight: 15,
      color: colors.textSecondary,
    },
    periodTrack: {
      flexDirection: 'row',
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 4,
      gap: 4,
    },
    periodBtn: {
      flex: 1,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: APP_RADIUS.md,
    },
    periodBtnActive: {
      backgroundColor: colors.tetsuKon,
    },
    periodText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.textSecondary,
    },
    periodTextActive: {
      color: colors.white,
    },
    stateCard: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: APP_SPACING.xxl,
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      gap: APP_SPACING.sm,
    },
    stateText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.textSecondary,
    },
    heroCard: {
      backgroundColor: colors.heroBg,
      borderRadius: APP_RADIUS.hero,
      padding: APP_SPACING.xl,
      gap: APP_SPACING.md,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    heroScopePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.heroSurfaceSoft,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: APP_RADIUS.pill,
    },
    heroScopeText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 11,
      color: colors.white,
    },
    heroDateText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.heroTextMuted,
    },
    heroPrimaryStats: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: APP_SPACING.xs,
    },
    heroPrimaryCol: {
      flex: 1,
    },
    heroVertDivider: {
      width: 1,
      height: 44,
      backgroundColor: colors.heroBorderSoft,
      marginHorizontal: APP_SPACING.lg,
    },
    heroBigNumber: {
      fontFamily: APP_FONTS.bold,
      fontSize: 28,
      lineHeight: 34,
      color: colors.white,
    },
    heroBigNumberAccent: {
      fontFamily: APP_FONTS.bold,
      fontSize: 28,
      lineHeight: 34,
      color: colors.accent,
    },
    heroBigLabel: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.heroTextMuted,
      marginTop: 2,
    },
    heroStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.heroSurfaceSoft,
      borderRadius: APP_RADIUS.md,
      paddingVertical: 10,
    },
    heroStripCell: {
      flex: 1,
      alignItems: 'center',
    },
    heroStripDivider: {
      width: 1,
      height: 24,
      backgroundColor: colors.heroBorderSoft,
    },
    heroStripVal: {
      fontFamily: APP_FONTS.bold,
      fontSize: 16,
      color: colors.white,
    },
    heroStripLbl: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.heroTextMuted,
      marginTop: 1,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: APP_SPACING.xs,
    },
    heading: {
      fontFamily: APP_FONTS.bold,
      fontSize: 17,
      color: colors.inkPrimary,
    },
    countMeta: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
    },
    sectionDivider: {
      height: 1,
      backgroundColor: colors.divider,
      marginVertical: APP_SPACING.xs,
    },
    sessionList: {
      gap: APP_SPACING.sm,
    },
    sessionCard: {
      padding: APP_SPACING.lg,
      borderRadius: APP_RADIUS.card,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 6,
    },
    sessionCardTint: {
      backgroundColor: colors.nordicBreeze,
      borderColor: colors.nordicBreeze,
    },
    sessionTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
      marginBottom: 2,
    },
    sessionTitleCol: {
      flex: 1,
    },
    cardTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      lineHeight: 20,
      color: colors.inkPrimary,
    },
    cardSub: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    muted: {
      flex: 1,
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    financeRow: {
      flexDirection: 'row',
      gap: APP_SPACING.sm,
    },
    financeCard: {
      flex: 1,
      padding: APP_SPACING.lg,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      gap: 4,
    },
    financePaidCard: {
      backgroundColor: colors.openedSoft,
      borderColor: colors.openedBorder,
    },
    financeOutstandingCard: {
      backgroundColor: colors.notOpenedSoft,
      borderColor: colors.warningBorder,
    },
    financeLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    financePaidLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.opened,
    },
    financeOutstandingLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.warning,
    },
    financePaidAmount: {
      fontFamily: APP_FONTS.bold,
      fontSize: 17,
      color: colors.inkPrimary,
      marginTop: 2,
    },
    financeOutstandingAmount: {
      fontFamily: APP_FONTS.bold,
      fontSize: 17,
      color: colors.inkPrimary,
      marginTop: 2,
    },
    financeSubMeta: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textSecondary,
    },
    panelList: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    paymentRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: APP_SPACING.md,
      padding: APP_SPACING.lg,
    },
    paymentRowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    initialAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.secondaryAccent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    initialText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.secondaryAccentInk,
    },
    paymentMainCol: {
      flex: 1,
      gap: 3,
    },
    paymentFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
      gap: APP_SPACING.sm,
    },
    money: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.inkPrimary,
    },
    refreshFooterBtn: {
      marginTop: APP_SPACING.xs,
    },
    pressed: {
      opacity: 0.78,
    },
    disabledBtn: {
      opacity: 0.5,
    },
  });

export default AslabDashboardScreen;
