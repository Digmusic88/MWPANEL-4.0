import React, { useEffect, useState } from 'react'
import { Row, Col, Skeleton, Button } from 'antd'
import { ExclamationCircleOutlined } from '@ant-design/icons'
import BlogFeedPreview from '@/components/blog/BlogFeedPreview'
import { useAuth } from '@hooks/useAuth'
import { Page, EmptyState } from '@/components/ui'
import DashboardHero from '@/components/dashboard/DashboardHero'
import {
  familyDashboardService, FamilyDashboardData, FamilyChildGrades,
  FamilyAlert, FamilyMeetingBooking,
  FamilyTodayClass,
} from '../../../services/familyDashboardService'
import ChildSwitcher from './ChildSwitcher'
import ChildSummary from './ChildSummary'
import FamilyAlertsBanner from './FamilyAlertsBanner'
import FamilyToolsLaunchpad from './FamilyToolsLaunchpad'
import FamilyUpcomingEvents from './FamilyUpcomingEvents'
import FamilyTodayClasses from './FamilyTodayClasses'

const FamilyDashboardHome: React.FC = () => {
  const [data, setData] = useState<FamilyDashboardData | null>(null)
  const [grades, setGrades] = useState<FamilyChildGrades[]>([])
  const [alerts, setAlerts] = useState<FamilyAlert[]>([])
  const [bookings, setBookings] = useState<FamilyMeetingBooking[]>([])
  const [messagesBadge, setMessagesBadge] = useState(0)
  const [todayClasses, setTodayClasses] = useState<FamilyTodayClass[]>([])
  const [todayLoading, setTodayLoading] = useState(false)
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

  const selectedChild = data?.students.find((s) => s.id === selectedChildId) ?? null
  useEffect(() => {
    let alive = true
    setTodayClasses([])
    if (!selectedChildId) return () => { alive = false }
    setTodayLoading(true)
    familyDashboardService.getTodayClasses(selectedChildId)
      .then((items) => { if (alive) setTodayClasses(items) })
      .catch(() => { if (alive) setTodayClasses([]) })
      .finally(() => { if (alive) setTodayLoading(false) })
    return () => { alive = false }
  }, [selectedChildId, reloadKey])
  // Saludar al contacto que ha iniciado sesión (principal o secundario), no siempre al principal.
  const currentContact = data
    ? (user && data.family.secondaryContact && data.family.secondaryContact.id === user.id
        ? data.family.secondaryContact
        : data.family.primaryContact)
    : undefined
  const primary = currentContact?.profile

  if (loading) {
    return (
      <Page maxWidth={1440} className="mw-dashboard mw-dashboard--family">
        <Skeleton active />
      </Page>
    )
  }
  if (error || !data) {
    return (
      <Page maxWidth={1440} className="mw-dashboard mw-dashboard--family">
        <EmptyState icon={<ExclamationCircleOutlined />} title="No se pudo cargar el panel"
          action={<Button onClick={() => setReloadKey((k) => k + 1)}>Reintentar</Button>} />
      </Page>
    )
  }

  return (
    <Page maxWidth={1440} className="mw-dashboard mw-dashboard--family">
      <DashboardHero
        variant="family"
        name={primary?.firstName || 'familia'}
        roleLabel="Seguimiento familiar"
        description="Revisa de un vistazo el día, el progreso y los avisos del alumno seleccionado."
        context={selectedChild ? `Viendo a ${selectedChild.user.profile.firstName} ${selectedChild.user.profile.lastName}` : undefined}
      />
      <ChildSwitcher childrenList={data.students} value={selectedChildId} onChange={setSelectedChildId} />
      <FamilyAlertsBanner alerts={alerts} childId={selectedChildId} />
      <FamilyTodayClasses
        classes={todayClasses}
        loading={todayLoading}
        childName={selectedChild?.user.profile.firstName}
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}><ChildSummary child={selectedChild} grades={grades} bookings={bookings} /></Col>
        <Col xs={24} lg={12}><FamilyToolsLaunchpad messagesBadge={messagesBadge} /></Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}><FamilyUpcomingEvents /></Col>
        <Col xs={24} lg={12}><BlogFeedPreview compact title="Noticias del centro" /></Col>
      </Row>
    </Page>
  )
}

export default FamilyDashboardHome
