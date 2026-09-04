import React from 'react'
import { Row, Col } from 'antd'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import { StatCard, StatTone } from '@/components/ui'
import { StarOutlined, CheckCircleOutlined, FileDoneOutlined, TeamOutlined } from '@ant-design/icons'
import { FamilyChild, FamilyChildGrades, FamilyMeetingBooking } from '../../../services/familyDashboardService'

interface ChildSummaryProps {
  child: FamilyChild | null
  grades: FamilyChildGrades[]
  bookings: FamilyMeetingBooking[]
}

const gradeTone = (avg: number | null): StatTone =>
  avg == null ? 'blue' : avg >= 70 ? 'green' : avg >= 50 ? 'amber' : 'red'
const attendanceTone = (att: number | null): StatTone =>
  att == null ? 'blue' : att >= 90 ? 'green' : att >= 75 ? 'amber' : 'red'

const ChildSummary: React.FC<ChildSummaryProps> = ({ child, grades, bookings }) => {
  const navigate = useNavigate()
  if (!child) return null

  const g = grades.find((x) => x.student?.id === child.id)
  const avg = g?.summary?.overallAverage ?? null
  const pending = g?.summary?.totalPendingTasks ?? child.stats.pendingEvaluations ?? 0
  const attendance = child.stats.attendance

  const nextBooking = bookings
    .filter((b) => b.student?.id === child.id && b.slot?.startDatetime &&
      dayjs(b.slot.startDatetime).isAfter(dayjs()) &&
      ['confirmed', 'pending', 'approved'].includes((b.status || '').toLowerCase()))
    .sort((a, b) => dayjs(a.slot!.startDatetime).valueOf() - dayjs(b.slot!.startDatetime).valueOf())[0]

  const nextMeetingLabel = nextBooking
    ? dayjs(nextBooking.slot!.startDatetime).format('DD MMM')
    : 0
  const teacherName = nextBooking?.slot?.teacher?.user?.profile
    ? `${nextBooking.slot.teacher.user.profile.firstName ?? ''} ${nextBooking.slot.teacher.user.profile.lastName ?? ''}`.trim()
    : ''
  const nextMeetingSub = nextBooking
    ? [dayjs(nextBooking.slot!.startDatetime).format('HH:mm'), teacherName].filter(Boolean).join(' · ')
    : 'Ninguna prevista'

  return (
    <Row gutter={[16, 16]}>
      <Col xs={12} xxl={6}>
        <StatCard title="Nota media" value={avg != null ? avg.toFixed(1) : '—'} icon={<StarOutlined />}
          tone={gradeTone(avg)} onClick={() => navigate('/family/grades')} />
      </Col>
      <Col xs={12} xxl={6}>
        <StatCard title="Asistencia" value={attendance != null ? `${Math.round(attendance)}%` : '—'}
          icon={<CheckCircleOutlined />} tone={attendanceTone(attendance)} onClick={() => navigate('/family/attendance')} />
      </Col>
      <Col xs={12} xxl={6}>
        <StatCard title="Tareas pendientes" value={pending} icon={<FileDoneOutlined />}
          tone={pending > 0 ? 'amber' : 'green'} onClick={() => navigate('/family/seguimiento')} />
      </Col>
      <Col xs={12} xxl={6}>
        <StatCard title="Próxima reunión" value={nextMeetingLabel} subLabel={nextMeetingSub}
          icon={<TeamOutlined />} tone="teal" onClick={() => navigate('/family/meetings')} />
      </Col>
    </Row>
  )
}

export default ChildSummary
