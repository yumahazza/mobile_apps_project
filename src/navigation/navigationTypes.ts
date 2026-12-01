
/**
 * Navigation Types
 *
 * Sprint 4:
 * Navigation architecture for:
 * - Aslab
 * - Asprak
 * - Praktikan
 */

export interface NavigationProp {
  navigate: (
    screen: string,
    params?: any,
  ) => void;

  goBack: () => void;

  currentScreen: string;

  params?: any;
}

// ASLAB NAVIGATION

export type AslabScreenName =
  | 'AslabHome'
  | 'AslabDashboard'
  | 'LaboratoryManagement'
  | 'LaboratoryImport'
  | 'LaboratoryMembers'
  | 'MemberImport'
  | 'AslabFinance'
  | 'Profile'
  | 'Notifications';

// ASPRAK NAVIGATION

export type AssistantScreenName =
  | 'AssistantHome'
  | 'SessionRecap'
  | 'ScheduleList'
  | 'Profile'
  | 'SessionDetail'
  | 'SessionControl'
  | 'StudentList'
  | 'AttendanceDetail'
  | 'AttendanceStats'
  | 'LeaveApproval'
  | 'LaboratoryManagement'
  | 'Notifications'
  | 'LaboratoryMap';

// PRAKTIKAN NAVIGATION

export type StudentScreenName =
  | 'StudentHome'
  | 'ScheduleList'
  | 'StudentHistory'
  | 'LeaveRequest'
  | 'Profile'
  | 'SessionDetail'
  | 'AttendanceDetail'
  | 'Notifications'
  | 'LaboratoryMap'
  | 'StudentAttendance';

// ALL APP ROUTES

export type AppScreenName =
  | AslabScreenName
  | AssistantScreenName
  | StudentScreenName;
