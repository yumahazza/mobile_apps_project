import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { AppHeader } from '@/components/AppHeader';
import { BulkImportPreview } from '@/components/BulkImportPreview';
import { CustomButton } from '@/components/CustomButton';
import { ResponsiveContainer } from '@/components/ResponsiveContainer';
import type { NavigationProp } from '@/navigation/navigationTypes';
import type {
  BulkCommitItemOutcome,
  BulkImportColumn,
  BulkImportDraftRow,
  BulkRowValidator,
} from '@/types/bulkImport';
import { useBulkImport } from '@/hooks/useBulkImport';
import { importLaboratoryMembers } from '@/services/laboratoryMembershipService';
import { useAppTheme } from '@/context/ThemeContext';
import { showMessage } from '@/services/dialogService';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

type MemberCsvRow = Record<string, string> & {
  laboratoryCode: string;
  email: string;
  nim: string;
};
type MemberRole = 'student' | 'asprak';

const schemas = {
  student: {
    file: 'template_praktikan.csv',
    headers: ['laboratoryCode', 'email', 'nim'] as const,
    columns: [
      {
        key: 'laboratoryCode',
        label: 'Kode Laboratorium',
        required: true,
        inputType: 'code' as const,
        placeholder: 'Contoh: LAB-KOM-01',
      },
      {
        key: 'email',
        label: 'Email Akun',
        required: true,
        inputType: 'email' as const,
        placeholder: 'praktikan@kampus.ac.id',
      },
      {
        key: 'nim',
        label: 'NIM',
        required: true,
        inputType: 'text' as const,
        placeholder: '220001',
      },
    ] as BulkImportColumn<MemberCsvRow>[],
  },
  asprak: {
    file: 'template_asprak.csv',
    headers: ['laboratoryCode', 'email'] as const,
    columns: [
      {
        key: 'laboratoryCode',
        label: 'Kode Laboratorium',
        required: true,
        inputType: 'code' as const,
        placeholder: 'Contoh: LAB-KOM-01',
      },
      {
        key: 'email',
        label: 'Email Akun',
        required: true,
        inputType: 'email' as const,
        placeholder: 'asprak@kampus.ac.id',
      },
    ] as BulkImportColumn<MemberCsvRow>[],
  },
};

const normalize = (key: keyof MemberCsvRow & string, value: string) =>
  key === 'laboratoryCode' ? value.trim().toUpperCase() : value.trim();

const makeValidator =
  (role: MemberRole): BulkRowValidator<MemberCsvRow> =>
  (row, index, all) => {
    const fieldErrors: Partial<Record<keyof MemberCsvRow, string>> = {};
    const messages: string[] = [];
    if (!row.laboratoryCode.trim()) {
      fieldErrors.laboratoryCode = 'Kode laboratorium wajib diisi.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim())) {
      fieldErrors.email = 'Masukkan email yang valid.';
    }
    if (role === 'student' && !row.nim.trim()) {
      fieldErrors.nim = 'NIM wajib diisi untuk Praktikan.';
    }
    const normalizedEmail = row.email.trim().toLowerCase();
    if (
      normalizedEmail &&
      all.some(
        (other, i) =>
          i !== index &&
          other.email.trim().toLowerCase() === normalizedEmail,
      )
    ) {
      fieldErrors.email =
        fieldErrors.email ||
        'Email terduplikasi dalam file (1 anggota hanya boleh aktif di 1 laboratorium per mata praktikum).';
    }
    Object.values(fieldErrors).forEach((err) => {
      if (err) messages.push(err);
    });
    return {
      valid: Object.keys(fieldErrors).length === 0 && messages.length === 0,
      fieldErrors,
      messages,
    };
  };

interface Props {
  navigation: NavigationProp;
}

export const MemberImportScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { activeUser } = useApp();
  const availableCourseIds = useMemo(
    () => (Array.isArray(activeUser.courseIds) ? activeUser.courseIds.filter(Boolean) : []),
    [activeUser.courseIds],
  );
  const paramCourseId = String(navigation.params?.courseId ?? '').trim();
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
  const [role, setRole] = useState<MemberRole>('student');
  const schema = schemas[role];
  const validator = useMemo(() => makeValidator(role), [role]);

  const importer = useBulkImport<MemberCsvRow>({
    requiredHeaders: schema.headers,
    validateRow: validator,
    normalizeCell: normalize,
    templateFileName: schema.file,
    getTemplateCsvContent: () =>
      `${schema.headers.join(',')}\nLAB-A,akun@example.com${role === 'student' ? ',123456789' : ''}\n`,
    idPrefix: `${role}-import`,
  });

  const download = async () => {
    const r = await importer.downloadTemplate();
    if (!r.ok) showMessage('Template gagal diunduh', r.message || '');
  };

  const pick = async () => {
    const r = await importer.pickCsvFile();
    if (!r) return;
  };

  const confirm = async (_rows: BulkImportDraftRow<MemberCsvRow>[]) => {
    if (!courseId) {
      showMessage(
        'Cakupan belum tersedia',
        'Pilih mata kuliah Aslab terlebih dahulu.',
      );
      return;
    }
    const result = await importer.runCommit(async (ready) => {
      const response = await importLaboratoryMembers({
        courseId,
        memberRole: role,
        rows: ready.map((x) => ({
          laboratoryCode: x.data.laboratoryCode.trim().toUpperCase(),
          email: x.data.email.trim().toLowerCase(),
          ...(role === 'student' ? { nim: x.data.nim.trim() } : {}),
        })),
      });
      return ready.map((item, i) => {
        const expectedRowIndex = i + 1;
        const remote = response.outcomes.find(
          (o) => o.rowIndex === expectedRowIndex,
        );
        return {
          localId: item.localId,
          success: Boolean(remote?.success),
          message:
            remote?.message ||
            (remote?.success
              ? 'Tersimpan'
              : 'Server tidak memberikan hasil untuk baris ini.'),
        } as BulkCommitItemOutcome;
      });
    });
    if (result) {
      showMessage(
        result.failedCount ? 'Impor sebagian' : 'Impor berhasil',
        `${result.succeededCount} berhasil, ${result.failedCount} gagal.`,
      );
    }
  };

  const roleLabel = role === 'student' ? 'Praktikan' : 'Asprak';

  const headerControls = (
    <View style={styles.controlCard}>
      {/* Pemilih Mata Kuliah bila > 1 */}
      {availableCourseIds.length > 1 ? (
        <View style={styles.courseScopeWrap}>
          <Text style={styles.courseScopeLabel}>Mata Kuliah Cakupan</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.courseChipRow}>
            {availableCourseIds.map((id) => {
              const active = id === courseId;
              return (
                <Pressable
                  key={id}
                  disabled={importer.submitting}
                  onPress={() => {
                    setSelectedCourseId(id);
                    importer.reset();
                  }}
                  style={[
                    styles.courseChip,
                    active && styles.courseChipActive,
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

      {/* Mode Switcher: Praktikan vs Asprak */}
      <View style={styles.tabsTrack} accessibilityRole="tablist">
        {(['student', 'asprak'] as const).map((r) => {
          const active = role === r;
          return (
            <Pressable
              key={r}
              onPress={() => {
                setRole(r);
                importer.reset();
              }}
              disabled={importer.submitting}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {r === 'student' ? 'Import Praktikan' : 'Import Asprak'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.metaInfoBlock}>
        <Text style={styles.metaTitle}>
          Mata Kuliah: {courseId || 'Belum dipilih'}
        </Text>
        <Text style={styles.metaDesc}>
          File {schema.file} · Kolom wajib: {schema.headers.join(', ')}
        </Text>
      </View>

      <View style={styles.actionRow}>
        <CustomButton
          title="Unduh Template"
          variant="secondary"
          size="md"
          fullWidth={false}
          loading={importer.downloadingTemplate}
          disabled={importer.downloadingTemplate || importer.submitting}
        leftIcon={
          !importer.downloadingTemplate ? (
            <Ionicons
              name="download-outline"
              size={18}
              color={colors.tetsuKon}
            />
          ) : undefined
        }
        onPress={download}
        style={styles.halfBtn}
      />

      <CustomButton
        title={
          importer.rows.length > 0 ? 'Ganti File CSV' : 'Pilih File CSV'
        }
        variant="primary"
        size="md"
        fullWidth={false}
        loading={importer.pickingFile}
        disabled={importer.pickingFile || importer.submitting}
        leftIcon={
          !importer.pickingFile ? (
            <Ionicons
              name="folder-open-outline"
              size={18}
              color={colors.white}
            />
          ) : undefined
        }
        onPress={pick}
        style={styles.halfBtn}
      />
    </View>

    {importer.parseError ? (
      <View style={styles.errorBanner}>
        <Ionicons
          name="alert-circle-outline"
          size={18}
          color={colors.dangerText}
        />
          <Text style={styles.errorText}>{importer.parseError}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <ResponsiveContainer>
      <AppHeader
        title="Import Anggota"
        subtitle="Alur terpisah untuk Praktikan dan Asprak"
        onBack={() => navigation.goBack()}
      />

      <BulkImportPreview<MemberCsvRow>
        rows={importer.rows}
        columns={schema.columns}
        validateRow={validator}
        onRowChange={importer.onRowChange}
        onAcceptChange={importer.onAcceptChange}
        onConfirm={confirm}
        summary={importer.summary}
        lastCommitResult={importer.lastCommitResult}
        submitting={importer.submitting}
        confirmDisabled={!courseId}
        confirmDisabledReason={
          !courseId
            ? 'Pilih cakupan mata kuliah Aslab sebelum menyimpan data impor.'
            : null
        }
        entityLabel={roleLabel}
        fileName={importer.fileName}
        onReset={importer.reset}
        listHeaderExtra={headerControls}
        emptyTitle={`Belum Ada Draft ${roleLabel}`}
        emptyDescription={`Unduh ${schema.file}, isi daftar ${roleLabel.toLowerCase()} sesuai format, lalu pilih file CSV untuk meninjau baris.`}
        emptyActionTitle="Pilih File CSV"
        onEmptyActionPress={pick}
      />
    </ResponsiveContainer>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    controlCard: {
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 1,
      borderColor: colors.border,
      padding: APP_SPACING.lg,
      gap: APP_SPACING.md,
    },
    courseScopeWrap: {
      gap: APP_SPACING.xs,
    },
    courseScopeLabel: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      color: colors.textSecondary,
    },
    courseChipRow: {
      gap: APP_SPACING.sm,
    },
    courseChip: {
      minHeight: 38,
      paddingHorizontal: APP_SPACING.md,
      paddingVertical: APP_SPACING.xs,
      borderRadius: APP_RADIUS.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSubtle,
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
    tabsTrack: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceSubtle,
      borderRadius: APP_RADIUS.md,
      padding: 4,
      gap: 4,
    },
    tab: {
      flex: 1,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: APP_RADIUS.sm,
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
    metaInfoBlock: {
      gap: 2,
    },
    metaTitle: {
      fontFamily: APP_FONTS.semiBold,
      fontSize: 13,
      color: colors.inkPrimary,
    },
    metaDesc: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    actionRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: APP_SPACING.sm,
    },
    halfBtn: {
      flex: 1,
      minWidth: 145,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: APP_SPACING.sm,
      padding: APP_SPACING.md,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.errorSoft,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
    },
    errorText: {
      flex: 1,
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      lineHeight: 18,
      color: colors.dangerText,
    },
  });

export default MemberImportScreen;
