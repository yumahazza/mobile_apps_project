
import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';

import { useApp } from '@/context/AppContext';
import { useActiveCourses } from '@/hooks/useActiveCourses';
import { useLaboratories } from '@/hooks/useLaboratories';

import { BottomNavigation } from '@/components/BottomNavigation';

import {
  commitLaboratoryBulkImport,
  normalizeLaboratoryName,
} from '@/services/laboratoryService';

import { resolveNotificationNavigation } from '@/services/notificationTriggerRules';

import { AslabDashboardScreen } from '@/screens/aslab/AslabDashboardScreen';

import {
  LaboratoryImportScreen,
  type CourseScopeOption,
} from '@/screens/aslab/LaboratoryImportScreen';

import { LaboratoryMembersScreen } from '@/screens/aslab/LaboratoryMembersScreen';
import { MemberImportScreen } from '@/screens/aslab/MemberImportScreen';
import { CourseManagementScreen } from '@/screens/aslab/CourseManagementScreen';
import { ClassManagementScreen } from '@/screens/aslab/ClassManagementScreen';
import { AslabFinanceScreen } from '@/screens/aslab/AslabFinanceScreen';
import { GlobalFinePolicyScreen } from '@/screens/aslab/GlobalFinePolicyScreen';

import { LaboratoryManagementScreen } from '@/screens/assistant/LaboratoryManagementScreen';

import { NotificationScreen } from '@/screens/shared/NotificationScreen';
import { ProfileScreen } from '@/screens/shared/ProfileScreen';

import type {
  NavigationProp,
  AslabScreenName,
} from '@/navigation/navigationTypes';

interface Props {
  courseIds: string[];
}

interface ScreenEntry {
  screen: AslabScreenName;
  params?: Record<string, any>;
}

// SELURUH SCREEN YANG BISA DIAKSES ASLAB
const VALID_ASLAB_SCREENS = new Set<AslabScreenName>([
  'AslabHome',
  'AslabDashboard',
  'LaboratoryManagement',
  'LaboratoryImport',
  'LaboratoryMembers',
  'MemberImport',
  'CourseManagement',
  'ClassManagement',
  'GlobalFinePolicy',
  'AslabFinance',
  'Profile',
  'Notifications',
]);

// ROOT TAB ASLAB
const ASLAB_ROOT_TABS = new Set<AslabScreenName>([
  'AslabDashboard',
  'LaboratoryManagement',
  'LaboratoryMembers',
  'Profile',
]);

// MENENTUKAN TAB AKTIF
function getAslabTab(
  screen: AslabScreenName,
): AslabScreenName | null {
  switch (screen) {
    case 'AslabDashboard':
    case 'AslabHome':
    case 'AslabFinance':
      return 'AslabDashboard';

    case 'LaboratoryManagement':
    case 'LaboratoryImport':
      return 'LaboratoryManagement';

    case 'LaboratoryMembers':
    case 'MemberImport':
      return 'LaboratoryMembers';

    case 'CourseManagement':
    case 'ClassManagement':
    case 'GlobalFinePolicy':
      return 'AslabDashboard';

    case 'Profile':
      return 'Profile';

    default:
      return null;
  }
}

// NORMALISASI ROUTE
function normalizeAslabScreen(screen: string): AslabScreenName {
  if (!VALID_ASLAB_SCREENS.has(screen as AslabScreenName)) {
    return 'AslabDashboard';
  }

  if (screen === 'AslabHome') {
    return 'AslabDashboard';
  }

  return screen as AslabScreenName;
}

// ROOT SCREEN
function createRootEntry(_courseId: string): ScreenEntry {
  return { screen: 'AslabDashboard', params: { courseId: 'all' } };
}

export const AslabStack: React.FC<Props> = ({ courseIds }) => {
  const {
    activeUser,
    activeRole,
    pendingNotificationPayload,
    clearPendingNotificationPayload,
  } = useApp();

  // NORMALISASI COURSE IDS
  const scopedCourseIds = useMemo(
    () =>
      Array.from(
        new Set(
          courseIds.filter(
            (id) => typeof id === 'string' && id.trim().length > 0,
          ),
        ),
      ),
    [courseIds],
  );

  const defaultCourseId = scopedCourseIds[0] ?? '';

  // RIWAYAT NAVIGASI
  const [history, setHistory] = useState<ScreenEntry[]>(() => [
    createRootEntry(defaultCourseId),
  ]);

  // SCOPE LABORATORIUM
  const labScopeOptions = useMemo(
    () => ({
      courseIds: scopedCourseIds,
      includeArchived: true,
    }),
    [scopedCourseIds],
  );

  const { laboratories } = useLaboratories(
    activeUser.id,
    labScopeOptions,
  );
  const { courses } = useActiveCourses();

  // OPSI MATA KULIAH UNTUK BULK IMPORT
  const courseOptions = useMemo<CourseScopeOption[]>(() => {
    const courseNameById = new Map(courses.map((course) => [course.id, course.name]));
    return scopedCourseIds.map((id) => ({
      id,
      name: courseNameById.get(id) || id,
    }));
  }, [courses, scopedCourseIds]);

  // KODE LABORATORIUM YANG SUDAH ADA
  const existingCodesByCourse = useMemo<Record<string, string[]>>(
    () => {
      const grouped: Record<string, string[]> = {};

      for (const lab of laboratories) {
        if (!lab.courseId || !lab.laboratoryCode) {
          continue;
        }

        if (!grouped[lab.courseId]) {
          grouped[lab.courseId] = [];
        }

        grouped[lab.courseId].push(
          normalizeLaboratoryName(
            lab.laboratoryCode,
          ).toUpperCase(),
        );
      }

      return grouped;
    },
    [laboratories],
  );

  // PENANGANAN PUSH NOTIFICATION
  useEffect(() => {
    if (!pendingNotificationPayload) {
      return undefined;
    }

    const timer = setTimeout(() => {
      const target = resolveNotificationNavigation(
        pendingNotificationPayload,
        'aslab',
      );

      const nextScreen = normalizeAslabScreen(
        target.screen,
      );

      setHistory((previous) => {
        const current =
          previous[previous.length - 1] ??
          createRootEntry(defaultCourseId);

        const currentCourseId = String(
          current.params?.courseId ?? defaultCourseId,
        );

        const previousTab = [...previous]
          .reverse()
          .map((entry) =>
            getAslabTab(normalizeAslabScreen(entry.screen)),
          )
          .find(
            (tab): tab is AslabScreenName => tab !== null,
          ) ?? 'AslabDashboard';

        const nextParams = {
          courseId: currentCourseId,
          ...(target.params ?? {}),
          ...(nextScreen === 'Notifications'
            ? { fromTab: previousTab }
            : {}),
        };

        return [
          ...previous,
          {
            screen: nextScreen,
            params: nextParams,
          },
        ];
      });

      clearPendingNotificationPayload();
    }, 0);

    return () => clearTimeout(timer);
  }, [
    pendingNotificationPayload,
    clearPendingNotificationPayload,
    defaultCourseId,
  ]);

  // SCREEN AKTIF
  const currentEntry =
    history[history.length - 1] ??
    createRootEntry(defaultCourseId);

  const currentScreen = normalizeAslabScreen(
    currentEntry.screen,
  );

  // MENENTUKAN TAB NAVBAR AKTIF
  const previousTab = [...history.slice(0, -1)]
    .reverse()
    .map((entry) =>
      getAslabTab(normalizeAslabScreen(entry.screen)),
    )
    .find(
      (tab): tab is AslabScreenName => tab !== null,
    );

  const activeTab =
    getAslabTab(currentScreen) ??
    previousTab ??
    'AslabDashboard';

  // PARAMETER SCREEN
  const entryCourseId = String(
    currentEntry.params?.courseId ?? '',
  );

  const resolvedCourseId = ['AslabDashboard', 'AslabFinance'].includes(currentScreen) && entryCourseId === 'all'
    ? 'all'
    : scopedCourseIds.includes(entryCourseId) ? entryCourseId : defaultCourseId;

  const resolvedParams = {
    ...(currentEntry.params ?? {}),
    courseId: resolvedCourseId,
    canGoBack: history.length > 1,
  };

  // NAVIGATION OBJECT
  const navigation: NavigationProp = {
    currentScreen,
    params: resolvedParams,

    navigate: (
      screen: string,
      params?: Record<string, any>,
    ) => {
      const targetScreen = normalizeAslabScreen(screen);

      const nextParams = {
        courseId:
          typeof params?.courseId === 'string'
            ? params.courseId
            : ['AslabDashboard', 'AslabFinance'].includes(targetScreen) ? 'all' : resolvedParams.courseId,
        ...params,
      };

      // SIMPAN TAB ASAL SAAT MEMBUKA NOTIFIKASI
      const finalParams =
        targetScreen === 'Notifications'
          ? {
              ...nextParams,
              fromTab: activeTab,
            }
          : nextParams;

      // ROOT TAB: RESET NAVIGATION STACK
      if (ASLAB_ROOT_TABS.has(targetScreen)) {
        setHistory([
          {
            screen: targetScreen,
            params: nextParams,
          },
        ]);

        return;
      }

      setHistory((previous) => {
        const last = previous[previous.length - 1];

        // Jika screen sama, perbarui parameternya.
        if (last?.screen === targetScreen) {
          return [
            ...previous.slice(0, -1),
            {
              screen: targetScreen,
              params: finalParams,
            },
          ];
        }

        return [
          ...previous,
          {
            screen: targetScreen,
            params: finalParams,
          },
        ];
      });
    },

    // KEMBALI KE HALAMAN SEBELUMNYA
    goBack: () => {
      setHistory((previous) => {
        if (previous.length > 1) {
          return previous.slice(0, -1);
        }

        return [createRootEntry(defaultCourseId)];
      });
    },
  };

  // GUARD ROLE
  if (activeRole !== 'aslab') {
    return null;
  }

  return (
    <View style={styles.container}>

      {/* DASHBOARD */}
      {currentScreen === 'AslabDashboard' && (
        <AslabDashboardScreen
          navigation={navigation}
        />
      )}

      {/* PENGELOLAAN LABORATORIUM */}
      {currentScreen === 'LaboratoryManagement' && (
        <LaboratoryManagementScreen
          navigation={navigation}
        />
      )}

      {/* IMPORT MASTER LABORATORIUM */}
      {currentScreen === 'LaboratoryImport' && (
        <LaboratoryImportScreen
          navigation={navigation}
          courses={courseOptions}
          initialCourseId={String(
            resolvedParams.courseId ?? defaultCourseId,
          )}
          existingCodesByCourse={existingCodesByCourse}
          onCommitRows={(
            targetCourseId,
            payloads,
            draftRows,
          ) =>
            commitLaboratoryBulkImport(
              targetCourseId,
              payloads,
              draftRows,
              {
                uid: activeUser.id,
                role: activeRole,
                courseIds: scopedCourseIds,
              },
            )
          }
        />
      )}

      {/* DISTRIBUSI ANGGOTA */}
      {currentScreen === 'LaboratoryMembers' && (
        <LaboratoryMembersScreen
          navigation={navigation}
        />
      )}

      {/* IMPORT ANGGOTA */}
      {currentScreen === 'MemberImport' && (
        <MemberImportScreen
          navigation={navigation}
        />
      )}

      {/* MASTER MATA PRAKTIKUM */}
      {currentScreen === 'CourseManagement' && (
        <CourseManagementScreen navigation={navigation} />
      )}

      {/* RIWAYAT KEUANGAN */}
      {currentScreen === 'AslabFinance' && (
        <AslabFinanceScreen navigation={navigation} />
      )}

      {/* MASTER KELAS */}
      {currentScreen === 'ClassManagement' && (
        <ClassManagementScreen navigation={navigation} />
      )}

      {/* KEBIJAKAN PRESENSI GLOBAL */}
      {currentScreen === 'GlobalFinePolicy' && (
        <GlobalFinePolicyScreen navigation={navigation} />
      )}

      {/* PROFIL */}
      {currentScreen === 'Profile' && (
        <ProfileScreen
          navigation={navigation}
        />
      )}

      {/* NOTIFIKASI */}
      {currentScreen === 'Notifications' && (
        <NotificationScreen
          navigation={navigation}
        />
      )}

      {/* NAVBAR TERPUSAT UNTUK SEMUA HALAMAN ASLAB KECUALI PROFIL.
          Profil sudah merender BottomNavigation secara internal. */}
      {currentScreen !== 'Profile' && (
        <BottomNavigation
          role={activeRole}
          activeTab={activeTab}
          onTabChange={(tabKey) =>
            navigation.navigate(tabKey)
          }
        />
      )}

    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default AslabStack;
