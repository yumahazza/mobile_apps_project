import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useApp } from '@/context/AppContext';
import { resolveNotificationNavigation } from '@/services/notificationTriggerRules';
import { StudentHomeScreen } from '@/screens/student/StudentHomeScreen';
import { StudentHistoryScreen } from '@/screens/student/StudentHistoryScreen';
import { LeaveRequestScreen } from '@/screens/student/LeaveRequestScreen';
import { ScheduleScreen } from '@/screens/shared/ScheduleScreen';
import { SessionDetailScreen } from '@/screens/shared/SessionDetailScreen';
import { AttendanceDetailScreen } from '@/screens/shared/AttendanceDetailScreen';
import { ProfileScreen } from '@/screens/shared/ProfileScreen';
import { NotificationScreen } from '@/screens/shared/NotificationScreen';
import { LaboratoryMapScreen } from '@/screens/shared/LaboratoryMapScreen';
import { StudentAttendanceScreen } from '@/screens/student/StudentAttendanceScreen';
import { FineListScreen } from '@/screens/student/FineListScreen';
import { FineDetailScreen } from '@/screens/student/FineDetailScreen';
import { PaymentHistoryScreen } from '@/screens/student/PaymentHistoryScreen';
import { NavigationProp, StudentScreenName } from '@/navigation/navigationTypes';

interface ScreenEntry {
  screen: StudentScreenName;
  params?: any;
}

export const StudentStack: React.FC = () => {
  const {
    pendingNotificationPayload,
    clearPendingNotificationPayload,
    setActiveScheduleId,
  } = useApp();
  const [history, setHistory] = useState<ScreenEntry[]>([
    { screen: 'StudentHome' },
  ]);

  useEffect(() => {
    if (!pendingNotificationPayload) return undefined;

    const timer = setTimeout(() => {
      const target = resolveNotificationNavigation(
        pendingNotificationPayload,
        'student',
        { availableScreens: ['FineList', 'FineDetail', 'PaymentHistory'] },
      );
      if (target.params?.scheduleId) {
        setActiveScheduleId(target.params.scheduleId);
      }

      setHistory((prev) => [
        ...prev,
        {
          screen: target.screen as StudentScreenName,
          params: target.params,
        },
      ]);
      clearPendingNotificationPayload();
    }, 0);

    return () => clearTimeout(timer);
  }, [
    pendingNotificationPayload,
    clearPendingNotificationPayload,
    setActiveScheduleId,
  ]);

  const currentEntry = history[history.length - 1] || { screen: 'StudentHome' };
  const currentScreen = currentEntry.screen;
  const currentParams = currentEntry.params;

  const ROOT_TABS: StudentScreenName[] = [
    'StudentHome',
    'ScheduleList',
    'StudentHistory',
    'Profile',
    'LaboratoryMap',
  ];

  const navigation: NavigationProp = {
    currentScreen,
    params: currentParams,
    navigate: (screen: string, params?: any) => {
      const targetScreen = screen as StudentScreenName;
      if (ROOT_TABS.includes(targetScreen)) {
        // Tab switch
        setHistory([{ screen: targetScreen, params }]);
      } else {
        // Push sub-screen
        setHistory((prev) => [...prev, { screen: targetScreen, params }]);
      }
    },
    goBack: () => {
      setHistory((prev) => {
        if (prev.length > 1) {
          return prev.slice(0, prev.length - 1);
        }
        return [{ screen: 'StudentHome' }];
      });
    },
  };

  return (
    <View style={styles.container}>
      {currentScreen === 'StudentHome' && (
        <StudentHomeScreen navigation={navigation} />
      )}
      {currentScreen === 'ScheduleList' && (
        <ScheduleScreen navigation={navigation} />
      )}
      {currentScreen === 'StudentHistory' && (
        <StudentHistoryScreen navigation={navigation} />
      )}
      {currentScreen === 'Profile' && (
        <ProfileScreen navigation={navigation} />
      )}
      {currentScreen === 'SessionDetail' && (
        <SessionDetailScreen navigation={navigation} />
      )}
      {currentScreen === 'AttendanceDetail' && (
        <AttendanceDetailScreen navigation={navigation} />
      )}
      {currentScreen === 'Notifications' && (
        <NotificationScreen navigation={navigation} />
      )}
      {currentScreen === 'LaboratoryMap' && (
        <LaboratoryMapScreen navigation={navigation} />
      )}
      {currentScreen === 'LeaveRequest' && (
        <LeaveRequestScreen navigation={navigation} />
      )}
      {currentScreen === 'StudentAttendance' && (
        <StudentAttendanceScreen navigation={navigation} />
      )}
      {currentScreen === 'FineList' && (
        <FineListScreen navigation={navigation} />
      )}
      {currentScreen === 'FineDetail' && (
        <FineDetailScreen navigation={navigation} />
      )}
      {currentScreen === 'PaymentHistory' && (
        <PaymentHistoryScreen navigation={navigation} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default StudentStack;
