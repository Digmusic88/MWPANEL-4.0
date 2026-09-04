/**
 * @archivo: FamilyRoutes.tsx
 * @módulo: Family Pages (Routing del área de familia)
 * @función: Define el árbol de rutas del portal de familias. El landing vive en
 *   components/family/dashboard/FamilyDashboardHome.tsx.
 * @crítico: SÍ - Portal principal de familias del sistema educativo
 */

import React, { Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { Spin } from 'antd'
import FamilyDashboardHome from '@/components/family/dashboard/FamilyDashboardHome'

// ─── Lazy-loaded family pages ─────────────────────────────────────────────────
const ConversationsPage = React.lazy(() => import('../communications/ConversationsPage'))
const NotificationsPage = React.lazy(() => import('../communications/NotificationsPage'))
const GroupChatsPage = React.lazy(() => import('../communications/GroupChatsPage'))
const AttendancePage = React.lazy(() => import('./AttendancePage'))
const ActivitiesPage = React.lazy(() => import('./ActivitiesPage'))
const FamilySubjectTasksPage = React.lazy(() => import('./FamilySubjectTasksPage'))
const TasksPage = React.lazy(() => import('./TasksPage'))
const FamilyGradesPage = React.lazy(() => import('./FamilyGradesPage'))
const FamilyCalendarPageSimple = React.lazy(() => import('./FamilyCalendarPageSimple'))
const FamilyProfilePage = React.lazy(() => import('./FamilyProfilePage'))
const FamilySettingsPage = React.lazy(() => import('./FamilySettingsPage'))
const MyChildrenPage = React.lazy(() => import('./MyChildrenPage'))
const BlogPage = React.lazy(() => import('./BlogPage'))
const MeetingsPage = React.lazy(() => import('./MeetingsPage'))
const StudentNotesPage = React.lazy(() => import('./StudentNotesPage'))
const FamilyExpedientePage = React.lazy(() => import('./FamilyExpedientePage'))
const FamilySeguimientoPage = React.lazy(() => import('./FamilySeguimientoPage'))
const FamilySchedulePage = React.lazy(() => import('./FamilySchedulePage'))

const PageFallback = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 300 }}>
    <Spin size="default" />
  </div>
)

const FamilyRoutes: React.FC = () => (
  <Suspense fallback={<PageFallback />}>
    <Routes>
      <Route index element={<FamilyDashboardHome />} />
      <Route path="my-children" element={<MyChildrenPage />} />
      <Route path="grades" element={<FamilyGradesPage />} />
      <Route path="messages" element={<ConversationsPage />} />
      <Route path="notifications" element={<NotificationsPage />} />
      <Route path="group-chats" element={<GroupChatsPage />} />
      <Route path="meetings" element={<MeetingsPage />} />
      <Route path="attendance" element={<AttendancePage />} />
      <Route path="seguimiento" element={<FamilySeguimientoPage />} />
      <Route path="activities" element={<ActivitiesPage />} />
      <Route path="subject-tasks" element={<FamilySubjectTasksPage />} />
      <Route path="tasks" element={<TasksPage />} />
      <Route path="student-notes" element={<StudentNotesPage />} />
      <Route path="expediente" element={<FamilyExpedientePage />} />
      <Route path="blog" element={<BlogPage />} />
      <Route path="calendar" element={<FamilyCalendarPageSimple />} />
      <Route path="schedule" element={<FamilySchedulePage />} />
      <Route path="profile" element={<FamilyProfilePage />} />
      <Route path="settings" element={<FamilySettingsPage />} />
    </Routes>
  </Suspense>
)

export default FamilyRoutes
