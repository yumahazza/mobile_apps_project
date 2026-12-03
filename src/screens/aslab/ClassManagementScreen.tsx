import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { AppHeader } from '@/components/AppHeader';
import { CustomButton } from '@/components/CustomButton';
import { EmptyState } from '@/components/EmptyState';
import type { NavigationProp } from '@/navigation/navigationTypes';
import { listAslabCourses, type AslabCourseRecord } from '@/services/aslabAdminService';
import {
  createPracticumClass,
  listPracticumClasses,
  updatePracticumClass,
  type PracticumClassRecord,
} from '@/services/practicumClassService';
import { APP_COLORS, APP_FONTS, APP_RADIUS, APP_SPACING } from '@/constants/theme';

interface Props { navigation: NavigationProp }

export const ClassManagementScreen: React.FC<Props> = ({ navigation }) => {
  const [courses, setCourses] = useState<AslabCourseRecord[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState(String(navigation.params?.courseId ?? ''));
  const [classes, setClasses] = useState<PracticumClassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<PracticumClassRecord | null>(null);
  const [classCode, setClassCode] = useState('');
  const [name, setName] = useState('');

  const activeCourses = useMemo(() => courses.filter((item) => item.active && !item.needsSetup), [courses]);

  const loadCourses = useCallback(async () => {
    const items = await listAslabCourses();
    setCourses(items);
    setSelectedCourseId((current) => {
      if (current && items.some((item) => item.id === current && item.active && !item.needsSetup)) return current;
      return items.find((item) => item.active && !item.needsSetup)?.id ?? '';
    });
  }, []);

  const loadClasses = useCallback(async () => {
    if (!selectedCourseId) {
      setClasses([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setClasses(await listPracticumClasses(selectedCourseId, true));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat master kelas.');
    } finally {
      setLoading(false);
    }
  }, [selectedCourseId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCourses().catch((err) => {
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat mata praktikum.',
        );
      });
    }, 0);

    return () => clearTimeout(timer);
  }, [loadCourses]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadClasses();
    }, 0);

    return () => clearTimeout(timer);
  }, [loadClasses]);

  const openCreate = (item?: PracticumClassRecord) => {
    setEditing(item ?? null);
    setClassCode(item?.classCode ?? '');
    setName(item?.name ?? '');
    setError('');
    setModalVisible(true);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      if (editing) {
        await updatePracticumClass(editing.id, { name });
      } else {
        await createPracticumClass({ courseId: selectedCourseId, classCode, name });
      }
      setModalVisible(false);
      await loadClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan master kelas.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item: PracticumClassRecord) => {
    try {
      await updatePracticumClass(item.id, { active: !item.active });
      await loadClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status kelas.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <AppHeader title="Master Kelas" subtitle="Kelas terhubung ke mata praktikum" onBack={() => navigation.goBack()} />
      <View style={styles.content}>
        <View style={styles.infoCard}>
          <Ionicons name="school-outline" size={22} color={APP_COLORS.primary} />
          <Text style={styles.infoText}>Aslab membuat master kelas untuk setiap mata praktikum. Asprak memilih kelas dari daftar ini saat menyusun jadwal. Kelas tidak dapat dipilih untuk course yang berbeda.</Text>
        </View>
        <Text style={styles.label}>Mata Praktikum</Text>
        {activeCourses.length === 0 ? (
          <EmptyState icon="book-outline" title="Master mata praktikum belum tersedia" description="Buat atau lengkapi master mata praktikum terlebih dahulu." actionTitle="Kelola Mata Praktikum" onActionPress={() => navigation.navigate('CourseManagement')} />
        ) : (
          <View style={styles.courseChips}>
            {activeCourses.map((course) => {
              const selected = course.id === selectedCourseId;
              return (
                <Pressable key={course.id} onPress={() => setSelectedCourseId(course.id)} style={[styles.courseChip, selected && styles.courseChipActive]}>
                  <Text style={[styles.courseChipText, selected && styles.courseChipTextActive]}>{course.name}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {activeCourses.length > 0 ? <CustomButton title="Tambah Kelas" onPress={() => openCreate()} leftIcon={<Ionicons name="add" size={18} color={APP_COLORS.white} />} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {loading ? (
          <View style={styles.loading}><ActivityIndicator color={APP_COLORS.primary} /><Text style={styles.muted}>Memuat kelas...</Text></View>
        ) : classes.length === 0 && activeCourses.length > 0 ? (
          <EmptyState icon="people-outline" title="Belum ada kelas" description="Tambahkan kelas untuk mata praktikum yang dipilih." actionTitle="Tambah Kelas" onActionPress={() => openCreate()} />
        ) : (
          <FlatList
            data={classes}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <View style={styles.classCard}>
                <View style={styles.classMain}>
                  <Text style={styles.className}>{item.name}</Text>
                  <Text style={styles.classMeta}>Kode {item.classCode} · {item.courseId}</Text>
                  <Text style={[styles.status, item.active ? styles.active : styles.inactive]}>{item.active ? 'Aktif' : 'Diarsipkan'}</Text>
                </View>
                <View style={styles.actions}>
                  <Pressable onPress={() => openCreate(item)} style={styles.actionButton} accessibilityRole="button" accessibilityLabel="Ubah nama kelas">
                    <Ionicons name="pencil-outline" size={18} color={APP_COLORS.primary} />
                  </Pressable>
                  <Pressable onPress={() => void toggleActive(item)} style={styles.actionButton} accessibilityRole="button" accessibilityLabel={item.active ? 'Arsipkan kelas' : 'Aktifkan kelas'}>
                    <Ionicons name={item.active ? 'archive-outline' : 'refresh-outline'} size={18} color={APP_COLORS.inkPrimary} />
                  </Pressable>
                </View>
              </View>
            )}
          />
        )}
      </View>
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editing ? 'Ubah Nama Kelas' : 'Tambah Master Kelas'}</Text>
            <Text style={styles.label}>Kode Kelas</Text>
            <TextInput value={classCode} onChangeText={setClassCode} editable={!editing} autoCapitalize="characters" placeholder="Contoh: A" style={[styles.input, editing && styles.disabledInput]} />
            <Text style={styles.label}>Nama Kelas</Text>
            <TextInput value={name} onChangeText={setName} placeholder="Contoh: Kelas A" style={styles.input} />
            <Text style={styles.hint}>Kode kelas tidak dapat diubah setelah dibuat agar referensi jadwal tetap stabil. Untuk menonaktifkan kelas, gunakan tombol arsip.</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.modalActions}>
              <CustomButton title="Batal" variant="outline" onPress={() => setModalVisible(false)} style={styles.modalButton} />
              <CustomButton title="Simpan" onPress={() => void save()} loading={saving} disabled={!name.trim() || (!editing && !classCode.trim())} style={styles.modalButton} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: APP_COLORS.background },
  content: { flex: 1, padding: APP_SPACING.lg, gap: APP_SPACING.md },
  infoCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: APP_COLORS.softBlue, padding: APP_SPACING.md, borderRadius: APP_RADIUS.lg },
  infoText: { flex: 1, color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.regular, fontSize: 13, lineHeight: 19 },
  label: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.semiBold, fontSize: 12 },
  courseChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  courseChip: { borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: APP_COLORS.white },
  courseChipActive: { backgroundColor: APP_COLORS.primary, borderColor: APP_COLORS.primary },
  courseChipText: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.medium, fontSize: 12 },
  courseChipTextActive: { color: APP_COLORS.white },
  list: { gap: 8, paddingBottom: 28 },
  classCard: { backgroundColor: APP_COLORS.white, borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: APP_RADIUS.lg, padding: APP_SPACING.md, flexDirection: 'row', alignItems: 'center', gap: 10 },
  classMain: { flex: 1, gap: 4 },
  className: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.bold, fontSize: 15 },
  classMeta: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 11 },
  status: { fontFamily: APP_FONTS.semiBold, fontSize: 11 },
  active: { color: APP_COLORS.success },
  inactive: { color: APP_COLORS.textMuted },
  actions: { flexDirection: 'row', gap: 6 },
  actionButton: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: APP_COLORS.border, alignItems: 'center', justifyContent: 'center' },
  loading: { padding: 28, alignItems: 'center', gap: 8 },
  muted: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 12 },
  error: { color: APP_COLORS.dangerText, fontFamily: APP_FONTS.medium, fontSize: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.48)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: APP_COLORS.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: APP_SPACING.lg, gap: 9 },
  modalTitle: { color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.bold, fontSize: 18 },
  input: { minHeight: 46, borderWidth: 1, borderColor: APP_COLORS.border, borderRadius: APP_RADIUS.md, paddingHorizontal: 12, color: APP_COLORS.inkPrimary, fontFamily: APP_FONTS.regular, fontSize: 14 },
  disabledInput: { backgroundColor: APP_COLORS.neutral100, color: APP_COLORS.textSecondary },
  hint: { color: APP_COLORS.textSecondary, fontFamily: APP_FONTS.regular, fontSize: 11, lineHeight: 16 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  modalButton: { flex: 1 },
});

export default ClassManagementScreen;
