import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { AppHeader } from '@/components/AppHeader';
import { CustomButton } from '@/components/CustomButton';
import { EmptyState } from '@/components/EmptyState';
import type { NavigationProp } from '@/navigation/navigationTypes';
import {
  createAslabCourse,
  listAslabCourses,
  updateAslabCourse,
  type AslabCourseRecord,
} from '@/services/aslabAdminService';
import { APP_COLORS, APP_FONTS, APP_RADIUS, APP_SPACING } from '@/constants/theme';

interface Props { navigation: NavigationProp }

export const CourseManagementScreen: React.FC<Props> = ({ navigation }) => {
  const { activeUser, setActiveUser } = useApp();
  const [courses, setCourses] = useState<AslabCourseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<AslabCourseRecord | null>(null);
  const [courseId, setCourseId] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      setCourses(await listAslabCourses());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat master mata praktikum.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);

    return () => clearTimeout(timer);
  }, [load]);

  const openCreate = (record?: AslabCourseRecord) => {
    setEditing(record ?? null);
    setCourseId(record?.id ?? '');
    setName(record?.name ?? '');
    setCode(record?.code ?? '');
    setModalVisible(true);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      if (editing && !editing.needsSetup) {
        await updateAslabCourse(editing.id, { name, code });
      } else {
        const created = await createAslabCourse({ courseId, name, code });
        const previous = Array.isArray(activeUser.courseIds) ? activeUser.courseIds : [];
        setActiveUser({
          ...activeUser,
          courseIds: Array.from(new Set([...previous, created.id])),
        });
      }
      setModalVisible(false);
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan master mata praktikum.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item: AslabCourseRecord) => {
    try {
      await updateAslabCourse(item.id, { active: !item.active });
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status mata praktikum.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <AppHeader title="Master Mata Praktikum" subtitle="Dikelola oleh Aslab" onBack={() => navigation.goBack()} />
      <View style={styles.content}>
        <View style={styles.introCard}>
          <Ionicons name="book-outline" size={22} color={APP_COLORS.primary} />
          <Text style={styles.introText}>
            Tambahkan mata praktikum yang menjadi tanggung jawabmu. Mata praktikum yang dibuat otomatis masuk ke cakupan akun Aslab ini dan tersedia sebagai pilihan bagi Asprak saat membuat jadwal.
          </Text>
        </View>
        <CustomButton title="Tambah Mata Praktikum" onPress={() => openCreate()} leftIcon={<Ionicons name="add" size={18} color={APP_COLORS.white} />} />
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {loading ? (
          <View style={styles.loading}><ActivityIndicator color={APP_COLORS.primary} /><Text style={styles.muted}>Memuat master...</Text></View>
        ) : courses.length === 0 ? (
          <EmptyState icon="book-outline" title="Belum ada mata praktikum" description="Tambahkan master mata praktikum untuk mulai mengelola laboratorium dan jadwal." actionTitle="Tambah Mata Praktikum" onActionPress={() => openCreate()} />
        ) : (
          <FlatList
            data={courses}
            keyExtractor={(item) => item.id}
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); void load(true); }}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <View style={styles.courseCard}>
                <View style={styles.courseMain}>
                  <Text style={styles.courseName}>{item.name || item.id}</Text>
                  <Text style={styles.courseMeta}>ID: {item.id}{item.code ? ` · Kode: ${item.code}` : ''}</Text>
                  <Text style={[styles.status, item.needsSetup ? styles.statusWarning : item.active ? styles.statusActive : styles.statusInactive]}>
                    {item.needsSetup ? 'Master belum dilengkapi' : item.active ? 'Aktif' : 'Diarsipkan'}
                  </Text>
                </View>
                <View style={styles.actions}>
                  <Pressable onPress={() => openCreate(item)} style={styles.actionButton} accessibilityRole="button" accessibilityLabel="Edit mata praktikum">
                    <Ionicons name={item.needsSetup ? 'create-outline' : 'pencil-outline'} size={19} color={APP_COLORS.primary} />
                  </Pressable>
                  {!item.needsSetup ? (
                    <Pressable onPress={() => void toggleActive(item)} style={styles.actionButton} accessibilityRole="button" accessibilityLabel={item.active ? 'Arsipkan mata praktikum' : 'Aktifkan mata praktikum'}>
                      <Ionicons name={item.active ? 'archive-outline' : 'refresh-outline'} size={19} color={APP_COLORS.inkPrimary} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            )}
          />
        )}
      </View>

      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editing ? (editing.needsSetup ? 'Lengkapi Master' : 'Edit Mata Praktikum') : 'Tambah Mata Praktikum'}</Text>
            <Text style={styles.label}>ID Mata Praktikum {editing?.needsSetup ? '(dipertahankan)' : '(opsional)'}</Text>
            <TextInput value={courseId} onChangeText={setCourseId} editable={!editing} placeholder="contoh: data-mining" autoCapitalize="none" style={[styles.input, !!editing && styles.inputDisabled]} />
            <Text style={styles.label}>Nama Mata Praktikum</Text>
            <TextInput value={name} onChangeText={setName} placeholder="Contoh: Data Mining" style={styles.input} />
            <Text style={styles.label}>Kode Mata Praktikum (opsional)</Text>
            <TextInput value={code} onChangeText={setCode} placeholder="Contoh: IF2211" autoCapitalize="characters" style={styles.input} />
            <Text style={styles.hint}>ID bersifat tetap setelah dibuat agar relasi jadwal dan laboratorium tidak berubah.</Text>
            <View style={styles.modalActions}>
              <CustomButton title="Batal" variant="outline" onPress={() => setModalVisible(false)} style={styles.modalButton} />
              <CustomButton title="Simpan" onPress={() => void save()} loading={saving} disabled={!name.trim()} style={styles.modalButton} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: APP_COLORS.background },
  content: { flex: 1, paddingHorizontal: APP_SPACING.lg, paddingBottom: APP_SPACING.lg, gap: APP_SPACING.md },
  introCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: APP_COLORS.softBlue, padding: APP_SPACING.md, borderRadius: APP_RADIUS.lg },
  introText: { flex: 1, color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.regular, fontSize: 13, lineHeight: 19 },
  list: { gap: APP_SPACING.sm, paddingBottom: 24 },
  courseCard: { backgroundColor: APP_COLORS.white, borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: APP_RADIUS.lg, padding: APP_SPACING.md, flexDirection: 'row', alignItems: 'center', gap: 10 },
  courseMain: { flex: 1, gap: 4 },
  courseName: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.bold, fontSize: 15 },
  courseMeta: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 11 },
  status: { fontFamily: APP_FONTS.semiBold, fontSize: 11, marginTop: 2 },
  statusActive: { color: APP_COLORS.success },
  statusInactive: { color: APP_COLORS.textMuted },
  statusWarning: { color: APP_COLORS.warning },
  actions: { flexDirection: 'row', gap: 6 },
  actionButton: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: APP_COLORS.border, alignItems: 'center', justifyContent: 'center' },
  loading: { padding: 28, alignItems: 'center', gap: 8 },
  muted: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 12 },
  errorText: { color: APP_COLORS.dangerText, fontFamily: APP_FONTS.medium, fontSize: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.48)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: APP_COLORS.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: APP_SPACING.lg, gap: 9 },
  modalTitle: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.bold, fontSize: 18, marginBottom: 5 },
  label: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.semiBold, fontSize: 12, marginTop: 5 },
  input: { minHeight: 46, borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: APP_RADIUS.md, paddingHorizontal: 12, color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.regular, fontSize: 14 },
  inputDisabled: { backgroundColor: APP_COLORS.neutral100, color: APP_COLORS.textSecondary },
  hint: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 11, lineHeight: 16 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  modalButton: { flex: 1 },
});

export default CourseManagementScreen;
