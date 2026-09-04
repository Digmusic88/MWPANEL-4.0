import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card, Form, Input, Modal, Select, Space, Table, Tag, message } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import apiClient from '@services/apiClient'
const types: Record<string, string> = { grade_appeal: 'Reclamación de calificación', promotion_appeal: 'Reclamación de promoción', rectification: 'Diligencia rectificativa', support_measure: 'Medida de apoyo/refuerzo', transfer: 'Procedimiento de traslado' }
const states: Record<string, string> = { filed: 'Registrado', evidence: 'Con evidencias', under_review: 'En revisión', resolved: 'Resuelto', notified: 'Notificado', closed: 'Cerrado' }
const AcademicProceduresPanel: React.FC<{ studentId: string; recordId: string; academicYearId?: string }> = ({ studentId, recordId, academicYearId }) => {
  const [rows, setRows] = useState<any[]>([]); const [open, setOpen] = useState(false); const [form] = Form.useForm()
  const loadRequest = useRef(0)
  const load = useCallback(async () => {
    const request = ++loadRequest.current
    try {
      const response = await apiClient.get('/academic-records/procedures/list', { params: { studentId } })
      if (request === loadRequest.current) setRows(Array.isArray(response.data) ? response.data : [])
    } catch {
      if (request === loadRequest.current) message.error('No se pudieron cargar los procedimientos')
    }
  }, [studentId])
  useEffect(() => {
    void load()
    return () => { loadRequest.current += 1 }
  }, [load])
  const create = async () => { const v = await form.validateFields(); try { await apiClient.post('/academic-records/procedures', { ...v, studentId, academicRecordId: recordId, academicYearId }); message.success('Procedimiento registrado'); setOpen(false); form.resetFields(); load() } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo registrar') } }
  const action = async (row: any, endpoint: string, body: any, ok: string) => { try { await apiClient.post(`/academic-records/procedures/${row.id}/${endpoint}`, body); message.success(ok); load() } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo completar la operación') } }
  const ask = (text: string) => window.prompt(text)?.trim()
  return <Card size="small" title="Reclamaciones, diligencias y otros procedimientos" extra={<Button icon={<PlusOutlined />} onClick={() => setOpen(true)}>Abrir expediente</Button>} style={{ marginTop: 16 }}>
    <Table rowKey="id" size="small" dataSource={rows} pagination={{ pageSize: 5 }} columns={[{ title: 'Referencia', dataIndex: 'reference' }, { title: 'Tipo', dataIndex: 'type', render: (v) => types[v] || v }, { title: 'Estado', dataIndex: 'status', render: (v) => <Tag>{states[v] || v}</Tag> }, { title: 'Plazo', dataIndex: 'deadlineAt', render: (v) => v ? new Date(v).toLocaleDateString('es-ES') : '—' }, { title: 'Acciones', render: (_, row) => <Space wrap>
      {!['resolved', 'notified', 'closed'].includes(row.status) && <Button size="small" onClick={() => { const body = ask('Informe de revisión del departamento/equipo docente:'); if (body) action(row, 'reviews', { body }, 'Informe incorporado') }}>Añadir revisión</Button>}
      {row.status === 'under_review' && <Button size="small" type="primary" onClick={() => { const resolution = ask('Resolución motivada:'); const outcome = resolution && ask('Resultado (estimada/desestimada/parcial):'); const reason = outcome && ask('Motivo administrativo de la resolución:'); if (resolution && outcome && reason) { const diligence = ask('Diligencia rectificativa, si procede:') || undefined; action(row, 'resolve', { resolution, outcome, reason, diligence }, 'Resolución registrada') } }}>Resolver</Button>}
      {row.status === 'resolved' && <Button size="small" onClick={() => { const acknowledgement = ask('Acuse o referencia de notificación:'); if (acknowledgement) action(row, 'notify', { acknowledgement }, 'Notificación registrada') }}>Notificar</Button>}
      {row.status === 'notified' && <Button size="small" type="primary" onClick={() => { const reason = ask('Motivo administrativo de cierre (mínimo 10 caracteres):'); if (reason) action(row, 'close', { reason }, 'Procedimiento cerrado de forma inmutable') }}>Cerrar expediente</Button>}
    </Space> }]} />
    <Modal title="Abrir procedimiento académico" open={open} onCancel={() => setOpen(false)} onOk={create} okText="Registrar">
      <Form form={form} layout="vertical"><Form.Item name="type" label="Tipo" rules={[{ required: true }]}><Select options={Object.entries(types).map(([value, label]) => ({ value, label }))} /></Form.Item><Form.Item name="deadlineAt" label="Fecha límite"><Input type="datetime-local" /></Form.Item><Form.Item name="request" label="Solicitud o hecho que origina el expediente" rules={[{ required: true, min: 10 }]}><Input.TextArea rows={6} /></Form.Item></Form>
    </Modal>
  </Card>
}
export default AcademicProceduresPanel
