import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import { ConfirmModal } from '@/components/ConfirmModal';
import { StatusBadge } from '@/components/StatusBadge';
import { AppHeader } from '@/components/AppHeader';
import { BottomNavigation } from '@/components/BottomNavigation';
import { EmptyState } from '@/components/EmptyState';
import { CustomButton } from '@/components/CustomButton';
import { InteractiveScheduleCalendar } from '@/components/InteractiveScheduleCalendar';
import { ScheduleDateTimePicker } from '@/components/ScheduleDateTimePicker';
import { NavigationProp } from '@/navigation/navigationTypes';
import {
  dateKeyToLocalDate,
  formatFullIndonesianDate,
  formatShortIndonesianDate,
  parseScheduleDateKey,
  toLocalDateKey,
} from '@/utils/scheduleDateUtils';
import { useFirestoreSchedules } from '@/hooks/useFirestoreSchedules';
import { useActiveCourses } from '@/hooks/useActiveCourses';
import { useLaboratories } from '@/hooks/useLaboratories';
import { resolveLaboratoryForSchedule } from '@/services/laboratoryService';
import { listPracticumClasses, type PracticumClassRecord } from '@/services/practicumClassService';
import type { Laboratory } from '@/types/laboratory';
import {
  createPracticumScheduleSeries,
  deletePracticumSchedule,
  getStudentDirectory,
  PracticumSchedule,
  ScheduleInput,
  StudentOption,
  updatePracticumSchedule,
} from '@/services/practicumScheduleService';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  withHexAlpha,
  type ThemeColors,
} from '@/constants/theme';

interface ScheduleScreenProps {
  navigation: NavigationProp;
}

const emptyForm = (defaultDate?: string): ScheduleInput => ({
  courseId: '',
  courseName: '',
  className: '',
  classId: '',
  room: '',
  laboratoryId: null,
  date: defaultDate || toLocalDateKey(),
  time: '08:00 - 10:00',
  enrolledStudents: [],
});

export const ScheduleScreen: React.FC<ScheduleScreenProps> = ({ navigation }) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { activeUser, activeRole, setActiveScheduleId } = useApp();
  const { schedules, loading, error } = useFirestoreSchedules(
    activeUser.id,
    activeRole,
  );
  const isAssistant = activeRole === 'assistant';
  const { courses, loading: loadingCourses, error: coursesError } = useActiveCourses();
  const { laboratories, loading: loadingLaboratories } = useLaboratories(
    isAssistant ? activeUser.id : undefined,
  );
  const todayKey = useMemo(() => toLocalDateKey(), []);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [displayedMonth, setDisplayedMonth] = useState<{
    year: number;
    month: number;
  }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const [modalVisible, setModalVisible] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<PracticumSchedule | null>(null);
  const [form, setForm] = useState<ScheduleInput>(() => emptyForm(todayKey));
  const [coursePickerExpanded, setCoursePickerExpanded] = useState(false);
  const [classPickerExpanded, setClassPickerExpanded] = useState(false);
  const [classOptions, setClassOptions] = useState<PracticumClassRecord[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const availableLaboratories = useMemo(
    () => laboratories.filter((lab) => lab.active !== false && lab.courseId === form.courseId),
    [laboratories, form.courseId],
  );

  useEffect(() => {
    let active = true;

    const timer = setTimeout(() => {
      if (!form.courseId) {
        setClassOptions([]);
        setLoadingClasses(false);
        return;
      }

      setLoadingClasses(true);

      listPracticumClasses(form.courseId)
        .then((items) => {
          if (active) setClassOptions(items);
        })
        .catch((err) => {
          if (active) {
            setFormError(
              err instanceof Error
                ? err.message
                : 'Gagal memuat master kelas.',
            );
          }
        })
        .finally(() => {
          if (active) setLoadingClasses(false);
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.courseId]);

  const [sessionCount, setSessionCount] = useState<number>(1);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PracticumSchedule | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sortedSchedules = useMemo(
    () =>
      [...schedules].sort(
        (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
      ),
    [schedules],
  );

  const scheduleCountByDate = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of schedules) {
      const key = parseScheduleDateKey(item.date);
      if (key) {
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    return counts;
  }, [schedules]);

  const selectedDateSchedules = useMemo(
    () =>
      sortedSchedules.filter(
        (item) => parseScheduleDateKey(item.date) === selectedDateKey,
      ),
    [sortedSchedules, selectedDateKey],
  );

  const handleSelectDate = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    const parsed = dateKeyToLocalDate(dateKey);
    if (
      parsed &&
      (parsed.getFullYear() !== displayedMonth.year ||
        parsed.getMonth() !== displayedMonth.month)
    ) {
      setDisplayedMonth({
        year: parsed.getFullYear(),
        month: parsed.getMonth(),
      });
    }
  };

  const handlePrevMonth = () => {
    setDisplayedMonth((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 },
    );
  };

  const handleNextMonth = () => {
    setDisplayedMonth((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 },
    );
  };

  const loadStudents = () => {
    if (!isAssistant) return;
    setLoadingStudents(true);
    getStudentDirectory()
      .then((list) => setStudents(list))
      .catch((err) =>
        Alert.alert(
          'Gagal memuat praktikan',
          err.message || 'Periksa koneksi dan izin akses.',
        ),
      )
      .finally(() => setLoadingStudents(false));
  };

  const openCreate = () => {
    setActionError(null);
    setFormError(null);
    setEditingSchedule(null);
    setCoursePickerExpanded(false);
    setClassPickerExpanded(false);
    setSessionCount(1);
    setForm(emptyForm(selectedDateKey));
    setModalVisible(true);
    loadStudents();
  };

  const openEdit = (schedule: PracticumSchedule) => {
    setActionError(null);
    setFormError(null);
    setEditingSchedule(schedule);
    setCoursePickerExpanded(false);
    setClassPickerExpanded(false);
    setSessionCount(1);
    const matchedLab = resolveLaboratoryForSchedule(schedule, laboratories);
    setForm({
      courseId: schedule.courseId ?? matchedLab?.courseId ?? '',
      courseName: schedule.courseName,
      className: schedule.className,
      classId: schedule.classId ?? '',
      room: schedule.room,
      laboratoryId: schedule.laboratoryId ?? matchedLab?.id ?? null,
      date: schedule.date,
      time: schedule.time,
      enrolledStudents: [...schedule.enrolledStudents],
    });
    setModalVisible(true);
    loadStudents();
  };

  const updateField = (field: keyof ScheduleInput, value: string) => {
    setFormError(null);
    setForm((prev) => {
      if (field !== 'room') {
        return { ...prev, [field]: value };
      }
      return { ...prev, room: value };
    });
  };

  const selectCourse = (course: { id: string; name: string }) => {
    setFormError(null);
    setCoursePickerExpanded(false);
    setForm((prev) => ({
      ...prev,
      courseId: course.id,
      courseName: course.name,
      classId: '',
      className: '',
      laboratoryId: null,
      room: '',
    }));
  };

  const selectClass = (item: PracticumClassRecord) => {
    if (item.courseId !== form.courseId || !item.active) {
      setFormError('Kelas tidak sesuai dengan mata praktikum yang dipilih.');
      return;
    }
    setFormError(null);
    setClassPickerExpanded(false);
    setForm((previous) => ({ ...previous, classId: item.id, className: item.name }));
  };

  const selectLaboratory = (lab: Laboratory) => {
    setFormError(null);
    if (!form.courseId || lab.courseId !== form.courseId) {
      setFormError('Laboratorium tidak sesuai dengan mata praktikum yang dipilih.');
      return;
    }
    setForm((prev) => {
      if (prev.laboratoryId === lab.id) {
        return { ...prev, laboratoryId: null, room: '' };
      }
      return {
        ...prev,
        laboratoryId: lab.id,
        room: lab.name,
      };
    });
  };

  const toggleStudent = (uid: string) => {
    setFormError(null);
    setForm((prev) => ({
      ...prev,
      enrolledStudents: prev.enrolledStudents.includes(uid)
        ? prev.enrolledStudents.filter((item) => item !== uid)
        : [...prev.enrolledStudents, uid],
    }));
  };

  const saveSchedule = async () => {
    if (saving) return;

    setSaving(true);
    setFormError(null);
    try {
      if (editingSchedule) {
        await updatePracticumSchedule(editingSchedule.id, form);
        handleSelectDate(form.date);
        setModalVisible(false);
        Alert.alert('Berhasil', 'Sesi praktikum berhasil diperbarui.');
      } else {
        const result = await createPracticumScheduleSeries(
          form,
          {
            uid: activeUser.id,
            name: activeUser.name,
          },
          sessionCount,
        );
        handleSelectDate(form.date);
        setModalVisible(false);
        const firstDateLabel = formatShortIndonesianDate(result.dates[0]);
        const lastDateLabel = formatShortIndonesianDate(
          result.dates[result.dates.length - 1],
        );
        Alert.alert(
          'Berhasil',
          result.dates.length > 1
            ? `${result.dates.length} sesi praktikum berhasil dijadwalkan (${firstDateLabel} s.d. ${lastDateLabel}).`
            : `Jadwal praktikum berhasil dibuat untuk ${firstDateLabel}.`,
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan jadwal.';
      setFormError(message);
      Alert.alert('Gagal menyimpan jadwal', message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (schedule: PracticumSchedule) => {
    setActionError(null);
    if (schedule.status === 'DIBUKA') {
      const message = 'Jadwal sedang dibuka. Tutup sesi terlebih dahulu sebelum menghapus.';
      setActionError(message);
      Alert.alert('Jadwal sedang dibuka', 'Tutup sesi terlebih dahulu sebelum menghapus.');
      return;
    }
    setDeleteTarget(schedule);
  };

  const executeDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deletePracticumSchedule(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Periksa izin akses.';
      setActionError(`Gagal menghapus jadwal: ${message}`);
      Alert.alert('Gagal menghapus', message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <AppHeader
        title="Jadwal Praktikum"
        subtitle={`${sortedSchedules.length} sesi terdaftar`}
        onBack={() => navigation.goBack()}
        onNotificationPress={() => navigation.navigate('Notifications')}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        {isAssistant && (
          <View style={styles.assistantToolbar}>
            <CustomButton
              title="Jadwal Baru"
              variant="primary"
              size="sm"
              fullWidth={false}
              leftIcon={<Ionicons name="add" size={16} color={colors.white} />}
              onPress={openCreate}
            />
          </View>
        )}

        <InteractiveScheduleCalendar
          displayedYear={displayedMonth.year}
          displayedMonth={displayedMonth.month}
          selectedDateKey={selectedDateKey}
          todayKey={todayKey}
          scheduleCountByDate={scheduleCountByDate}
          onSelectDate={handleSelectDate}
          onPrevMonth={handlePrevMonth}
          onNextMonth={handleNextMonth}
        />

        <View style={styles.headingRow}>
          <Text style={styles.heading} numberOfLines={2}>
            {formatFullIndonesianDate(selectedDateKey)}
          </Text>
          <View style={styles.dayCountPill}>
            <Text style={styles.dayCountText}>
              {selectedDateSchedules.length} sesi
            </Text>
          </View>
        </View>

        {!!actionError && (
          <View style={styles.formErrorBox}>
            <Ionicons
              name="alert-circle"
              size={16}
              color={colors.dangerText}
            />
            <Text style={styles.formErrorText}>{actionError}</Text>
          </View>
        )}

        {loading && (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.stateText}>Memuat jadwal...</Text>
          </View>
        )}

        {!!error && (
          <EmptyState
            icon="alert-circle-outline"
            title="Gagal Memuat Jadwal"
            description={error}
          />
        )}

        {!loading && !error && selectedDateSchedules.length === 0 && (
          <EmptyState
            icon="calendar-clear-outline"
            title="Tidak ada praktikum"
            description={`Tidak ada jadwal praktikum pada ${formatFullIndonesianDate(
              selectedDateKey,
            )}.`}
            actionTitle={isAssistant ? 'Tambah Jadwal' : undefined}
            onActionPress={isAssistant ? openCreate : undefined}
          />
        )}

        <View style={styles.list}>
          {selectedDateSchedules.map((schedule) => (
            <View
              key={schedule.id}
              style={styles.scheduleCard}>
              <Pressable
                onPress={() => {
                  setActiveScheduleId(schedule.id);
                  navigation.navigate('SessionDetail', {
                    scheduleId: schedule.id,
                  });
                }}>
                <View style={styles.cardTop}>
                  <Text style={styles.courseTitle} numberOfLines={1}>
                    {schedule.courseName}
                  </Text>
                  <StatusBadge status={schedule.status} size="sm" />
                </View>

                <Text style={styles.metaText} numberOfLines={1}>
                  {schedule.className} · {schedule.room}
                  {schedule.sessionNumber &&
                  schedule.totalSessions &&
                  schedule.totalSessions > 1
                    ? ` · Sesi ${schedule.sessionNumber}/${schedule.totalSessions}`
                    : ''}
                  {` · ${schedule.totalStudents} peserta`}
                </Text>

                <View style={styles.cardBottomRow}>
                  <View style={styles.dateRow}>
                    <Ionicons
                      name="calendar-outline"
                      size={14}
                      color={colors.textSecondary}
                    />
                    <Text style={styles.dateText}>{schedule.date}</Text>
                  </View>
                  <View style={styles.cardFooterRight}>
                    <View style={styles.timeBadge}>
                      <Text style={styles.timeText}>{schedule.time}</Text>
                    </View>
                    <View style={styles.arrowCircle}>
                      <Ionicons
                        name="arrow-forward"
                        size={14}
                        color={colors.inkPrimary}
                      />
                    </View>
                  </View>
                </View>
              </Pressable>

              {isAssistant && (
                <View style={styles.actionRow}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.editButton,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => openEdit(schedule)}>
                    <Ionicons
                      name="create-outline"
                      size={15}
                      color={colors.inkPrimary}
                    />
                    <Text style={styles.editText}>Ubah</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [
                      styles.deleteButton,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => confirmDelete(schedule)}>
                    <Ionicons
                      name="trash-outline"
                      size={15}
                      color={colors.dangerText}
                    />
                    <Text style={styles.deleteText}>Hapus</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))}
        </View>
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderCopy}>
                <Text style={styles.modalTitle}>
                  {editingSchedule ? 'Ubah Sesi Praktikum' : 'Jadwal Baru'}
                </Text>
                {editingSchedule?.sessionNumber &&
                editingSchedule?.totalSessions &&
                editingSchedule.totalSessions > 1 ? (
                  <Text style={styles.modalSubTitle}>
                    Sesi {editingSchedule.sessionNumber} dari{' '}
                    {editingSchedule.totalSessions} (perubahan hanya berlaku untuk
                    sesi ini)
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => setModalVisible(false)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Tutup"
                style={styles.closeCircleBtn}>
                <Ionicons name="close" size={20} color={colors.inkPrimary} />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Mata Praktikum (Master Aslab)</Text>
                {loadingCourses ? (
                  <ActivityIndicator color={colors.primary} />
                ) : courses.length === 0 ? (
                  <Text style={styles.labPickerEmpty}>Master mata praktikum belum tersedia. Minta Aslab membuat master course terlebih dahulu.</Text>
                ) : (
                  <>
                    <Pressable
                      onPress={() => setCoursePickerExpanded((value) => !value)}
                      style={styles.courseSelectTrigger}
                      accessibilityRole="button"
                      accessibilityLabel="Pilih mata praktikum">
                      <View style={styles.courseSelectCopy}>
                        <Text style={[styles.courseSelectText, !form.courseId && styles.courseSelectPlaceholder]}>
                          {courses.find((course) => course.id === form.courseId)?.name || 'Pilih mata praktikum'}
                        </Text>
                        {form.courseId ? <Text style={styles.courseSelectMeta}>{courses.find((course) => course.id === form.courseId)?.code || form.courseId}</Text> : null}
                      </View>
                      <Ionicons name={coursePickerExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
                    </Pressable>
                    {coursePickerExpanded ? (
                      <View style={styles.courseDropdown}>
                        {courses.map((course) => {
                          const selected = form.courseId === course.id;
                          return (
                            <Pressable key={course.id} onPress={() => selectCourse(course)} style={[styles.courseDropdownItem, selected && styles.courseDropdownItemSelected]}>
                              <View style={styles.courseSelectCopy}>
                                <Text style={styles.courseDropdownName}>{course.name}</Text>
                                <Text style={styles.courseSelectMeta}>{course.code || course.id}</Text>
                              </View>
                              {selected ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} /> : null}
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                  </>
                )}
                {coursesError ? <Text style={styles.labPickerEmpty}>{coursesError}</Text> : null}
              </View>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Kelas (Master Aslab)</Text>
                {loadingClasses ? (
                  <ActivityIndicator color={colors.primary} />
                ) : !form.courseId ? (
                  <Text style={styles.labPickerEmpty}>Pilih mata praktikum terlebih dahulu.</Text>
                ) : classOptions.length === 0 ? (
                  <Text style={styles.labPickerEmpty}>Belum ada master kelas untuk mata praktikum ini. Minta Aslab menambahkan kelas terlebih dahulu.</Text>
                ) : (
                  <>
                    <Pressable onPress={() => setClassPickerExpanded((value) => !value)} style={styles.courseSelectTrigger} accessibilityRole="button" accessibilityLabel="Pilih kelas">
                      <View style={styles.courseSelectCopy}>
                        <Text style={[styles.courseSelectText, !form.classId && styles.courseSelectPlaceholder]}>{form.className || 'Pilih kelas'}</Text>
                        {form.classId ? <Text style={styles.courseSelectMeta}>{classOptions.find((item) => item.id === form.classId)?.classCode || ''}</Text> : null}
                      </View>
                      <Ionicons name={classPickerExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
                    </Pressable>
                    {classPickerExpanded ? (
                      <View style={styles.courseDropdown}>
                        {classOptions.map((item) => {
                          const selected = form.classId === item.id;
                          return (
                            <Pressable key={item.id} onPress={() => selectClass(item)} style={[styles.courseDropdownItem, selected && styles.courseDropdownItemSelected]}>
                              <View style={styles.courseSelectCopy}>
                                <Text style={styles.courseDropdownName}>{item.name}</Text>
                                <Text style={styles.courseSelectMeta}>{item.classCode}</Text>
                              </View>
                              {selected ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} /> : null}
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                  </>
                )}
              </View>
              <View style={styles.fieldGroup}>
                <View style={styles.labPickerHeader}>
                  <Text style={styles.fieldLabel}>
                    Pilih Laboratorium (Wajib)
                  </Text>
                </View>

                {loadingLaboratories ? (
                  <ActivityIndicator color={colors.primary} />
                ) : !form.courseId ? (
                  <Text style={styles.labPickerEmpty}>Pilih mata praktikum terlebih dahulu agar daftar laboratorium tersaring sesuai course.</Text>
                ) : availableLaboratories.length === 0 ? (
                  <Text style={styles.labPickerEmpty}>
                    Belum ada laboratorium yang tersedia. Hubungi Aslab untuk menyiapkan master laboratorium sebelum membuat jadwal.
                  </Text>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.labChipsRow}>
                    {availableLaboratories.map((lab) => {
                      const isSelected = form.laboratoryId === lab.id;
                      return (
                        <Pressable
                          key={lab.id}
                          onPress={() => selectLaboratory(lab)}
                          style={[
                            styles.labChip,
                            isSelected && styles.labChipSelected,
                          ]}>
                          <Text
                            style={[
                              styles.labChipTitle,
                              isSelected && styles.labChipTitleSelected,
                            ]}
                            numberOfLines={1}>
                            {lab.name}
                          </Text>
                          <Text
                            style={[
                              styles.labChipMeta,
                              isSelected && styles.labChipMetaSelected,
                            ]}
                            numberOfLines={1}>
                            {lab.building} · {lab.radius} m
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
              <FormField
                label="Ruangan"
                value={form.room}
                onChangeText={(value) => updateField('room', value)}
                placeholder="Contoh: Lab Komputer 1"
                colors={colors}
                styles={styles}
              />
              <ScheduleDateTimePicker
                date={form.date}
                time={form.time}
                sessionCount={sessionCount}
                showSessionCount={!editingSchedule}
                onChangeDate={(value) => updateField('date', value)}
                onChangeTime={(value) => updateField('time', value)}
                onChangeSessionCount={setSessionCount}
              />
              <Text style={styles.fieldLabel}>Peserta Praktikum</Text>
              {loadingStudents ? (
                <ActivityIndicator color={colors.primary} />
              ) : students.length === 0 ? (
                <Text style={styles.stateText}>
                  Belum ada akun praktikan terdaftar.
                </Text>
              ) : (
                students.map((student) => {
                  const selected = form.enrolledStudents.includes(student.uid);
                  return (
                    <Pressable
                      key={student.uid}
                      style={[
                        styles.studentChoice,
                        selected && styles.studentChoiceSelected,
                      ]}
                      onPress={() => toggleStudent(student.uid)}>
                      <Ionicons
                        name={selected ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={selected ? colors.primary : colors.neutral400}
                      />
                      <View style={styles.studentChoiceCopy}>
                        <Text style={styles.studentChoiceName}>
                          {student.name}
                        </Text>
                        <Text style={styles.studentChoiceMeta}>
                          {student.nim || student.email || student.uid}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
              <Text style={styles.selectionHint}>
                {form.enrolledStudents.length} peserta dipilih
              </Text>
              {formError && (
                <View style={styles.formErrorBox}>
                  <Ionicons
                    name="alert-circle"
                    size={16}
                    color={colors.dangerText}
                  />
                  <Text style={styles.formErrorText}>{formError}</Text>
                </View>
              )}
              <CustomButton
                title={
                  editingSchedule
                    ? 'Simpan Perubahan'
                    : sessionCount > 1
                      ? `Simpan ${sessionCount} Sesi`
                      : 'Simpan Jadwal'
                }
                variant="primary"
                size="lg"
                loading={saving}
                disabled={saving}
                onPress={saveSchedule}
                style={styles.saveButton}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ConfirmModal
        visible={Boolean(deleteTarget)}
        title="Hapus Jadwal?"
        subtitle="Jadwal yang dihapus tidak dapat dipulihkan."
        details={
          deleteTarget
            ? {
                courseName: deleteTarget.courseName,
                className: deleteTarget.className,
                time: `${deleteTarget.date} · ${deleteTarget.time}`,
                room: deleteTarget.room,
              }
            : undefined
        }
        confirmText="Ya, Hapus"
        cancelText="Batal"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={executeDelete}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />

      <BottomNavigation
        role={activeRole}
        activeTab="ScheduleList"
        onTabChange={(tabKey) => navigation.navigate(tabKey)}
      />
    </SafeAreaView>
  );
};

const FormField: React.FC<{
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}> = ({ label, value, onChangeText, placeholder, colors, styles }) => (
  <View style={styles.fieldGroup}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.neutral400}
      style={styles.input}
      autoCapitalize="sentences"
    />
  </View>
);

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.xs,
      paddingBottom: APP_SPACING.xxl,
    },
    assistantToolbar: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: APP_SPACING.sm,
      marginBottom: APP_SPACING.md,
    },
    headingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
      marginBottom: APP_SPACING.md,
    },
    dayCountPill: {
      backgroundColor: colors.accentAlt,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: APP_RADIUS.pill,
    },
    dayCountText: {
      fontFamily: APP_FONTS.monoBold,
      fontSize: 10,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.accentAltInk,
    },
    heading: {
      fontFamily: APP_FONTS.extraBold,
      fontSize: 16,
      color: colors.inkPrimary,
      flex: 1,
    },
    list: {
      gap: APP_SPACING.sm,
    },
    scheduleCard: {
      padding: APP_SPACING.lg,
      borderRadius: APP_RADIUS.card,
      backgroundColor: withHexAlpha(colors.neutral100, 0.78),
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
      marginBottom: 4,
    },
    courseTitle: {
      flex: 1,
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.inkPrimary,
    },
    metaText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
      marginBottom: APP_SPACING.sm,
    },
    cardBottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    dateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    dateText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
    },
    cardFooterRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    timeBadge: {
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: APP_RADIUS.pill,
    },
    timeText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 11,
      color: colors.inkPrimary,
    },
    arrowCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionRow: {
      flexDirection: 'row',
      gap: 10,
      marginTop: APP_SPACING.md,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      paddingTop: APP_SPACING.md,
    },
    editButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
    },
    editText: {
      fontFamily: APP_FONTS.bold,
      color: colors.inkPrimary,
      fontSize: 12,
    },
    deleteButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.dangerSoft,
    },
    deleteText: {
      fontFamily: APP_FONTS.bold,
      color: colors.dangerText,
      fontSize: 12,
    },
    stateBox: {
      alignItems: 'center',
      padding: APP_SPACING.xl,
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
      marginBottom: APP_SPACING.md,
    },
    stateText: {
      fontFamily: APP_FONTS.medium,
      color: colors.textSecondary,
      fontSize: 13,
      textAlign: 'center',
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'flex-end',
    },
    modalCard: {
      maxHeight: '90%',
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      backgroundColor: colors.background,
      padding: APP_SPACING.xl,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: APP_SPACING.md,
    },
    modalHeaderCopy: {
      flex: 1,
    },
    modalTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 19,
      color: colors.inkPrimary,
    },
    modalSubTitle: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    closeCircleBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fieldGroup: {
      marginBottom: 12,
    },
    fieldLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.inkPrimary,
      marginBottom: 6,
    },
    input: {
      fontFamily: APP_FONTS.regular,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: APP_RADIUS.md,
      paddingHorizontal: 14,
      paddingVertical: 11,
      color: colors.inkPrimary,
      backgroundColor: colors.white,
      fontSize: 14,
    },
    studentChoice: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 12,
      gap: 10,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 6,
    },
    studentChoiceSelected: {
      backgroundColor: colors.softBlue,
      borderColor: colors.primary,
    },
    studentChoiceCopy: {
      flex: 1,
    },
    studentChoiceName: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    studentChoiceMeta: {
      fontFamily: APP_FONTS.regular,
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 1,
    },
    selectionHint: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 6,
      marginBottom: 10,
    },
    courseSelectTrigger: {
      minHeight: 50,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    courseSelectCopy: {
      flex: 1,
      gap: 2,
    },
    courseSelectText: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    courseSelectPlaceholder: {
      color: colors.textSecondary,
      fontFamily: APP_FONTS.regular,
    },
    courseSelectMeta: {
      fontFamily: APP_FONTS.regular,
      fontSize: 11,
      color: colors.textSecondary,
    },
    courseDropdown: {
      marginTop: 6,
      borderRadius: APP_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.white,
      overflow: 'hidden',
    },
    courseDropdownItem: {
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    courseDropdownItemSelected: {
      backgroundColor: colors.softBlue,
    },
    courseDropdownName: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    labPickerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    manageLabLink: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.primary,
    },
    labPickerEmpty: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 17,
    },
    labChipsRow: {
      flexDirection: 'row',
      gap: 8,
      paddingBottom: 2,
    },
    labChip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      minWidth: 140,
      maxWidth: 200,
    },
    labChipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    labChipTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    labChipTitleSelected: {
      color: colors.white,
    },
    labChipMeta: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 2,
    },
    labChipMetaSelected: {
      color: colors.nordicBreeze,
    },
    formErrorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.dangerSoft,
      borderRadius: APP_RADIUS.md,
      paddingHorizontal: APP_SPACING.md,
      paddingVertical: APP_SPACING.sm,
      marginBottom: APP_SPACING.sm,
    },
    formErrorText: {
      flex: 1,
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      lineHeight: 17,
      color: colors.dangerText,
    },
    saveButton: {
      marginTop: 6,
      marginBottom: 16,
    },
    pressed: {
      opacity: 0.78,
    },
  });

export default ScheduleScreen;
