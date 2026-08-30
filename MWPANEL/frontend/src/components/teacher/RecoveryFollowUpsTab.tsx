import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Form, Input, InputNumber, Modal, Select, Space, Table, Tag, message } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import apiClient from '@services/apiClient'

const types: Record<string, string> = { pending_subject: 'Materia pendiente', recovery_plan: 'Plan de recuperación', ordinary_call: 'Convocatoria ordinaria', extraordinary_call: 'Convocatoria extraordinaria' }
const statuses: Record<string, string> = { open: 'Abierto', in_progress: 'En curso', assessed: 'Evaluado', passed: 'Superado', not_passed: 'No superado', cancelled: 'Cancelado' }
const RecoveryFollowUpsTab: React.FC<{ subjectAssignmentId?: string }> = ({ subjectAssignmentId }) => {
  const [students, setStudents] = useState<any[]>([]); const [studentId, setStudentId] = useState<string>(); const [rows, setRows] = useState<any[]>([]); const [assignment, setAssignment] = useState<any>(); const [open, setOpen] = useState(false); const [form] = Form.useForm()
  const groupRequest = useRef(0); const followUpsRequest = useRef(0)
  useEffect(() => {
    const request = ++groupRequest.current
    if (!subjectAssignmentId) { setStudents([]); setAssignment(undefined); setStudentId(undefined); return }
    void Promise.all([apiClient.get(`/subjects/assignments/${subjectAssignmentId}/students`), apiClient.get(`/subjects/assignments/${subjectAssignmentId}`)])
      .then(([s, a]) => {
        if (request !== groupRequest.current) return
        const rawList = s.data?.students || s.data || []
        const list = Array.isArray(rawList) ? rawList : []
        setStudents(list)
        setAssignment(a.data)
        setStudentId((current) => current && list.some((x: any) => x.id === current) ? current : list[0]?.id)
      })
      .catch(() => { if (request === groupRequest.current) message.error('No se pudo cargar el grupo') })
    return () => { groupRequest.current += 1 }
  }, [subjectAssignmentId])
  const load = useCallback(async () => {
    const request = ++followUpsRequest.current
    if (!studentId) { setRows([]); return }
    try {
      const response = await apiClient.get('/academic-records/follow-ups/list', { params: { studentId } })
      if (request === followUpsRequest.current) setRows(Array.isArray(response.data) ? response.data : [])
    } catch {
      if (request === followUpsRequest.current) message.error('No se pudo cargar el seguimiento')
    }
  }, [studentId])
  useEffect(() => {
    void load()
    return () => { followUpsRequest.current += 1 }
  }, [load])
  const create = async () => { const values = await form.validateFields(); if (!studentId || !subjectAssignmentId) return; try { await apiClient.post('/academic-records/follow-ups', { ...values, studentId, subjectAssignmentId, academicYearId: assignment?.academicYear?.id || assignment?.academicYearId, subjectName: assignment?.subject?.name || 'Materia' }); message.success('Seguimiento creado'); setOpen(false); form.resetFields(); load() } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo crear') } }
  const assess = async (row: any) => { const raw = window.prompt('Resultado interno 0–100; escribe NP si no se presentó:'); if (!raw) return; const reason = window.prompt('Motivo y evidencia de la evaluación:'); if (!reason) return; const np = raw.trim().toUpperCase() === 'NP'; const internalResult = np ? undefined : Number(raw.replace(',', '.')); if (!np && !Number.isFinite(internalResult)) return message.error('Resultado no válido'); const officialResult = np ? 'NP' : internalResult < 50 ? 'IN' : internalResult < 60 ? 'SU' : internalResult < 70 ? 'BI' : internalResult < 90 ? 'NT' : 'SB'; try { await apiClient.post(`/academic-records/follow-ups/${row.id}/assess`, { internalResult, officialResult, notPresented: np, reason }); message.success('Resultado registrado'); load() } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo evaluar') } }
  if (!subjectAssignmentId) return <Alert type="info" showIcon message="Selecciona una asignatura en la pestaña Notas para gestionar recuperaciones." />
  return <>
    <Alert type="info" showIcon message="Registra materias pendientes, planes y convocatorias sin mezclarlos con las evidencias ordinarias del cuaderno." style={{ marginBottom: 16 }} />
    <Space wrap style={{ marginBottom: 16 }}><Select showSearch optionFilterProp="label" value={studentId} onChange={setStudentId} style={{ minWidth: 280 }} options={students.map((s) => ({ value: s.id, label: `${s.user?.profile?.firstName || s.firstName || ''} ${s.user?.profile?.lastName || s.lastName || ''}`.trim() || s.enrollmentNumber }))} /><Button type="primary" icon={<PlusOutlined />} disabled={!studentId} onClick={() => setOpen(true)}>Nuevo seguimiento</Button></Space>
    <Table rowKey="id" dataSource={rows} columns={[{ title: 'Tipo', dataIndex: 'type', render: (v) => types[v] || v }, { title: 'Materia', dataIndex: 'subjectName' }, { title: 'Estado', dataIndex: 'status', render: (v) => <Tag color={v === 'passed' ? 'green' : v === 'not_passed' ? 'red' : 'blue'}>{statuses[v] || v}</Tag> }, { title: 'Resultado', render: (_, r) => r.notPresented ? 'NP' : r.officialResult ? `${r.officialResult} · ${r.internalResult}/100` : '—' }, { title: 'Acción', render: (_, r) => !['passed', 'not_passed', 'cancelled'].includes(r.status) && <Button size="small" onClick={() => assess(r)}>Registrar resultado</Button> }]} />
    <Modal title="Nuevo seguimiento o convocatoria" open={open} onCancel={() => setOpen(false)} onOk={create} okText="Crear">
      <Form form={form} layout="vertical"><Form.Item name="type" label="Tipo" rules={[{ required: true }]}><Select options={Object.entries(types).map(([value, label]) => ({ value, label }))} /></Form.Item><Form.Item name="dueDate" label="Fecha prevista"><Input type="date" /></Form.Item><Form.Item name="notes" label="Objetivos, criterios y actuaciones" rules={[{ required: true }]}><Input.TextArea rows={5} /></Form.Item></Form>
    </Modal>
  </>
}
export default RecoveryFollowUpsTab
