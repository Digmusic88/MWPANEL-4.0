import React, { useEffect, useMemo, useState } from 'react'
import { Row, Col, Skeleton, Button } from 'antd'
import { ExclamationCircleOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import 'dayjs/locale/es'
import BlogFeedPreview from '@/components/blog/BlogFeedPreview'
import DynamicGreeting from '@components/common/DynamicGreeting'
import { useAuth } from '@hooks/useAuth'
import { Page, PageHeader, EmptyState } from '@/components/ui'
import {
  familyDashboardService, FamilyDashboardData, FamilyChildGrades,
  FamilyAlert, FamilyMeetingBooking,
} from '../../../services/familyDashboardService'
import ChildSwitcher from './ChildSwitcher'
import ChildSummary from './ChildSummary'
import FamilyAlertsBanner from './FamilyAlertsBanner'
import FamilyToolsLaunchpad from './FamilyToolsLaunchpad'
import FamilyUpcomingEvents from './FamilyUpcomingEvents'

dayjs.locale('es')

const FamilyDashboardHome: React.FC = () => {
  const [data, setData] = useState<FamilyDashboardData | null>(null)
  const [grades, setGrades] = useState<FamilyChildGrades[]>([])
  const [alerts, setAlerts] = useState<FamilyAlert[]>([])
  const [bookings, setBookings] = useState<FamilyMeetingBooking[]>([])
  const [messagesBadge, setMessagesBadge] = useState(0)
  const [selectedChildId, setSelectedChildId] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const { user } = useAuth()

  // Esencial: familia + notas canónicas
  useEffect(() => {
    let alive = true
    setLoading(true); setError(false)
    familyDashboardService.getMyFamily()
      .then((fam) => {
        if (!alive) return
        setData(fam)
        setSelectedChildId((prev) => prev || fam.students[0]?.id || '')
        return familyDashboardService.getChildrenGrades().then((g) => alive && setGrades(g)).catch(() => alive && setGrades([]))
      })
      .catch(() => alive && setError(true))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [reloadKey])

  // Secundarios fail-soft e independientes
  useEffect(() => {
    let alive = true
    familyDashboardService.getAlerts().then((r) => alive && setAlerts(r.alerts ?? [])).catch(() => alive && setAlerts([]))
    familyDashboardService.getBookings().then((b) => alive && setBookings(b)).catch(() => alive && setBookings([]))
    familyDashboardService.getBadges().then((b) => alive && setMessagesBadge(b.messages ?? 0)).catch(() => alive && setMessagesBadge(0))
    return () => { alive = false }
  }, [reloadKey])

  const subtitle = useMemo(() => {
    const d = dayjs().format('dddd, D [de] MMMM [de] YYYY')
    return d.charAt(0).toUpperCase() + d.slice(1)
  }, [])

  const selectedChild = data?.students.find((s) => s.id === selectedChildId) ?? null
  // Saludar al contacto que ha iniciado sesión (principal o secundario), no siempre al principal.
  const currentContact = data
    ? (user && data.family.secondaryContact && data.family.secondaryContact.id === user.id
        ? data.family.secondaryContact
        : data.family.primaryContact)
    : undefined
  const primary = currentContact?.profile

  if (loading) {
    return (
      <Page>
        <PageHeader title="Panel de Familia" subtitle={subtitle} />
        <Skeleton active />
      </Page>
    )
  }
  if (error || !data) {
    return (
      <Page>
        <PageHeader title="Panel de Familia" subtitle={subtitle} />
        <EmptyState icon={<ExclamationCircleOutlined />} title="No se pudo cargar el panel"
          action={<Button onClick={() => setReloadKey((k) => k + 1)}>Reintentar</Button>} />
      </Page>
    )
  }

  return (
    <Page>
      <PageHeader title="Panel de Familia" subtitle={subtitle} />
      <DynamicGreeting firstName={primary?.firstName} lastName={primary?.lastName} fallbackText="Familia" />
      <ChildSwitcher childrenList={data.students} value={selectedChildId} onChange={setSelectedChildId} />
      <ChildSummary child={selectedChild} grades={grades} bookings={bookings} />
      <FamilyAlertsBanner alerts={alerts} childId={selectedChildId} />
      <FamilyToolsLaunchpad messagesBadge={messagesBadge} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}><FamilyUpcomingEvents /></Col>
        <Col xs={24} lg={12}><BlogFeedPreview compact title="Noticias del centro" /></Col>
      </Row>
    </Page>
  )
}

export default FamilyDashboardHome
