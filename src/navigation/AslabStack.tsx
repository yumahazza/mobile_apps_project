
import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';

import { useApp } from '@/context/AppContext';
import { useLaboratories } from '@/hooks/useLaboratories';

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
  'AslabFinance',
  'Profile',
  'Notifications',
]);

// NORMALISASI ROUTE
function normalizeAslabScreen(screen: string): AslabScreenName {
  if (!VALID_ASLAB_SCREENS.has(screen as AslabScreenName)) {
    return 'AslabDashboard';
  }

  if (screen === 'AslabHome' || screen === 'AslabFinance') {
    return 'AslabDashboard';
  }

  return screen as AslabScreenName;
}

// ROOT SCREEN
function createRootEntry(courseId: string): ScreenEntry {
  return {
    screen: 'AslabDashboard',
    params: {
      courseId,
    },
  };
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

  // OPSI MATA KULIAH UNTUK BULK IMPORT
  const courseOptions = useMemo<CourseScopeOption[]>(
    () =>
      scopedCourseIds.map((id) => ({
        id,
        name: id,
      })),
    [scopedCourseIds],
  );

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

        const nextParams = {
          courseId: currentCourseId,
          ...(target.params ?? {}),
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

  // PARAMETER SCREEN
  const entryCourseId = String(
    currentEntry.params?.courseId ?? '',
  );

  const resolvedCourseId = scopedCourseIds.includes(
    entryCourseId,
  )
    ? entryCourseId
    : defaultCourseId;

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
            : resolvedParams.courseId,

        ...params,
      };

      // DASHBOARD ADALAH ROOT NAVIGATION
      if (targetScreen === 'AslabDashboard') {
        setHistory([
          {
            screen: 'AslabDashboard',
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
              params: nextParams,
            },
          ];
        }

        return [
          ...previous,
          {
            screen: targetScreen,
            params: nextParams,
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
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default AslabStack;
