/**
 * @archivo: AdminRoutes.tsx
 * @módulo: Admin Pages (Routing del área de administración)
 * @función: Define el árbol de rutas del panel de administración. El landing vive en
 *   components/admin/dashboard/AdminDashboardHome.tsx.
 * @crítico: SÍ - Centro de control del sistema para administradores
 */

import React, { Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Spin } from 'antd';
import AdminDashboardHome from '@/components/admin/dashboard/AdminDashboardHome';

// ─── Lazy-loaded admin pages ──────────────────────────────────────────────────
const StudentManagementPage = React.lazy(
  () => import('./StudentManagementPage')
);
const AdminExpedientePage = React.lazy(() => import('./AdminExpedientePage'));
const TeachersPage = React.lazy(() => import('./TeachersPage'));
const FamiliesPage = React.lazy(() => import('./FamiliesPage'));
const ClassGroupsPage = React.lazy(() => import('./ClassGroupsPage'));
const SubjectsPage = React.lazy(() => import('./SubjectsPage'));
const AdminCalendarPage = React.lazy(() => import('./AdminCalendarPage'));
const AdminGradesPage = React.lazy(() => import('./AdminGradesPage'));
const CenterStatisticsPage = React.lazy(() => import('./CenterStatisticsPage'));
const EvaluationPeriodsPage = React.lazy(
  () => import('./EvaluationPeriodsPage')
);
const AcademicYearsPage = React.lazy(() => import('./AcademicYearsPage'));
const EducationalLevelsPage = React.lazy(
  () => import('./EducationalLevelsPage')
);
const EducationalResourcesPage = React.lazy(
  () => import('./EducationalResourcesPage')
);
const LessonsMainPage = React.lazy(() => import('../teacher/LessonsMainPage'));
const BlogPage = React.lazy(() => import('./BlogPage'));
const BlogManagement = React.lazy(() => import('./BlogManagement'));
const BlogViewPage = React.lazy(() => import('./BlogViewPage'));
const AdminStudentNotesPage = React.lazy(
  () => import('./AdminStudentNotesPage')
);
const ConversationsPage = React.lazy(
  () => import('../communications/ConversationsPage')
);
const GroupChatsPage = React.lazy(
  () => import('../communications/GroupChatsPage')
);
const NotificationsPage = React.lazy(
  () => import('../communications/NotificationsPage')
);
const AdminProfilePage = React.lazy(() => import('./AdminProfilePage'));
const AdminSettingsPage = React.lazy(() => import('./AdminSettingsPage'));
const MeetingsPage = React.lazy(() => import('./MeetingsPage'));
const AdminMeetingsCalendarDashboard = React.lazy(
  () => import('./meetings/AdminMeetingsCalendarDashboard')
);
const BackupManagementPage = React.lazy(() => import('./BackupManagementPage'));
const EmailNotificationsPage = React.lazy(
  () => import('./EmailNotificationsPage')
);
const EmailAutomationPage = React.lazy(() => import('./EmailAutomationPage'));
const CommunicationConfigPage = React.lazy(
  () => import('./CommunicationConfigPage')
);
const SystemAnnouncementsPage = React.lazy(
  () => import('./SystemAnnouncementsPage')
);
const CompetenciesManagementPage = React.lazy(
  () => import('./CompetenciesManagementPage')
);
const TeacherAccessManagementPage = React.lazy(
  () => import('./TeacherAccessManagementPage')
);
const ReportAccessManagerPage = React.lazy(
  () => import('./ReportAccessManagerPage')
);
const RubricsPage = React.lazy(() => import('../teacher/RubricsPage'));
const SharedRubricsPage = React.lazy(
  () => import('../teacher/SharedRubricsPage')
);
const AttendanceAnalyticsPage = React.lazy(() =>
  import('./AttendanceAnalyticsPage').then(m => ({
    default: m.AttendanceAnalyticsPage,
  }))
);
const SessionAttendancePage = React.lazy(
  () => import('./SessionAttendancePage')
);
// Staff (Claustro) pages
const StaffDashboardPage = React.lazy(() => import('./StaffDashboardPage'));
const StaffTasksPage = React.lazy(() => import('./StaffTasksPage'));
const StaffMeetingsPage = React.lazy(() => import('./StaffMeetingsPage'));
const StudentAutoReportPage = React.lazy(
  () => import('../shared/StudentAutoReportPage')
);
const BlogPermissionsAdmin = React.lazy(() => import('./BlogPermissionsAdmin'));
const CriterionAssessmentOversightPage = React.lazy(
  () => import('./CriterionAssessmentOversightPage')
);
const CriterionKnowledgeMap = React.lazy(
  () => import('./CriterionKnowledgeMap')
);
const CurriculumGenerationPage = React.lazy(
  () => import('./CurriculumGenerationPage')
);
const AcademicOrganizationPage = React.lazy(
  () => import('../shared/AcademicOrganizationPage')
);
const SchedulesPage = React.lazy(() => import('./SchedulesPage'));

const PageFallback = () => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: 300,
    }}
  >
    <Spin size='default' />
  </div>
);

const AdminRoutes: React.FC = () => {
  return (
    <>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route index element={<AdminDashboardHome />} />
          <Route path='students' element={<StudentManagementPage />} />
          <Route path='expediente' element={<AdminExpedientePage />} />
          <Route path='teachers' element={<TeachersPage />} />
          <Route path='families' element={<FamiliesPage />} />
          <Route path='class-groups' element={<ClassGroupsPage />} />
          <Route path='subjects' element={<SubjectsPage />} />
          <Route
            path='academic-organization'
            element={<AcademicOrganizationPage />}
          />
          <Route path='schedules' element={<SchedulesPage />} />
          <Route
            path='organizacion-asignaturas'
            element={<Navigate to='/admin/academic-organization' replace />}
          />
          <Route
            path='educational-levels'
            element={<EducationalLevelsPage />}
          />
          <Route
            path='educational-resources'
            element={<EducationalResourcesPage />}
          />
          <Route path='lessons/*' element={<LessonsMainPage />} />
          <Route path='blog' element={<BlogPage />} />
          <Route path='blog-management' element={<BlogManagement />} />
          <Route path='blog-view' element={<BlogViewPage />} />
          <Route path='student-notes' element={<AdminStudentNotesPage />} />
          <Route path='calendar' element={<AdminCalendarPage />} />
          <Route path='grades' element={<AdminGradesPage />} />
          <Route path='center-statistics' element={<CenterStatisticsPage />} />
          <Route path='rubrics' element={<RubricsPage />} />
          <Route path='shared-rubrics' element={<SharedRubricsPage />} />
          <Route
            path='evaluation-periods'
            element={<EvaluationPeriodsPage />}
          />
          <Route path='academic-years' element={<AcademicYearsPage />} />
          <Route path='meetings' element={<AdminMeetingsCalendarDashboard />} />
          <Route
            path='attendance-analytics'
            element={<AttendanceAnalyticsPage />}
          />
          <Route
            path='session-attendance'
            element={<SessionAttendancePage />}
          />
          <Route path='messages' element={<ConversationsPage />} />
          <Route path='group-chats' element={<GroupChatsPage />} />
          <Route path='notifications' element={<NotificationsPage />} />
          <Route
            path='email-notifications'
            element={<EmailNotificationsPage />}
          />
          <Route path='email-automation' element={<EmailAutomationPage />} />
          <Route
            path='communication-config'
            element={<CommunicationConfigPage />}
          />
          <Route
            path='system-announcements'
            element={<SystemAnnouncementsPage />}
          />
          <Route path='profile' element={<AdminProfilePage />} />
          <Route path='settings' element={<AdminSettingsPage />} />
          <Route path='backup-management' element={<BackupManagementPage />} />
          <Route
            path='reports'
            element={<StudentAutoReportPage role='admin' />}
          />
          <Route
            path='reports/:studentId'
            element={<StudentAutoReportPage role='admin' />}
          />
          <Route path='competencies' element={<CompetenciesManagementPage />} />
          {/* La tutoría se configura en la ficha canónica del grupo de clase.
              Conservamos la URL histórica como redirección para marcadores. */}
          <Route path='tutoring' element={<Navigate to='/admin/class-groups' replace />} />
          <Route
            path='teacher-access'
            element={<TeacherAccessManagementPage />}
          />
          <Route path='report-access' element={<ReportAccessManagerPage />} />
          {/* Staff (Claustro) routes */}
          <Route path='staff' element={<StaffDashboardPage />} />
          <Route path='staff/dashboard' element={<StaffDashboardPage />} />
          <Route path='staff/tasks' element={<StaffTasksPage />} />
          <Route path='staff/meetings' element={<StaffMeetingsPage />} />
          <Route path='blog-permissions' element={<BlogPermissionsAdmin />} />
          <Route
            path='criterion-assessment'
            element={<CriterionAssessmentOversightPage />}
          />
          <Route
            path='criterion-knowledge'
            element={<CriterionKnowledgeMap />}
          />
          <Route
            path='curriculum-generation'
            element={<CurriculumGenerationPage />}
          />
          <Route path='*' element={<Navigate to='/admin' replace />} />
        </Routes>
      </Suspense>
    </>
  );
};

export default AdminRoutes;
