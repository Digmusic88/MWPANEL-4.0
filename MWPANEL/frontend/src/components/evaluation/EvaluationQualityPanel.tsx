import React, { useState } from 'react'
import { Alert, Button, Card, Col, List, Row, Select, Statistic, Tag, message } from 'antd'
import { CheckCircleOutlined, SafetyCertificateOutlined, WarningOutlined } from '@ant-design/icons'
import apiClient from '@services/apiClient'
const EvaluationQualityPanel: React.FC<{ periods: Array<{ id: string; name: string }> }> = ({ periods }) => {
  const [periodId, setPeriodId] = useState<string>(); const [report, setReport] = useState<any>(); const [loading, setLoading] = useState(false)
  const check = async () => { if (!periodId) return; setLoading(true); try { const r = await apiClient.get(`/evaluations/quality/${periodId}`); setReport(r.data) } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo ejecutar el control de calidad') } finally { setLoading(false) } }
  return <Card title="Control previo al cierre" extra={<><Select placeholder="Selecciona evaluación" value={periodId} onChange={setPeriodId} style={{ width: 240 }} options={periods.map((p) => ({ value: p.id, label: p.name }))} /> <Button loading={loading} disabled={!periodId} icon={<SafetyCertificateOutlined />} onClick={check}>Comprobar</Button></>} style={{ marginTop: 16 }}>
    {!report && <Alert showIcon type="info" message="Comprueba notas ausentes, borradores, cobertura de evidencias e instrumentos sin criterios antes de cerrar." />}
    {report && <><Alert showIcon type={report.readyToClose ? 'success' : 'error'} icon={report.readyToClose ? <CheckCircleOutlined /> : <WarningOutlined />} message={report.readyToClose ? 'Sin bloqueos críticos para el cierre' : 'Hay incidencias críticas que impiden un cierre seguro'} style={{ marginBottom: 16 }} />
      <Row gutter={12}><Col span={6}><Statistic title="Asignaturas" value={report.summary.assignments} /></Col><Col span={6}><Statistic title="Calificaciones" value={report.summary.grades} /></Col><Col span={6}><Statistic title="Actividades" value={report.summary.activities} /></Col><Col span={6}><Statistic title="Tareas/pruebas" value={report.summary.tasks} /></Col></Row>
      <List style={{ marginTop: 16 }} dataSource={report.issues || []} locale={{ emptyText: 'No se han detectado incidencias' }} renderItem={(issue: any) => <List.Item><List.Item.Meta title={<><Tag color={issue.severity === 'error' ? 'red' : 'orange'}>{issue.count}</Tag>{issue.message}</>} description={issue.items?.join(', ')} /></List.Item>} />
      {(report.moderationSignals || []).length > 0 && <Card size="small" title="Señales para moderación humana" style={{ marginTop: 16 }}><Alert type="info" showIcon message="Son diferencias descriptivas, no decisiones automáticas sobre el alumnado." style={{ marginBottom: 8 }} /><List dataSource={report.moderationSignals} renderItem={(item: any) => <List.Item><List.Item.Meta title={`${item.subject}: ${item.average}/100 (${item.deviation > 0 ? '+' : ''}${item.deviation} respecto del centro)`} description={`${item.students} alumnos. ${item.explanation}`} /></List.Item>} /></Card>}
    </>}
  </Card>
}
export default EvaluationQualityPanel
