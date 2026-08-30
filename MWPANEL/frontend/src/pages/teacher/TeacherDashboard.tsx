/**
 * @archivo: TeacherDashboard.tsx
 * @módulo: Teacher Pages (Dashboard Principal de Profesores)
 * @función: Host fino del área de profesor: monta el routing de ~60 sub-rutas
 * @crítico: SÍ - Centro de trabajo diario para profesores del sistema
 * @relacionado_con: DashboardLayout.tsx, TeacherRoutes.tsx, components/teacher/dashboard/TeacherDashboardHome.tsx
 */

/**
 * PÁGINA: TeacherDashboard
 * UBICACIÓN: /frontend/src/pages/teacher/TeacherDashboard.tsx
 * FUNCIÓN: Host del área de profesor. El routing (~60 rutas) vive en
 *          TeacherRoutes.tsx; la ruta índice ("/") renderiza el panel
 *          principal (TeacherDashboardHome) desde
 *          components/teacher/dashboard/TeacherDashboardHome.tsx.
 * NO USAR PARA: Dashboards de otros roles (usar AdminDashboard, StudentDashboard)
 *
 * ESTADO ACTUAL: ✅ PRODUCTION-READY
 * - El landing con KPIs reales, "Hoy" y lanzadera de herramientas vive en
 *   components/teacher/dashboard/ (TeacherDashboardHome + subcomponentes).
 * - Todo el árbol de rutas de profesor está en TeacherRoutes.tsx.
 */

import React from 'react'
import TeacherRoutes from './TeacherRoutes'

const TeacherDashboard: React.FC = () => {
  return <TeacherRoutes />
}

export default TeacherDashboard
