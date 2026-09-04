import React, { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Col, Progress, Row, Skeleton, Statistic, Table, Typography } from 'antd'
import { BarChartOutlined, CalendarOutlined, ReloadOutlined, TeamOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { Page, PageHeader } from '@/components/ui'
import { adminDashboardService, CenterStats } from '@/services/adminDashboardService'

const { Text } = Typography

const CenterStatisticsPage: React.FC = () => {
  const [data, setData] = useState<CenterStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const load = () => {
    setLoading(true)
    setError(false)
    adminDashboardService.getCenterStats()
      .then(setData)
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const averageGroupSize = useMemo(() => {
    if (!data?.groups.length) return 0
    return data.groups.reduce((sum, group) => sum + Number(group.students), 0) / data.groups.length
  }, [data])

  if (loading) return <Page><PageHeader title="Estadísticas del centro" /><Skeleton active /></Page>
  if (error || !data) return (
    <Page>
      <PageHeader title="Estadísticas del centro" />
      <Alert type="error" showIcon message="No se pudieron cargar las estadísticas" action={<Button onClick={load}>Reintentar</Button>} />
    </Page>
  )

  return (
    <Page>
      <PageHeader
        title="Estadísticas del centro"
        subtitle={`Visión agregada${data.overview.academicYear ? ` · ${data.overview.academicYear}` : ''}`}
        actions={<Button icon={<ReloadOutlined />} onClick={load}>Actualizar</Button>}
      />

      <Row gutter={[16, 16]}>
        <Col xs={12} lg={6}><Card><Statistic title="Alumnado activo" value={data.overview.students} prefix={<TeamOutlined />} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Profesorado activo" value={data.overview.teachers} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Familias" value={data.overview.families} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Grupos" value={data.overview.groups} /></Card></Col>

        <Col xs={24} lg={12}>
          <Card title="Asistencia · curso actual">
            <Progress type="dashboard" percent={data.attendance.attendanceRate} format={(value) => `${value}%`} />
            <Row gutter={[12, 12]} style={{ marginTop: 16 }}>
              <Col span={8}><Statistic title="Faltas" value={data.attendance.unjustifiedAbsences} /></Col>
              <Col span={8}><Statistic title="Justificadas" value={data.attendance.justifiedAbsences} /></Col>
              <Col span={8}><Statistic title="Retrasos" value={data.attendance.lateArrivals} /></Col>
            </Row>
            <Text type="secondary">{data.attendance.records} registros de {data.attendance.studentsCovered} alumnos.</Text>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card title="Evaluación académica">
            <Row gutter={[12, 12]}>
              <Col span={8}><Statistic title="Nota media" value={data.grades.averageGrade === null ? '—' : data.grades.averageGrade} precision={data.grades.averageGrade === null ? undefined : 1} suffix={data.grades.averageGrade === null ? undefined : '/ 100'} /></Col>
              <Col span={8}><Statistic title="Publicadas" value={data.grades.published} /></Col>
              <Col span={8}><Statistic title="Pendientes" value={data.grades.pending} /></Col>
            </Row>
            <Text type="secondary">Cobertura: {data.grades.studentsCovered} alumnos con calificaciones centralizadas.</Text>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card title="Distribución por etapa" extra={<BarChartOutlined />}>
            <Table size="small" pagination={false} rowKey="name" dataSource={data.levels}
              columns={[{ title: 'Etapa', dataIndex: 'name' }, { title: 'Alumnos', dataIndex: 'students', align: 'right' }]} />
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card title="Ocupación de grupos" extra={`Media ${averageGroupSize.toFixed(1)}`}>
            <Table size="small" pagination={false} rowKey="name" dataSource={data.groups}
              columns={[{ title: 'Grupo', dataIndex: 'name' }, { title: 'Alumnos', dataIndex: 'students', align: 'right' }]} />
          </Card>
        </Col>

        <Col span={24}>
          <Card title="Actividad del centro" extra={<CalendarOutlined />}>
            <Row gutter={[12, 12]}>
              <Col xs={12} md={5}><Statistic title="Recursos activos" value={data.activity.resources} /></Col>
              <Col xs={12} md={5}><Statistic title="Publicaciones" value={data.activity.blogPosts} /></Col>
              <Col xs={12} md={5}><Statistic title="Próximos eventos" value={data.activity.upcomingEvents} /></Col>
              <Col xs={12} md={5}><Statistic title="Reuniones activas" value={data.activity.activeMeetings} /></Col>
              <Col xs={12} md={4}><Statistic title="Tareas abiertas" value={data.activity.openStaffTasks} /></Col>
            </Row>
          </Card>
        </Col>
      </Row>
      <Text type="secondary" style={{ display: 'block', marginTop: 16 }}>
        Actualizado {dayjs(data.generatedAt).format('DD/MM/YYYY HH:mm')}. Todos los indicadores son agregados y no incluyen datos personales.
      </Text>
    </Page>
  )
}

export default CenterStatisticsPage
