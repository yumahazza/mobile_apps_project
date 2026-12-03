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
import { useApp } from '@/context/AppContext';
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

const formatDateTime = (iso?: string | null) => {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
};

export const LaboratoryMembersScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { activeUser } = useApp();
  const availableCourseIds = useMemo(
    () => (Array.isArray(activeUser.courseIds) ? activeUser.courseIds.filter(Boolean) : []),
    [activeUser.courseIds],
  );
  const paramCourseId = String(navigation.params?.courseId ?? '').trim();
  const paramLaboratoryId = String(
    navigation.params?.laboratoryId ?? '',
  ).trim();
  const [selectedCourseId, setSelectedCourseId] = useState(
    paramCourseId || availableCourseIds[0] || '',
  );
  const courseId = useMemo(() => {
    if (
      selectedCourseId &&
      (availableCourseIds.length === 0 || availableCourseIds.includes(selectedCourseId))
    ) {
      return selectedCourseId;
    }
    return paramCourseId || availableCourseIds[0] || '';
  }, [availableCourseIds, paramCourseId, selectedCourseId]);

  const [labsState, setLabsState] = useState<{
    courseId: string;
    items: Laboratory[];
  }>({ courseId: '', items: [] });
  const [labId, setLabId] = useState(String(navigation.params?.laboratoryId ?? ''));
  const [role, setRole] = useState<LaboratoryMemberRole>('student');
  const [rowsState, setRowsState] = useState<LaboratoryMembership[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [candidates, setCandidates] = useState<MembershipCandidate[]>([]);
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [transferTarget, setTransferTarget] =
    useState<LaboratoryMembership | null>(null);
  const [destinationId, setDestinationId] = useState('');

  const labs = useMemo(
    () => (courseId && labsState.courseId === courseId ? labsState.items : []),
    [courseId, labsState],
  );

  // Laboratorium yang dapat dipilih hanya laboratorium aktif.
  const activeLabs = useMemo(
    () => labs.filter((lab) => lab.active !== false),
    [labs],
  );

  // Otomatis memilih laboratorium aktif yang diminta, atau laboratorium aktif pertama.
  const effectiveLabId = useMemo(() => {
    if (activeLabs.length === 0) return '';
    if (labId && activeLabs.some((lab) => lab.id === labId)) return labId;

    if (
      paramLaboratoryId &&
      activeLabs.some((lab) => lab.id === paramLaboratoryId)
    ) {
      return paramLaboratoryId;
    }

    return activeLabs[0].id;
  }, [activeLabs, labId, paramLaboratoryId]);

  const selectedLab = useMemo(
    () => activeLabs.find((lab) => lab.id === effectiveLabId) ?? null,
    [activeLabs, effectiveLabId],
  );

  const labById = useMemo(
    () => new Map(activeLabs.map((lab) => [lab.id, lab])),
    [activeLabs],
  );

  // Endpoint mengembalikan membership untuk seluruh laboratorium dalam mata kuliah.
  const activeKey = courseId && effectiveLabId ? `${courseId}:${role}` : '';
  const rows = useMemo(
    () => (activeKey && loadedKey === activeKey ? rowsState : []),
    [activeKey, loadedKey, rowsState],
  );
  const loading = refreshing || (Boolean(activeKey) && loadedKey !== activeKey);

  useEffect(() => {
    if (!courseId) {
      return;
    }
    let alive = true;
    void listScopedLaboratories(courseId)
      .then((value) => {
        if (!alive) return;
        setLabsState({ courseId, items: value });
        setLabId((prev) => {
          const availableLabs = value.filter((lab) => lab.active !== false);

          if (prev && availableLabs.some((lab) => lab.id === prev)) {
            return prev;
          }

          if (
            paramLaboratoryId &&
            availableLabs.some((lab) => lab.id === paramLaboratoryId)
          ) {
            return paramLaboratoryId;
          }

          return availableLabs[0]?.id ?? '';
        });
      })
      .catch((e) => {
        if (!alive) return;
        setLabsState({ courseId, items: [] });
        showMessage(
          'Gagal memuat laboratorium',
          e instanceof Error ? e.message : 'Coba lagi.',
        );
      });
    return () => {
      alive = false;
    };
  }, [courseId, paramLaboratoryId]);

  const load = useCallback(async () => {
    if (!courseId || !effectiveLabId) {
      return;
    }
    setRefreshing(true);
    try {
      setRowsState(
        await listLaboratoryMemberships({
          courseId,
          role,
        }),
      );
      setLoadedKey(`${courseId}:${role}`);
    } catch (e) {
      showMessage(
        'Gagal memuat anggota',
        e instanceof Error ? e.message : 'Coba lagi.',
      );
    } finally {
      setRefreshing(false);
    }
  }, [courseId, effectiveLabId, role]);

  useEffect(() => {
    if (!courseId || !effectiveLabId) {
      return;
    }
    let alive = true;
    const key = `${courseId}:${role}`;
    void listLaboratoryMemberships({
      courseId,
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
  }, [courseId, effectiveLabId, role]);

  const matchesSearch = useCallback(
    (item: LaboratoryMembership) => {
      const q = memberSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        (item.displayName || '').toLowerCase().includes(q) ||
        (item.email || '').toLowerCase().includes(q) ||
        (item.nim || '').toLowerCase().includes(q)
      );
    },
    [memberSearch],
  );

  const activeMembers = useMemo(
    () =>
      rows.filter(
        (item) =>
          item.laboratoryId === effectiveLabId &&
          item.status === 'active' &&
          matchesSearch(item),
      ),
    [rows, effectiveLabId, matchesSearch],
  );

  const transferHistory = useMemo(
    () =>
      rows
        .filter(
          (item) =>
            item.status !== 'active' &&
            (item.laboratoryId === effectiveLabId ||
              item.transferredTo === effectiveLabId) &&
            matchesSearch(item),
        )
        .sort((a, b) => {
          const tA = Date.parse(a.transferredAt || a.assignedAt || '') || 0;
          const tB = Date.parse(b.transferredAt || b.assignedAt || '') || 0;
          return tB - tA;
        }),
    [rows, effectiveLabId, matchesSearch],
  );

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

  const closeAddModal = () => {
    if (busy) return;
    setModal(false);
    setQuery('');
    setCandidates([]);
  };

  const openTransferModal = (target: LaboratoryMembership) => {
    if (target.status !== 'active') return;
    setDestinationId('');
    setTransferTarget(target);
  };

  const closeTransferModal = () => {
    if (busy) return;
    setTransferTarget(null);
    setDestinationId('');
  };

  const add = async (candidate: MembershipCandidate) => {
    if (!effectiveLabId) return;
    setBusy(true);
    try {
      await assignLaboratoryMember({
        courseId,
        laboratoryId: effectiveLabId,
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
      transferTarget.status !== 'active' ||
      !destinationId ||
      destinationId === transferTarget.laboratoryId ||
      !activeLabs.some((lab) => lab.id === destinationId)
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

  const resolveLabLabel = (id?: string, fallbackCode?: string) => {
    if (id && labById.has(id)) {
      const lab = labById.get(id)!;
      return lab.laboratoryCode ? `${lab.laboratoryCode} · ${lab.name}` : lab.name;
    }
    return fallbackCode || id || '-';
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
        rightAction={
          <Pressable
            onPress={() =>
              navigation.navigate('MemberImport', {
                courseId,
              })
            }
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Import Anggota CSV"
            style={({ pressed }) => [
              styles.headerImportBtn,
              pressed && styles.pressed,
            ]}>
            <Ionicons
              name="cloud-upload-outline"
              size={18}
              color={colors.primary}
            />
          </Pressable>
        }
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

        {/* Pemilih Mata Kuliah bila > 1 */}
        {availableCourseIds.length > 1 ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel}>Mata Kuliah Cakupan</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}>
              {availableCourseIds.map((id) => {
                const active = courseId === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      setSelectedCourseId(id);
                      setLabId('');
                      setMemberSearch('');
                      setQuery('');
                      setCandidates([]);
                      setDestinationId('');
                      setTransferTarget(null);
                    }}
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
                      {id}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Pilih Laboratorium */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>Pilih Laboratorium</Text>
          {activeLabs.length === 0 ? (
            <Text style={styles.muted}>
              Belum ada laboratorium aktif pada cakupan mata kuliah ini.
            </Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}>
              {activeLabs.map((l) => {
                const active = effectiveLabId === l.id;
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => {
                      setLabId(l.id);
                      setMemberSearch('');
                      setDestinationId('');
                      setTransferTarget(null);
                    }}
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
                      {l.laboratoryCode ? `${l.laboratoryCode} · ${l.name}` : l.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* Detail Laboratorium Terpilih */}
        {selectedLab ? (
          <View style={styles.labDetailCard}>
            <View style={styles.labDetailTop}>
              <View style={styles.labDetailTitleCol}>
                <Text style={styles.labDetailName}>{selectedLab.name}</Text>
                <Text style={styles.muted}>
                  {selectedLab.building || 'Gedung belum diatur'}
                  {' · '}
                  Lantai {selectedLab.floor || '-'}
                </Text>
              </View>
              {selectedLab.laboratoryCode ? (
                <View style={styles.codeBadge}>
                  <Text style={styles.codeBadgeText}>
                    {selectedLab.laboratoryCode}
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={styles.labMetaGrid}>
              <View style={styles.labMetaPill}>
                <Ionicons
                  name="radio-outline"
                  size={13}
                  color={colors.primary}
                />
                <Text style={styles.labMetaText}>
                  Radius {selectedLab.radius} m
                </Text>
              </View>
              <View style={styles.labMetaPill}>
                <Ionicons
                  name="time-outline"
                  size={13}
                  color={colors.primary}
                />
                <Text style={styles.labMetaText}>
                  Grace period diatur secara global oleh Aslab
                </Text>
              </View>
              <View style={styles.labMetaPill}>
                <Ionicons
                  name="cash-outline"
                  size={13}
                  color={colors.primary}
                />
                <Text style={styles.labMetaText}>
                  Denda global
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* Segmented Role Tabs */}
        <View style={styles.tabsTrack} accessibilityRole="tablist">
          {(['student', 'asprak'] as const).map((r) => {
            const active = role === r;
            return (
              <Pressable
                key={r}
                onPress={() => {
                  setRole(r);
                  setMemberSearch('');
                  setQuery('');
                  setCandidates([]);
                }}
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

        {/* Pencarian Anggota */}
        <View style={styles.searchFieldWrap}>
          <Ionicons
            name="search-outline"
            size={18}
            color={colors.textSecondary}
          />
          <TextInput
            value={memberSearch}
            onChangeText={setMemberSearch}
            placeholder={`Cari ${title.toLowerCase()} (nama, email, NIM)...`}
            placeholderTextColor={colors.neutral400}
            style={styles.searchInput}
            autoCapitalize="none"
          />
          {memberSearch.length > 0 ? (
            <Pressable
              onPress={() => setMemberSearch('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian">
              <Ionicons
                name="close-circle"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>
          ) : null}
        </View>

        {/* Header Daftar & Tombol Tambah */}
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.heading}>Daftar {title} Aktif</Text>
            <Text style={styles.countSubtitle}>
              {activeMembers.length} aktif
              {transferHistory.length > 0
                ? ` · ${transferHistory.length} riwayat pindah`
                : ''}
            </Text>
          </View>
          <CustomButton
            title={`Tambah ${title}`}
            variant="primary"
            size="sm"
            fullWidth={false}
            disabled={!courseId || !effectiveLabId}
            leftIcon={<Ionicons name="add" size={16} color={colors.white} />}
            onPress={() => setModal(true)}
          />
        </View>

        {/* Daftar Anggota Aktif */}
        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>Memuat daftar {title.toLowerCase()}...</Text>
          </View>
        ) : activeMembers.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={
              memberSearch.trim()
                ? `${title} Tidak Ditemukan`
                : `Belum Ada ${title} Aktif`
            }
            description={
              memberSearch.trim()
                ? `Tidak ada anggota yang cocok dengan "${memberSearch}".`
                : effectiveLabId
                  ? `Belum ada ${title.toLowerCase()} aktif yang ditempatkan pada laboratorium ini.`
                  : 'Pilih salah satu laboratorium di atas untuk melihat daftar anggota.'
            }
          />
        ) : (
          <View style={styles.rosterPanel}>
            {activeMembers.map((item, idx) => {
              const isLast = idx === activeMembers.length - 1;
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
                    {item.transferredFrom ? (
                      <Text style={styles.transferOriginText} numberOfLines={1}>
                        Pindahan dari {resolveLabLabel(item.transferredFrom)}
                      </Text>
                    ) : null}
                    <View style={styles.memberBadgeRow}>
                      <StatusBadge
                        status="DITERIMA"
                        label="Aktif"
                        size="sm"
                      />
                    </View>
                  </View>

                  {item.status === 'active' && activeLabs.length > 1 ? (
                    <Pressable
                      onPress={() => openTransferModal(item)}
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
                  ) : null}
                </View>
              );
            })}
          </View>
        )}

        {/* Riwayat Perpindahan Anggota (Nonaktif / Transferred) */}
        {!loading && effectiveLabId ? (
          <View style={styles.historySection}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionLabel}>
                Riwayat Perpindahan ({transferHistory.length})
              </Text>
            </View>

            {transferHistory.length === 0 ? (
              <View style={styles.historyEmptyBox}>
                <Text style={styles.muted}>
                  Belum ada riwayat perpindahan {title.toLowerCase()} pada laboratorium ini.
                </Text>
              </View>
            ) : (
              <View style={styles.rosterPanel}>
                {transferHistory.map((item, idx) => {
                  const isLast = idx === transferHistory.length - 1;
                  const initial = (item.displayName || item.email || 'A')
                    .charAt(0)
                    .toUpperCase();
                  const transferTimeLabel = formatDateTime(
                    item.transferredAt || item.assignedAt,
                  );
                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.memberRow,
                        !isLast && styles.memberRowDivider,
                      ]}>
                      <View style={[styles.avatarCircle, styles.historyAvatar]}>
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
                        <Text style={styles.historyRouteText} numberOfLines={2}>
                          {resolveLabLabel(item.laboratoryId, item.laboratoryCode)}{' '}
                          → {resolveLabLabel(item.transferredTo)}
                          {transferTimeLabel ? ` · ${transferTimeLabel}` : ''}
                        </Text>
                        <View style={styles.memberBadgeRow}>
                          <StatusBadge
                            status="SELESAI"
                            label={
                              item.status === 'transferred'
                                ? 'Dipindahkan'
                                : 'Nonaktif'
                            }
                            size="sm"
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>

      {/* Modal Tambah Anggota */}
      <Modal
        visible={modal}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={closeAddModal}>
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
                onPress={closeAddModal}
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
              ) : query.trim().length < 2 ? (
                <Text style={styles.emptyCandidateText}>
                  Masukkan minimal 2 karakter untuk mencari akun.
                </Text>
              ) : null}
            </ScrollView>

            <CustomButton
              title="Tutup"
              variant="outline"
              size="md"
              disabled={busy}
              onPress={closeAddModal}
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
        onRequestClose={closeTransferModal}>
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
                onPress={closeTransferModal}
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
              {activeLabs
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
                        {l.laboratoryCode ? `${l.laboratoryCode} · ${l.name}` : l.name}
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
              {activeLabs.filter(
                (lab) => lab.id !== transferTarget?.laboratoryId,
              ).length === 0 ? (
                <Text style={styles.emptyCandidateText}>
                  Tidak ada laboratorium aktif lain yang dapat dijadikan tujuan.
                </Text>
              ) : null}
            </ScrollView>

            <View style={styles.dialogActions}>
              <View style={styles.dialogBtnCol}>
                <CustomButton
                  title="Batal"
                  variant="outline"
                  size="md"
                  disabled={busy}
                  onPress={closeTransferModal}
                />
              </View>
              <View style={styles.dialogBtnCol}>
                <CustomButton
                  title={busy ? 'Memproses...' : 'Pindahkan'}
                  variant="primary"
                  size="md"
                  loading={busy}
                  disabled={
                    busy ||
                    !destinationId ||
                    !activeLabs.some((lab) => lab.id === destinationId)
                  }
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
    headerImportBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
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
    labDetailCard: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.md,
      gap: APP_SPACING.sm,
    },
    labDetailTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    labDetailTitleCol: {
      flex: 1,
      gap: 2,
    },
    labDetailName: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.inkPrimary,
    },
    codeBadge: {
      backgroundColor: colors.softBlue,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: APP_RADIUS.pill,
    },
    codeBadgeText: {
      fontFamily: APP_FONTS.bold,
      fontSize: 11,
      color: colors.primary,
    },
    labMetaGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    labMetaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceSubtle,
      borderRadius: APP_RADIUS.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    labMetaText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.inkPrimary,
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
    historyAvatar: {
      backgroundColor: colors.surfaceSubtle,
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
    transferOriginText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.primary,
    },
    historyRouteText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.inkPrimary,
      marginTop: 2,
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
    historySection: {
      gap: APP_SPACING.sm,
      marginTop: APP_SPACING.xs,
    },
    historyEmptyBox: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.md,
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
