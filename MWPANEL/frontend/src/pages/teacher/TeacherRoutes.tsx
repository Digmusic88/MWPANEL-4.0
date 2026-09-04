/**
 * @archivo: TeacherRoutes.tsx
 * @módulo: Teacher Pages (Routing)
 * @función: Define el árbol de rutas del área de profesor (~60 sub-rutas)
 * @crítico: SÍ - Extraído de TeacherDashboard.tsx para separar routing del shell/landing
 * @relacionado_con: TeacherDashboard.tsx (host), components/teacher/dashboard/TeacherDashboardHome.tsx (landing)
 */

import React, { Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { Spin } from 'antd'
import TeacherDashboardHome from '../../components/teacher/dashboard/TeacherDashboardHome'

// ─── Lazy-loaded teacher pages ────────────────────────────────────────────────
const TeacherSchedulePage = React.lazy(() => import('./TeacherSchedulePage'))
const TeacherCalendarPage = React.lazy(() => import('./TeacherCalendarPage'))
const ConversationsPage = React.lazy(() => import('../communications/ConversationsPage'))
const NotificationsPage = React.lazy(() => import('../communications/NotificationsPage'))
const GroupChatsPage = React.lazy(() => import('../communications/GroupChatsPage'))
const AttendancePage = React.lazy(() => import('./AttendancePage'))
const ActivitiesPage = React.lazy(() => import('./ActivitiesPage'))
const TasksDashboard = React.lazy(() => import('./TasksDashboard'))
const TaskGradingPageWithRubric = React.lazy(() => import('./TaskGradingPageWithRubric'))
const TeacherGradebookPage = React.lazy(() => import('./TeacherGradebookPage'))
const TeacherEvaluationSessionsPage = React.lazy(() => import('./TeacherEvaluationSessionsPage'))
const TeacherPlanificacionPage = React.lazy(() => import('./TeacherPlanificacionPage'))
const RubricsPageWithFolders = React.lazy(() => import('./RubricsPageWithFolders'))
const SharedRubricsPage = React.lazy(() => import('./SharedRubricsPage'))
const EducationalResourcesPage = React.lazy(() => import('./EducationalResourcesPage'))
const BlogPage = React.lazy(() => import('./BlogPage'))
const SharedNotesPage = React.lazy(() => import('./SharedNotesPage'))
const AssignmentsPage = React.lazy(() => import('./AssignmentsPage'))
const LessonsMainPage = React.lazy(() => import('./LessonsMainPage'))
const TeacherProfilePage = React.lazy(() => import('./TeacherProfilePage'))
const TeacherSettingsPage = React.lazy(() => import('./TeacherSettingsPage'))
const TeacherStaffTasksPage = React.lazy(() => import('./TeacherStaffTasksPage'))
const TeacherStaffMeetingsPage = React.lazy(() => import('./TeacherStaffMeetingsPage'))
const CoordinationPage = React.lazy(() => import('./CoordinationPage'))
const MeetingsPage = React.lazy(() => import('./MeetingsPage'))
const TeacherTodoPage = React.lazy(() => import('./TeacherTodoPage'))
const DuaDashboardPage = React.lazy(() => import('./DuaDashboardPage'))
const DuaAnalyticsPage = React.lazy(() => import('./DuaAnalyticsPage'))
const DuaAccommodationsPage = React.lazy(() => import('./DuaAccommodationsPage'))
const DuaReportsPage = React.lazy(() => import('./DuaReportsPage'))
const DuaConfigPage = React.lazy(() => import('./DuaConfigPage'))
const AccommodationTemplatesPage = React.lazy(() => import('./AccommodationTemplatesPage'))
const EffectivenessEvaluationPage = React.lazy(() => import('./EffectivenessEvaluationPage'))
const DuaProfileManager = React.lazy(() => import('../dua/DuaProfileManager'))
const TeacherClassesPage = React.lazy(() => import('./TeacherClassesPage'))
const TeacherClassDetailPage = React.lazy(() => import('./TeacherClassDetailPage'))
const TeacherSubjectStudentsPage = React.lazy(() => import('./TeacherSubjectStudentsPage'))
const TeacherStudentsPage = React.lazy(() => import('./TeacherStudentsPage'))
const TeacherStudentDetailPage = React.lazy(() => import('./TeacherStudentDetailPage'))
const TaskAttachmentsPage = React.lazy(() => import('./TaskAttachmentsPage'))
const StudentReportsPage = React.lazy(() => import('./StudentReportsPage'))
const TeacherReportRequestsPage = React.lazy(() => import('./TeacherReportRequestsPage'))
const TutorReportsDashboardPage = React.lazy(() => import('./TutorReportsDashboardPage'))
const StudentReportsSummaryPage = React.lazy(() => import('./StudentReportsSummaryPage'))
const StudentAutoReportPage = React.lazy(() => import('../shared/StudentAutoReportPage'))
const CriterionAssessmentPage = React.lazy(() => import('./CriterionAssessmentPage'))
const AcademiaTareasPage = React.lazy(() => import('./AcademiaTareasPage'))
const AcademicOrganizationPage = React.lazy(() => import('../shared/AcademicOrganizationPage'))

const PageFallback = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 300 }}>
    <Spin size="default" />
  </div>
)

const TeacherRoutes: React.FC = () => {
  return (
    <Suspense fallback={<PageFallback />}>
    <Routes>
      <Route index element={<TeacherDashboardHome />} />
      <Route path="classes" element={<TeacherClassesPage />} />
      <Route path="groups" element={<AcademicOrganizationPage />} />
      <Route path="class/:classId" element={<TeacherClassDetailPage />} />
      <Route path="subject-students" element={<TeacherSubjectStudentsPage />} />
      <Route path="students" element={<TeacherStudentsPage />} />
      <Route path="student/:studentId" element={<TeacherStudentDetailPage />} />
      <Route path="student/:studentId/reports" element={<StudentReportsPage />} />
      <Route path="report-requests" element={<TeacherReportRequestsPage />} />
      <Route path="tutor-reports" element={<TutorReportsDashboardPage />} />
      <Route path="student-reports/:studentId" element={<StudentReportsSummaryPage />} />
      <Route path="auto-report" element={<StudentAutoReportPage role="teacher" />} />
      <Route path="auto-report/:studentId" element={<StudentAutoReportPage role="teacher" />} />
      <Route path="schedule" element={<TeacherSchedulePage />} />
      <Route path="calendar" element={<TeacherCalendarPage />} />
      <Route path="attendance" element={<AttendancePage />} />
      <Route path="activities" element={<ActivitiesPage />} />
      {/* TasksPage retirada: el Cuaderno del Profesor la sustituye. Redirigimos para que
          los enlaces existentes a /teacher/tasks aterricen en el cuaderno (patrón igual
          que /teacher/grades y /teacher/centralized-grades). */}
      <Route path="tasks" element={<Navigate to="/teacher/cuaderno" replace />} />
      <Route path="tasks-dashboard" element={<TasksDashboard />} />
      <Route path="tasks/:taskId/submissions/:submissionId/grade" element={<TaskGradingPageWithRubric />} />
      {/* Páginas de notas unificadas en el Cuaderno del Profesor (sin duplicados) */}
      <Route path="grades" element={<Navigate to="/teacher/cuaderno" replace />} />
      <Route path="centralized-grades" element={<Navigate to="/teacher/cuaderno" replace />} />
      <Route path="cuaderno" element={<TeacherGradebookPage />} />
      <Route path="test-yourself" element={<Navigate to="/teacher/cuaderno?tab=test-yourself" replace />} />
      <Route path="evaluation-sessions" element={<TeacherEvaluationSessionsPage />} />
      <Route path="planificacion" element={<TeacherPlanificacionPage />} />
      <Route path="rubrics" element={<RubricsPageWithFolders />} />
      <Route path="shared-rubrics" element={<SharedRubricsPage />} />
      <Route path="educational-resources" element={<EducationalResourcesPage />} />
      <Route path="blog" element={<BlogPage />} />
      <Route path="shared-notes" element={<SharedNotesPage />} />
      <Route path="assignments" element={<AssignmentsPage />} />
      <Route path="lessons/*" element={<LessonsMainPage />} />
      <Route path="coordination" element={<CoordinationPage />} />
      <Route path="meetings" element={<MeetingsPage />} />
      <Route path="dua" element={<DuaDashboardPage />} />
      <Route path="dua/analytics" element={<DuaAnalyticsPage />} />
      <Route path="dua/accommodations" element={<DuaAccommodationsPage />} />
      <Route path="dua/accommodations/new" element={<DuaAccommodationsPage />} />
      <Route path="dua/templates" element={<AccommodationTemplatesPage />} />
      <Route path="dua/reports" element={<DuaReportsPage />} />
      <Route path="dua/effectiveness" element={<EffectivenessEvaluationPage />} />
      <Route path="dua/effectiveness/new" element={<EffectivenessEvaluationPage />} />
      <Route path="dua/profiles" element={<DuaProfileManager />} />
      <Route path="dua/profiles/new" element={<DuaProfileManager />} />
      <Route path="dua/config" element={<DuaConfigPage />} />
      <Route path="dua/profile/:studentId" element={<DuaProfileManager />} />
      <Route path="task-attachments" element={<TaskAttachmentsPage />} />
      <Route path="task-attachments/:taskId" element={<TaskAttachmentsPage />} />
      <Route path="todo" element={<TeacherTodoPage />} />
      <Route path="messages" element={<ConversationsPage />} />
      <Route path="notifications" element={<NotificationsPage />} />
      <Route path="communications" element={<ConversationsPage />} />
      <Route path="group-chats" element={<GroupChatsPage />} />
      <Route path="profile" element={<TeacherProfilePage />} />
      <Route path="settings" element={<TeacherSettingsPage />} />
      {/* Staff (Claustro) routes */}
      <Route path="staff/tasks" element={<TeacherStaffTasksPage />} />
      <Route path="staff/meetings" element={<TeacherStaffMeetingsPage />} />
      <Route path="criterion-assessment" element={<CriterionAssessmentPage />} />
      <Route path="academia/tareas" element={<AcademiaTareasPage />} />
    </Routes>
    </Suspense>
  )
}

export default TeacherRoutes
