import React, { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Drawer, Form, Input, Modal, Select, Space, Table, Tag, Timeline, message } from 'antd'
import { AuditOutlined, CheckOutlined, DownloadOutlined, FileProtectOutlined, PlusOutlined, SignatureOutlined } from '@ant-design/icons'
import apiClient from '@services/apiClient'

interface Period { id: string; name: string; workflowState?: string; academicYear?: { id: string; name: string } }
interface Group { id: string; name: string; academicYear?: { id: string } }
interface Teacher { id: string; user?: { id?: string; profile?: { firstName?: string; lastName?: string } } }
interface Session { id: string; title: string; evaluationPeriodId: string; classGroupId: string; scheduledAt?: string; status: string; attendees: any[]; agreements: any[]; decisions: any[]; signatures: any[]; contributions?: any[]; minutes?: string; minutesHash?: string }

const labels: Record<string, string> = { draft: 'Borrador', convened: 'Convocada', in_progress: 'En curso', pending_signatures: 'Pendiente de firmas', closed: 'Cerrada' }
const colors: Record<string, string> = { draft: 'default', convened: 'blue', in_progress: 'orange', pending_signatures: 'purple', closed: 'green' }

const EvaluationSessionsPanel: React.FC<{ periods: Period[]; mode?: 'admin' | 'teacher' }> = ({ periods, mode = 'admin' }) => {
  const [sessions, setSessions] = useState<Session[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [loading, setLoading] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [selected, setSelected] = useState<Session | null>(null)
  const [form] = Form.useForm()
  const [contentForm] = Form.useForm()

  const load = async () => {
    setLoading(true)
    try {
      const [sessionRes, groupRes, teacherRes] = await Promise.all([
        apiClient.get('/evaluation-sessions'),
        mode === 'admin' ? apiClient.get('/class-groups') : Promise.resolve({ data: [] }),
        mode === 'admin' ? apiClient.get('/teachers') : Promise.resolve({ data: [] }),
      ])
      setSessions(sessionRes.data || [])
      setGroups(groupRes.data?.data || groupRes.data || [])
      setTeachers(teacherRes.data?.data || teacherRes.data || [])
    } catch { message.error('No se pudieron cargar las sesiones de evaluación') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [mode])

  const teacherOptions = useMemo(() => teachers.map((teacher) => {
    const profile = teacher.user?.profile
    return { value: teacher.user?.id || teacher.id, label: `${profile?.firstName || ''} ${profile?.lastName || ''}`.trim() || 'Docente' }
  }), [teachers])

  const create = async () => {
    const values = await form.validateFields()
    const period = periods.find((item) => item.id === values.evaluationPeriodId)
    const attendees = (values.attendeeUserIds || []).map((userId: string) => ({ userId, name: teacherOptions.find((item) => item.value === userId)?.label || 'Docente', role: 'docente', attended: true }))
    try {
      await apiClient.post('/evaluation-sessions', { ...values, academicYearId: period?.academicYear?.id, attendees })
      message.success('Sesión creada')
      setCreateOpen(false); form.resetFields(); load()
    } catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo crear la sesión') }
  }

  const openSession = (session: Session) => {
    setSelected(session)
    contentForm.setFieldsValue({
      minutes: session.minutes,
      agreementsText: (session.agreements || []).map((item) => item.text).join('\n'),
      decisionsText: (session.decisions || []).map((item) => `${item.studentId}|${item.decision}|${item.motivation}`).join('\n'),
      reason: '',
      contribution: '',
    })
  }

  const saveContent = async () => {
    if (!selected) return
    const values = await contentForm.validateFields()
    const agreements = String(values.agreementsText || '').split('\n').map((text) => text.trim()).filter(Boolean).map((text) => ({ text }))
    const decisions = String(values.decisionsText || '').split('\n').map((line) => line.split('|')).filter((parts) => parts.length >= 3).map(([studentId, decision, ...motivation]) => ({ studentId: studentId.trim(), decision: decision.trim(), motivation: motivation.join('|').trim() }))
    try {
      const payload = mode === 'admin'
        ? { minutes: values.minutes, agreements, decisions, reason: values.reason }
        : { contribution: values.contribution, reason: values.reason }
      const response = await apiClient.patch(`/evaluation-sessions/${selected.id}/content`, payload)
      setSelected(response.data); message.success('Contenido del acta guardado'); load()
    } catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo guardar el acta') }
  }

  const transition = async (session: Session, status: string) => {
    const reason = window.prompt('Motivo o acuerdo del cambio de estado:')
    if (!reason) return
    try { const response = await apiClient.post(`/evaluation-sessions/${session.id}/status`, { status, reason }); setSelected(response.data); message.success('Estado actualizado'); load() }
    catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo actualizar el estado') }
  }

  const sign = async (session: Session) => {
    try { const response = await apiClient.post(`/evaluation-sessions/${session.id}/sign`); setSelected(response.data); message.success('Firma registrada sobre el hash del acta'); load() }
    catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo firmar') }
  }

  const close = async (session: Session) => {
    const reason = window.prompt('Acuerdo de dirección para aprobar y cerrar:')
    if (!reason) return
    try { const response = await apiClient.post(`/evaluation-sessions/${session.id}/approve-close`, { reason }); setSelected(response.data); message.success('Acta aprobada y cerrada'); load() }
    catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo cerrar el acta') }
  }

  const downloadSignedMinutes = async (session: Session) => {
    try {
      const response = await apiClient.get(`/evaluation-sessions/${session.id}/signed-minutes.pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(response.data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `acta-evaluacion-${session.id}.pdf`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo descargar el acta firmada') }
  }

  return <Card title="Sesiones y actas de evaluación" extra={mode === 'admin' ? <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>Nueva sesión</Button> : undefined} style={{ marginTop: 16 }}>
    <Alert type="info" showIcon message="Las decisiones de promoción, permanencia y titulación deben acordarse colegiadamente, motivarse y firmarse antes del cierre." style={{ marginBottom: 16 }} />
    <Table rowKey="id" loading={loading} dataSource={sessions} pagination={{ pageSize: 10 }} columns={[
      { title: 'Sesión', dataIndex: 'title' },
      { title: 'Período', render: (_, row) => periods.find((item) => item.id === row.evaluationPeriodId)?.name || '—' },
      { title: 'Estado', dataIndex: 'status', render: (value) => <Tag color={colors[value]}>{labels[value] || value}</Tag> },
      { title: 'Firmas', render: (_, row) => `${row.signatures?.length || 0} / ${row.attendees?.filter((item) => item.attended).length || 0}` },
      { title: 'Acción', render: (_, row) => <Button icon={<FileProtectOutlined />} onClick={() => openSession(row)}>Abrir acta</Button> },
    ]} />

    {mode === 'admin' && <Modal title="Nueva sesión de evaluación" open={createOpen} onCancel={() => setCreateOpen(false)} onOk={create} okText="Crear sesión">
      <Form form={form} layout="vertical">
        <Form.Item name="title" label="Título" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="evaluationPeriodId" label="Período" rules={[{ required: true }]}><Select options={periods.filter((item) => item.workflowState !== 'closed').map((item) => ({ value: item.id, label: item.name }))} /></Form.Item>
        <Form.Item name="classGroupId" label="Grupo" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={groups.map((item) => ({ value: item.id, label: item.name }))} /></Form.Item>
        <Form.Item name="scheduledAt" label="Fecha y hora (ISO)"><Input placeholder="2026-06-20T16:00:00" /></Form.Item>
        <Form.Item name="attendeeUserIds" label="Equipo docente asistente" rules={[{ required: true }]}><Select mode="multiple" options={teacherOptions} /></Form.Item>
      </Form>
    </Modal>}

    <Drawer title={selected?.title || 'Acta'} width={720} open={!!selected} onClose={() => setSelected(null)} extra={selected && <Space>
      {mode === 'admin' && selected.status === 'draft' && <Button onClick={() => transition(selected, 'convened')}>Convocar</Button>}
      {mode === 'admin' && selected.status === 'convened' && <Button onClick={() => transition(selected, 'in_progress')}>Iniciar</Button>}
      {mode === 'admin' && selected.status === 'in_progress' && <Button icon={<SignatureOutlined />} onClick={() => transition(selected, 'pending_signatures')}>Pasar a firmas</Button>}
      {selected.status === 'pending_signatures' && <Button icon={<SignatureOutlined />} onClick={() => sign(selected)}>Firmar</Button>}
      {mode === 'admin' && selected.status === 'pending_signatures' && <Button type="primary" icon={<CheckOutlined />} onClick={() => close(selected)}>V.º B.º y cerrar</Button>}
      {selected.status === 'closed' && <Button icon={<DownloadOutlined />} onClick={() => downloadSignedMinutes(selected)}>Acta firmada</Button>}
    </Space>}>
      {selected && <>
        <Space style={{ marginBottom: 16 }}><Tag color={colors[selected.status]}>{labels[selected.status]}</Tag>{selected.minutesHash && <Tag icon={<AuditOutlined />}>Hash {selected.minutesHash.slice(0, 12)}…</Tag>}</Space>
        <Card size="small" title="Aportaciones del equipo docente" style={{ marginBottom: 16 }}><Timeline items={(selected.contributions || []).map((item) => ({ children: <><strong>{item.name}</strong> · {new Date(item.createdAt).toLocaleString('es-ES')}<br />{item.body}</> }))} /></Card>
        <Form form={contentForm} layout="vertical" disabled={['pending_signatures', 'closed'].includes(selected.status) || (mode === 'teacher' && selected.status !== 'in_progress')}>
          {mode === 'admin' && <Form.Item name="minutes" label="Desarrollo y conclusiones del acta" rules={[{ required: true }]}><Input.TextArea rows={8} /></Form.Item>}
          {mode === 'admin' && <Form.Item name="agreementsText" label="Acuerdos (uno por línea)"><Input.TextArea rows={4} /></Form.Item>}
          {mode === 'teacher' && <Form.Item name="contribution" label="Nueva aportación" rules={[{ required: true }]}><Input.TextArea rows={5} placeholder="Observaciones fundamentadas para que consten en la sesión" /></Form.Item>}
          {mode === 'admin' && <Form.Item name="decisionsText" label="Decisiones: ID alumno | promote/repeat/title/not_title/continue | motivación"><Input.TextArea rows={5} /></Form.Item>}
          <Form.Item name="reason" label="Motivo de esta edición" rules={[{ required: true }]}><Input /></Form.Item>
          {!['pending_signatures', 'closed'].includes(selected.status) && (mode === 'admin' || selected.status === 'in_progress') && <Button type="primary" onClick={saveContent}>Guardar aportación</Button>}
        </Form>
        <Card size="small" title="Firmas" style={{ marginTop: 16 }}><Timeline items={(selected.signatures || []).map((item) => ({ children: `${item.name} · ${item.role} · ${new Date(item.signedAt).toLocaleString('es-ES')}` }))} /></Card>
      </>}
    </Drawer>
  </Card>
}

export default EvaluationSessionsPanel
