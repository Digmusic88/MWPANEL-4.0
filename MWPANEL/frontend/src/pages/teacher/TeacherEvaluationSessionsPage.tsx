import React, { useEffect, useMemo, useState } from 'react'
import { Alert, Card, Space, Spin, Tag, Typography, message } from 'antd'
import EvaluationSessionsPanel from '@/components/evaluation/EvaluationSessionsPanel'
import { Page, PageHeader } from '@/components/ui'
import apiClient from '@services/apiClient'

interface Period {
  id: string
  name: string
  workflowState?: string
  startDate?: string
  endDate?: string
  academicYear?: { id: string; name: string }
}

const stateLabels: Record<string, string> = { draft: 'Borrador', review: 'En revisión', published: 'Publicada', closed: 'Cerrada' }
const stateColors: Record<string, string> = { draft: 'default', review: 'orange', published: 'blue', closed: 'green' }

const TeacherEvaluationSessionsPage: React.FC = () => {
  const [periods, setPeriods] = useState<Period[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiClient.get('/evaluations/periods')
      .then((response) => setPeriods(response.data || []))
      .catch(() => message.error('No se pudieron cargar los períodos de evaluación'))
      .finally(() => setLoading(false))
  }, [])

  const recentPeriods = useMemo(() => [...periods].sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || ''))).slice(0, 6), [periods])

  return <Page>
    <PageHeader title="Evaluaciones y actas" subtitle="Participa en las sesiones de tus grupos y firma las actas cuando estén listas." />
    <Alert
      showIcon
      type="info"
      message="Los cierres son efectivos en todas las herramientas de calificación"
      description="Cuando una evaluación está cerrada, las actividades, tareas, pruebas, criterios y saberes vinculados quedan en modo consulta. Solo administración puede reabrirla con un motivo auditado."
      style={{ marginBottom: 16 }}
    />
    <Card size="small" title="Estado de los períodos" style={{ marginBottom: 16 }}>
      {loading ? <Spin /> : <Space wrap>{recentPeriods.map((period) => <Tag key={period.id} color={stateColors[period.workflowState || 'draft']}>
        {period.name}: {stateLabels[period.workflowState || 'draft']}
      </Tag>)}</Space>}
      {!loading && !recentPeriods.length && <Typography.Text type="secondary">No hay períodos configurados.</Typography.Text>}
    </Card>
    {!loading && <EvaluationSessionsPanel periods={periods} mode="teacher" />}
  </Page>
}

export default TeacherEvaluationSessionsPage
