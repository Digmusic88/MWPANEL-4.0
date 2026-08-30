import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card, Form, Input, Modal, Select, Space, Table, Tag, message } from 'antd'
import { DownloadOutlined, FileProtectOutlined, PlusOutlined, SignatureOutlined } from '@ant-design/icons'
import apiClient from '@services/apiClient'

interface Props { studentId: string; recordId: string }
interface DocumentRow { id: string; type: string; status: string; templateVersion: string; snapshotHash: string; signatures: any[]; createdAt: string; deliveredTo?: string }
const typeLabels: Record<string, string> = { official_record: 'Expediente académico', academic_history: 'Historial académico', academic_certificate: 'Certificación académica', final_stage_report: 'Informe final de etapa', transfer_report: 'Informe por traslado', evaluation_minutes: 'Acta de evaluación' }
const statusLabels: Record<string, string> = { draft: 'Borrador', pending_signatures: 'Pendiente de firma', final: 'Final', delivered: 'Entregado', revoked: 'Revocado' }
const statusColors: Record<string, string> = { draft: 'default', pending_signatures: 'orange', final: 'blue', delivered: 'green', revoked: 'red' }

const OfficialDocumentsPanel: React.FC<Props> = ({ studentId, recordId }) => {
  const [rows, setRows] = useState<DocumentRow[]>([]); const [open, setOpen] = useState(false); const [projectionOpen, setProjectionOpen] = useState(false); const [projectionRules, setProjectionRules] = useState<any[]>([]); const [form] = Form.useForm(); const [projectionForm] = Form.useForm()
  const loadRequest = useRef(0)
  const documentType = Form.useWatch('type', form)
  const load = useCallback(async () => {
    const request = ++loadRequest.current
    try {
      const response = await apiClient.get('/academic-records/official-documents/list', { params: { studentId } })
      if (request === loadRequest.current) setRows(Array.isArray(response.data) ? response.data : [])
    } catch {
      if (request === loadRequest.current) message.error('No se pudieron cargar los documentos oficiales')
    }
  }, [studentId])
  useEffect(() => {
    void load()
    return () => { loadRequest.current += 1 }
  }, [load])
  const create = async () => { const values = await form.validateFields(); try { await apiClient.post('/academic-records/official-documents', { ...values, academicRecordId: recordId }); message.success('Instantánea documental creada'); setOpen(false); form.resetFields(); load() } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo crear el documento') } }
  const action = async (row: DocumentRow, endpoint: string, body: any, success: string) => { try { await apiClient.post(`/academic-records/official-documents/${row.id}/${endpoint}`, body); message.success(success); load() } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo completar la operación') } }
  const ask = (label: string) => window.prompt(label)?.trim()
  const download = async (row: DocumentRow) => { try { const response = await apiClient.get(`/academic-records/official-documents/${row.id}/download`, { responseType: 'blob' }); const url = URL.createObjectURL(response.data); const a = document.createElement('a'); a.href = url; a.download = `${typeLabels[row.type] || row.type}.pdf`; a.click(); URL.revokeObjectURL(url) } catch { message.error('No se pudo descargar el documento') } }
  const openProjections = async () => { try { const r = await apiClient.get('/academic-records/official-grade-projections'); setProjectionRules(r.data || []); setProjectionOpen(true) } catch { message.error('No se pudieron cargar las escalas') } }
  const saveProjection = async () => { const v = await projectionForm.validateFields(); const bands = String(v.bandsText).split('\n').map((line) => line.split('|')).filter((x) => x.length === 3).map(([min, max, label]) => ({ min: Number(min), max: Number(max), label: label.trim() })); try { await apiClient.post('/academic-records/official-grade-projections', { ...v, bands, bandsText: undefined }); message.success('Regla de proyección guardada'); projectionForm.resetFields(); openProjections() } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo guardar la regla') } }

  return <Card size="small" title="Documentación académica versionada" extra={<Space><Button onClick={openProjections}>Escalas oficiales</Button><Button icon={<PlusOutlined />} onClick={() => setOpen(true)}>Nuevo documento</Button></Space>} style={{ marginTop: 16 }}>
    <Table rowKey="id" size="small" dataSource={rows} pagination={{ pageSize: 5 }} columns={[
      { title: 'Documento', dataIndex: 'type', render: (v) => typeLabels[v] || v },
      { title: 'Estado', dataIndex: 'status', render: (v) => <Tag color={statusColors[v]}>{statusLabels[v] || v}</Tag> },
      { title: 'Versión', dataIndex: 'templateVersion' },
      { title: 'Integridad', dataIndex: 'snapshotHash', render: (v) => <code>{String(v).slice(0, 12)}…</code> },
      { title: 'Firmas', render: (_, row) => row.signatures?.length || 0 },
      { title: 'Acciones', render: (_, row) => <Space wrap>
        {row.status === 'draft' && <Button size="small" icon={<FileProtectOutlined />} onClick={() => { const reason = ask('Motivo para pasar el documento a firma:'); if (reason) action(row, 'request-signatures', { reason }, 'Documento enviado a firma') }}>A firma</Button>}
        {row.status === 'pending_signatures' && <Button size="small" icon={<SignatureOutlined />} onClick={() => action(row, 'sign', {}, 'Firma registrada')}>Firmar</Button>}
        {row.status === 'pending_signatures' && <Button size="small" type="primary" onClick={() => { const reason = ask('Acuerdo de aprobación y emisión:'); if (reason) action(row, 'finalize', { reason }, 'Documento final emitido') }}>Emitir</Button>}
        {['final', 'delivered'].includes(row.status) && <Button size="small" icon={<DownloadOutlined />} onClick={() => download(row)}>PDF</Button>}
        {row.status === 'final' && <Button size="small" onClick={() => { const deliveredTo = ask('Destinatario de la entrega:'); const acknowledgement = deliveredTo && ask('Referencia o acuse de recepción:'); if (deliveredTo && acknowledgement) action(row, 'deliver', { deliveredTo, acknowledgement }, 'Entrega registrada') }}>Registrar entrega</Button>}
      </Space> },
    ]} />
    <Modal title="Generar documento académico" open={open} onCancel={() => setOpen(false)} onOk={create} okText="Crear instantánea">
      <Form form={form} layout="vertical" initialValues={{ templateVersion: 'navarra-2026.1' }}>
        <Form.Item name="type" label="Tipo documental" rules={[{ required: true }]}><Select options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))} /></Form.Item>
        <Form.Item name="curricularRegulation" label="Normativa curricular aplicable" rules={[{ required: true, min: 5 }]}><Input placeholder="Orden Foral / Real Decreto aplicable" /></Form.Item>
        <Form.Item name="templateVersion" label="Versión de plantilla" rules={[{ required: true }]}><Input /></Form.Item>
        {documentType === 'transfer_report' && <><Form.Item name={['transfer', 'destinationCenter']} label="Centro de destino" rules={[{ required: true }]}><Input /></Form.Item><Form.Item name={['transfer', 'transferDate']} label="Fecha de traslado" rules={[{ required: true }]}><Input type="date" /></Form.Item><Form.Item name={['transfer', 'receiptReference']} label="Referencia de recepción"><Input /></Form.Item></>}
      </Form>
    </Modal>
    <Modal title="Reglas versionadas de proyección oficial" width={760} open={projectionOpen} onCancel={() => setProjectionOpen(false)} onOk={saveProjection} okText="Guardar nueva regla">
      <Table rowKey="id" size="small" pagination={false} dataSource={projectionRules} columns={[{ title: 'Etapa', dataIndex: 'stagePattern' }, { title: 'Escala', dataIndex: 'scaleType' }, { title: 'Versión', dataIndex: 'version' }, { title: 'Curso', dataIndex: 'academicYearId', render: (v) => v || 'Todos' }]} style={{ marginBottom: 16 }} />
      <Form form={projectionForm} layout="vertical"><Space align="start" wrap><Form.Item name="stagePattern" label="Patrón de etapa" rules={[{ required: true }]}><Input placeholder="Primaria|ESO" /></Form.Item><Form.Item name="scaleType" label="Escala" rules={[{ required: true }]}><Select style={{ width: 180 }} options={[{ value: 'qualitative', label: 'IN/SU/BI/NT/SB' }, { value: 'numeric_0_10', label: '0–10' }]} /></Form.Item><Form.Item name="version" label="Versión" rules={[{ required: true }]}><Input placeholder="navarra-2026.2" /></Form.Item></Space><Form.Item name="bandsText" label="Tramos: mínimo | máximo | resultado (uno por línea)" rules={[{ required: true }]}><Input.TextArea rows={6} placeholder={'0|49.999|IN\n50|59.999|SU\n60|69.999|BI\n70|89.999|NT\n90|100|SB'} /></Form.Item></Form>
    </Modal>
  </Card>
}
export default OfficialDocumentsPanel
