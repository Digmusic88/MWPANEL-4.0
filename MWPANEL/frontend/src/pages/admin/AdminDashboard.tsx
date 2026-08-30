/**
 * @archivo: AdminDashboard.tsx
 * @módulo: Admin Pages (Dashboard Principal de Administración)
 * @función: Shell fino que delega el routing a AdminRoutes.tsx. El landing vive en
 *   components/admin/dashboard/AdminDashboardHome.tsx.
 * @crítico: SÍ - Centro de control del sistema para administradores
 * @relacionado_con: AdminRoutes.tsx, components/admin/dashboard/AdminDashboardHome.tsx
 */

import React from 'react'
import AdminRoutes from './AdminRoutes'

const AdminDashboard: React.FC = () => <AdminRoutes />

export default AdminDashboard
