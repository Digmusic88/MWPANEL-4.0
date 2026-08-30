/**
 * @archivo: StudentRoutes.tsx
 * @módulo: Student Pages (Routing del área de estudiante)
 * @función: Define el árbol de rutas del portal de estudiantes. El landing vive en
 *   components/student/dashboard/StudentDashboardHome.tsx.
 * @crítico: SÍ - Portal principal de estudiantes del sistema educativo
 */

import React, { Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { Spin } from 'antd'
import StudentDashboardHome from '../../components/student/dashboard/StudentDashboardHome'

// ─── Lazy-loaded student pages ────────────────────────────────────────────────
const TasksPage = React.lazy(() => import('./TasksPage'))
const StudentGradesPage = React.lazy(() => import('./StudentGradesPage'))
const TestYourselfGradesPage = React.lazy(() => import('./TestYourselfGradesPage'))
const StudentCalendarPage = React.lazy(() => import('./StudentCalendarPage'))
const StudentSchedulePage = React.lazy(() => import('./StudentSchedulePage'))
const EducationalResourcesPage = React.lazy(() => import('./EducationalResourcesPage'))
const BlogPage = React.lazy(() => import('./BlogPage'))
const ProfilePage = React.lazy(() => import('./ProfilePage'))
const SettingsPage = React.lazy(() => import('./SettingsPage'))
const StudentCompetenciesPage = React.lazy(() => import('./StudentCompetenciesPage'))
const ConversationsPage = React.lazy(() => import('../communications/ConversationsPage'))
const NotificationsPage = React.lazy(() => import('../communications/NotificationsPage'))
const GroupChatsPage = React.lazy(() => import('../communications/GroupChatsPage'))
const MisApuntesPageNew = React.lazy(() => import('./MisApuntesPageNew'))
const SharedNotesPage = React.lazy(() => import('./SharedNotesPage'))
const StudentExpedientePage = React.lazy(() => import('./StudentExpedientePage'))

const PageFallback = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 300 }}>
    <Spin size="default" />
  </div>
)

const StudentRoutes: React.FC = () => {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route index element={<StudentDashboardHome />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="grades" element={<StudentGradesPage />} />
        <Route path="test-yourself" element={<TestYourselfGradesPage />} />
        <Route path="schedule" element={<StudentSchedulePage />} />
        <Route path="calendar" element={<StudentCalendarPage />} />
        <Route path="educational-resources" element={<EducationalResourcesPage />} />
        <Route path="blog" element={<BlogPage />} />
        <Route path="competencies" element={<StudentCompetenciesPage />} />
        <Route path="messages" element={<ConversationsPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="group-chats" element={<GroupChatsPage />} />
        <Route path="mis-apuntes" element={<MisApuntesPageNew />} />
        <Route path="apuntes-compartidos" element={<SharedNotesPage />} />
        <Route path="expediente" element={<StudentExpedientePage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Routes>
    </Suspense>
  )
}

export default StudentRoutes
