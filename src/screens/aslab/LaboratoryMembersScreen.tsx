import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader } from '@/components/AppHeader';
import { CustomButton } from '@/components/CustomButton';
import { EmptyState } from '@/components/EmptyState';
import { ResponsiveContainer } from '@/components/ResponsiveContainer';
import { StatusBadge } from '@/components/StatusBadge';
import type { NavigationProp } from '@/navigation/navigationTypes';
import {
  assignLaboratoryMember,
  listLaboratoryMemberships,
  listScopedLaboratories,
  searchMembershipCandidates,
  transferLaboratoryMember,
} from '@/services/laboratoryMembershipService';
import type {
  LaboratoryMemberRole,
  LaboratoryMembership,
  MembershipCandidate,
} from '@/types/laboratoryMembership';
import type { Laboratory } from '@/types/laboratory';
import { useAppTheme } from '@/context/ThemeContext';
import { showMessage } from '@/services/dialogService';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SHADOWS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

interface Props {
  navigation: NavigationProp;
}

export const LaboratoryMembersScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const courseId = String(navigation.params?.courseId ?? '');
  const [labsState, setLabsState] = useState<Laboratory[]>([]);
  const [labId, setLabId] = useState(String(navigation.params?.laboratoryId ?? ''));
  const [role, setRole] = useState<LaboratoryMemberRole>('student');
  const [rowsState, setRowsState] = useState<LaboratoryMembership[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState<MembershipCandidate[]>([]);
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [transferTarget, setTransferTarget] =
    useState<LaboratoryMembership | null>(null);
  const [destinationId, setDestinationId] = useState('');

  const labs = useMemo(() => (courseId ? labsState : []), [courseId, labsState]);
  const activeKey = courseId && labId ? `${courseId}:${labId}:${role}` : '';
  const rows = useMemo(
    () => (activeKey ? rowsState : []),
    [activeKey, rowsState],
  );
  const loading = refreshing || (Boolean(activeKey) && loadedKey !== activeKey);

  useEffect(() => {
    if (!courseId) {
      return;
    }
    let alive = true;
    void listScopedLaboratories(courseId)
      .then((value) => {
        if (alive) setLabsState(value);
      })
      .catch((e) =>
        showMessage(
          'Gagal memuat laboratorium',
          e instanceof Error ? e.message : 'Coba lagi.',
        ),
      );
    return () => {
      alive = false;
    };
  }, [courseId]);

  const load = useCallback(async () => {
    if (!courseId || !labId) {
      return;
    }
    setRefreshing(true);
    try {
      setRowsState(
        await listLaboratoryMemberships({
          courseId,
          laboratoryId: labId,
          role,
        }),
      );
      setLoadedKey(`${courseId}:${labId}:${role}`);
    } catch (e) {
      showMessage(
        'Gagal memuat anggota',
        e instanceof Error ? e.message : 'Coba lagi.',
      );
    } finally {
      setRefreshing(false);
    }
  }, [courseId, labId, role]);

  useEffect(() => {
    if (!courseId || !labId) {
      return;
    }
    let alive = true;
    const key = `${courseId}:${labId}:${role}`;
    void listLaboratoryMemberships({
      courseId,
      laboratoryId: labId,
      role,
    })
      .then((value) => {
        if (!alive) return;
        setRowsState(value);
        setLoadedKey(key);
      })
      .catch((e) => {
        if (!alive) return;
        setLoadedKey(key);
        showMessage(
          'Gagal memuat anggota',
          e instanceof Error ? e.message : 'Coba lagi.',
        );
      });
    return () => {
      alive = false;
    };
  }, [courseId, labId, role]);

  const search = useCallback(
    async (value: string) => {
      setQuery(value);
      if (value.trim().length < 2 || !courseId) {
        setCandidates([]);
        return;
      }
      try {
        setCandidates(
          await searchMembershipCandidates({
            courseId,
            query: value,
            role,
          }),
        );
      } catch (e) {
        showMessage(
          'Pencarian gagal',
          e instanceof Error ? e.message : 'Coba lagi.',
        );
      }
    },
    [courseId, role],
  );

  const add = async (candidate: MembershipCandidate) => {
    setBusy(true);
    try {
      await assignLaboratoryMember({
        courseId,
        laboratoryId: labId,
        memberUid: candidate.uid,
        memberRole: role,
      });
      setModal(false);
      setQuery('');
      setCandidates([]);
      await load();
      showMessage(
        'Berhasil',
        `${candidate.displayName} ditambahkan ke laboratorium.`,
      );
    } catch (e) {
      showMessage(
        'Tidak dapat menambahkan anggota',
        e instanceof Error ? e.message : 'Periksa data akun.',
      );
    } finally {
      setBusy(false);
    }
  };

  const transfer = async () => {
    if (
      !transferTarget ||
      !destinationId ||
      destinationId === transferTarget.laboratoryId
    ) {
      return;
    }
    setBusy(true);
    try {
      await transferLaboratoryMember({
        membershipId: transferTarget.id,
        toLaboratoryId: destinationId,
        expectedFromLaboratoryId: transferTarget.laboratoryId,
      });
      setTransferTarget(null);
      setDestinationId('');
      await load();
      showMessage(
        'Perpindahan berhasil',
        'Membership diperbarui. Jadwal dan riwayat lama tidak dipindahkan.',
      );
    } catch (e) {
      showMessage(
        'Perpindahan gagal',
        e instanceof Error ? e.message : 'Coba lagi.',
      );
    } finally {
      setBusy(false);
    }
  };

  const title = role === 'student' ? 'Praktikan' : 'Asprak';

  return (
    <ResponsiveContainer>
      <AppHeader
        title="Anggota Laboratorium"
        subtitle={
          courseId
            ? `Distribusi Praktikan & Asprak · ${courseId}`
            : 'Distribusi Praktikan dan Asprak'
        }
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        {!courseId ? (
          <View style={styles.warningBanner}>
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={colors.dangerText}
              />
              <Text style={styles.warningText}>
                Cakupan mata kuliah Aslab belum tersedia. Hubungkan courseId dari profil atau route terlebih dahulu.
              </Text>
            </View>
          ) : null}

          {/* Pilih Laboratorium */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel}>Pilih Laboratorium</Text>
            {labs.length === 0 ? (
              <Text style={styles.muted}>
                Belum ada laboratorium aktif pada cakupan mata kuliah ini.
              </Text>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}>
                {labs.map((l) => {
                  const active = labId === l.id;
                  return (
                    <Pressable
                      key={l.id}
                      onPress={() => setLabId(l.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={({ pressed }) => [
                        styles.chip,
                        active && styles.chipActive,
                        pressed && !active && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.chipText,
                          active && styles.chipTextActive,
                        ]}>
                        {l.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Segmented Role Tabs */}
          <View style={styles.tabsTrack} accessibilityRole="tablist">
            {(['student', 'asprak'] as const).map((r) => {
              const active = role === r;
              return (
                <Pressable
                  key={r}
                  onPress={() => setRole(r)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [
                    styles.tab,
                    active && styles.tabActive,
                    pressed && !active && styles.pressed,
                  ]}>
                  <Text
                    style={[styles.tabText, active && styles.tabTextActive]}>
                    {r === 'student' ? 'Praktikan' : 'Asprak'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Header Daftar & Tombol Tambah */}
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.heading}>Daftar {title}</Text>
              <Text style={styles.countSubtitle}>{rows.length} terdaftar</Text>
            </View>
            <CustomButton
              title={`Tambah ${title}`}
              variant="primary"
              size="sm"
              fullWidth={false}
              disabled={!courseId || !labId}
              leftIcon={<Ionicons name="add" size={16} color={colors.white} />}
              onPress={() => setModal(true)}
            />
          </View>

          {/* Daftar Anggota dalam Panel Putih Bersekat Tipis */}
          {loading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>Memuat daftar {title.toLowerCase()}...</Text>
          </View>
        ) : rows.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={`Belum Ada ${title}`}
            description={
              labId
                ? `Belum ada ${title.toLowerCase()} yang ditempatkan pada laboratorium ini.`
                : 'Pilih salah satu laboratorium di atas untuk melihat daftar anggota.'
            }
          />
        ) : (
          <View style={styles.rosterPanel}>
            {rows.map((item, idx) => {
              const isLast = idx === rows.length - 1;
              const initial = (item.displayName || item.email || 'A')
                .charAt(0)
                .toUpperCase();
              return (
                <View
                  key={item.id}
                  style={[
                    styles.memberRow,
                    !isLast && styles.memberRowDivider,
                  ]}>
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarInitial}>{initial}</Text>
                  </View>

                  <View style={styles.memberInfoCol}>
                    <Text style={styles.memberName} numberOfLines={1}>
                      {item.displayName || item.email}
                    </Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {item.nim ? `NIM ${item.nim} · ` : ''}
                      {item.email}
                    </Text>
                    <View style={styles.memberBadgeRow}>
                      <StatusBadge
                        status={item.status === 'active' ? 'DITERIMA' : 'SELESAI'}
                        label={item.status === 'active' ? 'Aktif' : item.status}
                        size="sm"
                      />
                    </View>
                  </View>

                  <Pressable
                    onPress={() => setTransferTarget(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Pindahkan ${item.displayName || item.email}`}
                    style={({ pressed }) => [
                      styles.transferBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Ionicons
                      name="swap-horizontal-outline"
                      size={16}
                      color={colors.inkPrimary}
                    />
                    <Text style={styles.transferBtnText}>Pindah</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Modal Tambah Anggota */}
      <Modal
        visible={modal}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => {
          if (!busy) setModal(false);
        }}>
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={[styles.modalCard, APP_SHADOWS.modal]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleCol}>
                <Text style={styles.heading}>Tambah {title}</Text>
                <Text style={styles.muted}>
                  Cari akun terdaftar via email atau NIM. Akun baru tidak dibuat di sini.
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  if (!busy) setModal(false);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Tutup"
                style={styles.closeCircleBtn}>
                <Ionicons name="close" size={20} color={colors.inkPrimary} />
              </Pressable>
            </View>

            <View style={styles.searchFieldWrap}>
              <Ionicons
                name="search-outline"
                size={18}
                color={colors.textSecondary}
              />
              <TextInput
                value={query}
                onChangeText={search}
                placeholder="Ketik email atau NIM (min. 2 karakter)"
                placeholderTextColor={colors.neutral400}
                style={styles.searchInput}
                autoCapitalize="none"
                editable={!busy}
              />
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.candidateList}>
              {candidates.map((c) => (
                <Pressable
                  key={c.uid}
                  disabled={busy}
                  onPress={() => void add(c)}
                  style={({ pressed }) => [
                    styles.candidateCard,
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.candidateTextCol}>
                    <Text style={styles.memberName}>{c.displayName}</Text>
                    <Text style={styles.muted}>
                      {c.email}
                      {c.nim ? ` · NIM ${c.nim}` : ''}
                    </Text>
                  </View>
                  <Ionicons
                    name="add-circle-outline"
                    size={22}
                    color={colors.primary}
                  />
                </Pressable>
              ))}
              {query.trim().length >= 2 && candidates.length === 0 ? (
                <Text style={styles.emptyCandidateText}>
                  Tidak ada akun yang cocok atau role tidak sesuai.
                </Text>
              ) : null}
            </ScrollView>

            <CustomButton
              title="Tutup"
              variant="outline"
              size="md"
              disabled={busy}
              onPress={() => setModal(false)}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Pindahkan Anggota */}
      <Modal
        visible={Boolean(transferTarget)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          if (!busy) setTransferTarget(null);
        }}>
        <View style={styles.overlayCenter}>
          <View style={[styles.dialogCard, APP_SHADOWS.modal]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleCol}>
                <Text style={styles.heading}>Pindahkan Anggota</Text>
                <Text style={styles.muted}>
                  {transferTarget?.displayName} · {transferTarget?.laboratoryCode}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  if (!busy) setTransferTarget(null);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Tutup"
                style={styles.closeCircleBtn}>
                <Ionicons name="close" size={20} color={colors.inkPrimary} />
              </Pressable>
            </View>

            <Text style={styles.sectionLabel}>Pilih Laboratorium Tujuan</Text>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.candidateList}>
              {labs
                .filter((l) => l.id !== transferTarget?.laboratoryId)
                .map((l) => {
                  const selected = destinationId === l.id;
                  return (
                    <Pressable
                      key={l.id}
                      onPress={() => setDestinationId(l.id)}
                      style={[
                        styles.candidateCard,
                        selected && styles.candidateCardSelected,
                      ]}>
                      <Text
                        style={[
                          styles.memberName,
                          selected && styles.candidateTextSelected,
                        ]}>
                        {l.name}
                      </Text>
                      <Ionicons
                        name={
                          selected
                            ? 'checkmark-circle'
                            : 'ellipse-outline'
                        }
                        size={20}
                        color={
                          selected ? colors.white : colors.textMuted
                        }
                      />
                    </Pressable>
                  );
                })}
            </ScrollView>

            <View style={styles.dialogActions}>
              <View style={styles.dialogBtnCol}>
                <CustomButton
                  title="Batal"
                  variant="outline"
                  size="md"
                  disabled={busy}
                  onPress={() => setTransferTarget(null)}
                />
              </View>
              <View style={styles.dialogBtnCol}>
                <CustomButton
                  title={busy ? 'Memproses...' : 'Pindahkan'}
                  variant="primary"
                  size="md"
                  loading={busy}
                  disabled={busy || !destinationId}
                  onPress={() => void transfer()}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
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
    warningBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: APP_SPACING.sm,
      backgroundColor: colors.errorSoft,
      borderColor: colors.dangerBorder,
      borderWidth: 1,
      borderRadius: APP_RADIUS.md,
      padding: APP_SPACING.md,
    },
    warningText: {
      flex: 1,
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      lineHeight: 18,
      color: colors.dangerText,
    },
    sectionBlock: {
      gap: APP_SPACING.sm,
    },
    sectionLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    chipRow: {
      gap: APP_SPACING.sm,
      paddingVertical: 2,
    },
    chip: {
      minHeight: 42,
      paddingHorizontal: APP_SPACING.lg,
      paddingVertical: APP_SPACING.sm,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    chipTextActive: {
      color: colors.white,
    },
    tabsTrack: {
      flexDirection: 'row',
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 4,
      gap: 4,
    },
    tab: {
      flex: 1,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: APP_RADIUS.md,
    },
    tabActive: {
      backgroundColor: colors.tetsuKon,
    },
    tabText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.textSecondary,
    },
    tabTextActive: {
      color: colors.white,
    },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    heading: {
      fontFamily: APP_FONTS.bold,
      fontSize: 17,
      color: colors.inkPrimary,
    },
    countSubtitle: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 1,
    },
    stateBox: {
      alignItems: 'center',
      padding: APP_SPACING.xl,
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      gap: APP_SPACING.sm,
    },
    rosterPanel: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    memberRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.md,
      padding: APP_SPACING.lg,
    },
    memberRowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    avatarCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.secondaryAccent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.secondaryAccentInk,
    },
    memberInfoCol: {
      flex: 1,
      gap: 2,
    },
    memberName: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 14,
      color: colors.inkPrimary,
    },
    muted: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    memberBadgeRow: {
      marginTop: 4,
    },
    transferBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      minHeight: 44,
      paddingHorizontal: APP_SPACING.md,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.nordicBreeze,
    },
    transferBtnText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.inkPrimary,
    },
    overlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'flex-end',
    },
    overlayCenter: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      padding: APP_SPACING.lg,
    },
    modalCard: {
      backgroundColor: colors.white,
      borderTopLeftRadius: APP_RADIUS.modal,
      borderTopRightRadius: APP_RADIUS.modal,
      padding: APP_SPACING.xl,
      gap: APP_SPACING.md,
      maxHeight: '85%',
    },
    dialogCard: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.modal,
      padding: APP_SPACING.xl,
      gap: APP_SPACING.md,
      maxHeight: '80%',
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    modalTitleCol: {
      flex: 1,
      gap: 2,
    },
    closeCircleBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surfaceSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchFieldWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.sm,
      minHeight: 48,
      paddingHorizontal: APP_SPACING.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.surfaceSubtle,
    },
    searchInput: {
      flex: 1,
      fontFamily: APP_FONTS.regular,
      fontSize: 14,
      color: colors.inkPrimary,
      minHeight: 46,
    },
    candidateList: {
      gap: APP_SPACING.sm,
      paddingVertical: 2,
    },
    candidateCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
      minHeight: 52,
      paddingHorizontal: APP_SPACING.md,
      paddingVertical: APP_SPACING.sm,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
    },
    candidateCardSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    candidateTextCol: {
      flex: 1,
      gap: 2,
    },
    candidateTextSelected: {
      color: colors.white,
    },
    emptyCandidateText: {
      fontFamily: APP_FONTS.regular,
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
      paddingVertical: APP_SPACING.md,
    },
    dialogActions: {
      flexDirection: 'row',
      gap: APP_SPACING.sm,
      marginTop: APP_SPACING.xs,
    },
    dialogBtnCol: {
      flex: 1,
    },
    pressed: {
      opacity: 0.78,
    },
  });

export default LaboratoryMembersScreen;
