/**
 * @archivo: AdminDashboardHome.tsx
 * @módulo: Admin Dashboard (Landing "Centro de Control")
 * @función: Composición del landing de administración con datos reales (stats,
 *   backup, actividad reciente) + lanzadera de gestión + blog. Consumido desde
 *   AdminRoutes.tsx como ruta index (eager).
 * @crítico: SÍ - Primera pantalla del rol admin
 */

import React, { useEffect, useState } from 'react'
import { Row, Col, Skeleton, Button, message } from 'antd'
import { ExclamationCircleOutlined, DownloadOutlined } from '@ant-design/icons'
import apiClient from '@services/apiClient'
import BlogFeedPreview from '@/components/blog/BlogFeedPreview'
import { useAuth } from '@hooks/useAuth'
import { Page, EmptyState } from '@/components/ui'
import DashboardHero from '@/components/dashboard/DashboardHero'
import {
  adminDashboardService, AdminStats, AdminBackupStatus, AdminRecentActivityItem,
} from '../../../services/adminDashboardService'
import AdminKpiStrip from './AdminKpiStrip'
import AdminAttention from './AdminAttention'
import AdminLevelDistribution from './AdminLevelDistribution'
import AdminToolsLaunchpad from './AdminToolsLaunchpad'
import AdminRecentActivity from './AdminRecentActivity'
import AdminUpcomingEvents from './AdminUpcomingEvents'

const AdminDashboardHome: React.FC = () => {
  const { user } = useAuth()
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [backup, setBackup] = useState<AdminBackupStatus | null>(null)
  const [activity, setActivity] = useState<AdminRecentActivityItem[]>([])
  const [activityLoading, setActivityLoading] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [downloadingManual, setDownloadingManual] = useState(false)

  const handleDownloadManual = async () => {
    try {
      setDownloadingManual(true)
      const res = await apiClient.get('/settings/manual/download', { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = 'Manual-MW-Panel.pdf'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      message.error('No se pudo descargar el manual. Inténtalo de nuevo.')
    } finally {
      setDownloadingManual(false)
    }
  }

  // Esencial: stats reales
  useEffect(() => {
    let alive = true
    setLoading(true); setError(false)
    adminDashboardService.getStats()
      .then((s) => alive && setStats(s))
      .catch(() => alive && setError(true))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [reloadKey])

  // Secundarios fail-soft e independientes
  useEffect(() => {
    let alive = true
    adminDashboardService.getBackupStatus().then((b) => alive && setBackup(b)).catch(() => alive && setBackup(null))
    setActivityLoading(true)
    adminDashboardService.getRecentActivity()
      .then((a) => alive && setActivity(a))
      .catch(() => alive && setActivity([]))
      .finally(() => alive && setActivityLoading(false))
    return () => { alive = false }
  }, [reloadKey])

  if (loading) {
    return (
      <Page maxWidth={1440} className="mw-dashboard mw-dashboard--admin">
        <Skeleton active />
      </Page>
    )
  }
  if (error || !stats) {
    return (
      <Page maxWidth={1440} className="mw-dashboard mw-dashboard--admin">
        <EmptyState icon={<ExclamationCircleOutlined />} title="No se pudo cargar el panel"
          action={<Button onClick={() => setReloadKey((k) => k + 1)}>Reintentar</Button>} />
      </Page>
    )
  }

  return (
    <Page maxWidth={1440} className="mw-dashboard mw-dashboard--admin">
      <DashboardHero
        variant="admin"
        name={user?.profile?.firstName || 'administrador'}
        roleLabel="Centro de control"
        description="Supervisa el curso actual, atiende incidencias y accede a la gestión principal del centro."
        context={stats.academicYear ? `Curso ${stats.academicYear}` : 'Sin curso académico activo'}
        actions={
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            loading={downloadingManual}
            onClick={handleDownloadManual}
          >
            Descargar manual (PDF)
          </Button>
        }
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}><AdminAttention stats={stats} backup={backup} /></Col>
        <Col xs={24} lg={12}><AdminLevelDistribution dist={stats.levelDistribution} /></Col>
      </Row>
      <AdminKpiStrip stats={stats} />
      <AdminToolsLaunchpad />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}><AdminRecentActivity items={activity} loading={activityLoading} /></Col>
        <Col xs={24} lg={12}><AdminUpcomingEvents /></Col>
      </Row>
      <BlogFeedPreview compact title="Noticias del centro" />
    </Page>
  )
}

export default AdminDashboardHome
