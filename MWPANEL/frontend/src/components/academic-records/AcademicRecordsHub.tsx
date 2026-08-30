import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert, Button, Card, Col, Drawer, Form, Input, InputNumber, Row, Select,
  Space, Statistic, Switch, Table, Tag, Typography, message,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  CheckCircleOutlined, EditOutlined, EyeOutlined,
  FileDoneOutlined, ReloadOutlined, WarningOutlined,
} from '@ant-design/icons'
import apiClient from '@services/apiClient'
import ExpedienteViewer from './ExpedienteViewer'
import { SyncExpedienteButton } from './SyncExpedienteButton'
import BuildYearExpedientesButton from './BuildYearExpedientesButton'
import OfficialDocumentsPanel from './OfficialDocumentsPanel'
import AcademicProceduresPanel from './AcademicProceduresPanel'

interface AcademicYear { id: string; name: string; isCurrent?: boolean }
interface HubRow {
  studentId: string; studentName: string; enrollmentNumber: string
  educationalLevel: string | null; course: string | null; classGroup: string | null
  recordId: string | null; status: string | null; finalGPA: number | string | null
  isPromoted: boolean; absences: number; tardiness: number
  observations: string | null; promotionNotes: string | null
  entriesCount: number; annualEntriesCount: number; hasRecord: boolean
  incomplete: boolean; updatedAt: string | null
}
interface HubResponse {
  academicYear: string | null
  summary: { students: number; withRecord: number; missingRecord: number; incomplete: number; promoted: number }
  rows: HubRow[]
}

const statusLabel: Record<string, string> = {
  active: 'Activo', completed: 'Completado', transferred: 'Trasladado', archived: 'Archivado',
}

const AcademicRecordsHub: React.FC = () => {
  const [years, setYears] = useState<AcademicYear[]>([])
  const [year, setYear] = useState<string>()
  const [data, setData] = useState<HubResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [stateFilter, setStateFilter] = useState<'all' | 'missing' | 'incomplete' | 'complete'>('all')
  const [selected, setSelected] = useState<HubRow | null>(null)
  const [editing, setEditing] = useState<HubRow | null>(null)
  const [saving, setSaving] = useState(false)
  const [form] = Form.useForm()

  const loadYears = useCallback(async () => {
    const response = await apiClient.get('/academic-years')
    const list: AcademicYear[] = response.data || []
    setYears(list)
    setYear((current) => current || list.find((item) => item.isCurrent)?.name || list[0]?.name)
  }, [])

  const loadHub = useCallback(async () => {
    if (!year) return
    setLoading(true)
    try {
      const response = await apiClient.get('/academic-records/admin/hub', { params: { academicYear: year } })
      setData(response.data)
      setSelected((current) => current
        ? response.data.rows.find((row: HubRow) => row.studentId === current.studentId) || null
        : null)
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudo cargar la centralita de expedientes')
    } finally {
      setLoading(false)
    }
  }, [year])

  useEffect(() => { loadYears().catch(() => message.error('No se pudieron cargar los años académicos')) }, [loadYears])
  useEffect(() => { loadHub() }, [loadHub])

  const filtered = useMemo(() => (data?.rows || []).filter((row) => {
    const needle = search.trim().toLocaleLowerCase('es')
    const matchesSearch = !needle || [row.studentName, row.enrollmentNumber, row.course, row.classGroup, row.educationalLevel]
      .some((value) => String(value || '').toLocaleLowerCase('es').includes(needle))
    const matchesState = stateFilter === 'all'
      || (stateFilter === 'missing' && !row.hasRecord)
      || (stateFilter === 'incomplete' && row.hasRecord && row.incomplete)
      || (stateFilter === 'complete' && row.hasRecord && !row.incomplete)
    return matchesSearch && matchesState
  }), [data, search, stateFilter])

  const openEdit = (row: HubRow) => {
    if (!row.recordId) return
    setEditing(row)
    form.setFieldsValue({
      status: row.status, finalGPA: row.finalGPA == null ? null : Number(row.finalGPA),
      absences: row.absences, tardiness: row.tardiness, isPromoted: row.isPromoted,
      observations: row.observations, promotionNotes: row.promotionNotes,
    })
  }

  const saveRecord = async () => {
    if (!editing?.recordId) return
    const values = await form.validateFields()
    setSaving(true)
    try {
      await apiClient.put(`/academic-records/${editing.recordId}`, values)
      message.success('Expediente actualizado y registrado')
      setEditing(null)
      await loadHub()
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudo actualizar el expediente')
    } finally { setSaving(false) }
  }

  const columns: ColumnsType<HubRow> = [
    {
      title: 'Alumno', key: 'student', sorter: (a, b) => a.studentName.localeCompare(b.studentName, 'es'),
      render: (_, row) => <div><strong>{row.studentName}</strong><div style={{ color: '#777', fontSize: 12 }}>{row.enrollmentNumber}</div></div>,
    },
    { title: 'Etapa / curso', key: 'course', render: (_, row) => <div>{row.course || row.educationalLevel || 'Sin asignar'}<div style={{ color: '#777', fontSize: 12 }}>{row.classGroup || 'Sin grupo'}</div></div> },
    {
      title: 'Expediente', key: 'record',
      render: (_, row) => !row.hasRecord
        ? <Tag color="red">No creado</Tag>
        : row.incomplete ? <Tag color="orange">Sin cierre anual</Tag> : <Tag color="green">Completo</Tag>,
    },
    { title: 'Estado', dataIndex: 'status', key: 'status', render: (value) => value ? <Tag>{statusLabel[value] || value}</Tag> : '—' },
    { title: 'Media', dataIndex: 'finalGPA', key: 'gpa', align: 'right', render: (value) => value == null ? '—' : `${Number(value).toFixed(2)} / 100` },
    { title: 'Promoción', dataIndex: 'isPromoted', key: 'promoted', render: (value) => value ? <Tag color="green">Sí</Tag> : <Tag>No</Tag> },
    { title: 'Actualizado', dataIndex: 'updatedAt', key: 'updated', render: (value) => value ? new Date(value).toLocaleDateString('es-ES') : '—' },
    {
      title: 'Acciones', key: 'actions', fixed: 'right', width: 150,
      render: (_, row) => <Space>
        <Button aria-label={`Consultar ${row.studentName}`} icon={<EyeOutlined />} onClick={() => setSelected(row)} />
        <Button aria-label={`Editar ${row.studentName}`} icon={<EditOutlined />} disabled={!row.recordId} onClick={() => openEdit(row)} />
      </Space>,
    },
  ]

  return <>
    <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
      <Col xs={12} md={4}><Card><Statistic title="Alumnos" value={data?.summary.students || 0} /></Card></Col>
      <Col xs={12} md={5}><Card><Statistic title="Con expediente" value={data?.summary.withRecord || 0} prefix={<FileDoneOutlined />} /></Card></Col>
      <Col xs={12} md={5}><Card><Statistic title="Sin expediente" value={data?.summary.missingRecord || 0} valueStyle={{ color: data?.summary.missingRecord ? '#cf1322' : undefined }} prefix={<WarningOutlined />} /></Card></Col>
      <Col xs={12} md={5}><Card><Statistic title="Requieren revisión" value={data?.summary.incomplete || 0} valueStyle={{ color: data?.summary.incomplete ? '#d46b08' : undefined }} /></Card></Col>
      <Col xs={12} md={5}><Card><Statistic title="Promocionan" value={data?.summary.promoted || 0} prefix={<CheckCircleOutlined />} /></Card></Col>
    </Row>

    <Card title="Centralita de expedientes" style={{ marginBottom: 16 }}>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select aria-label="Año académico" value={year} onChange={setYear} style={{ width: 150 }} options={years.map((item) => ({ value: item.name, label: item.name }))} />
        <Input.Search allowClear placeholder="Nombre, matrícula, curso o grupo" value={search} onChange={(event) => setSearch(event.target.value)} style={{ width: 300 }} />
        <Select value={stateFilter} onChange={setStateFilter} style={{ width: 190 }} options={[
          { value: 'all', label: 'Todos los expedientes' }, { value: 'missing', label: 'Sin expediente' },
          { value: 'incomplete', label: 'Requieren revisión' }, { value: 'complete', label: 'Completos' },
        ]} />
        <Button icon={<ReloadOutlined />} onClick={loadHub}>Actualizar</Button>
        <BuildYearExpedientesButton academicYearId={years.find((item) => item.name === year)?.id} />
      </Space>
      {(data?.summary.missingRecord || 0) > 0 && <Alert showIcon type="warning" style={{ marginBottom: 12 }} message={`${data?.summary.missingRecord} alumnos no tienen expediente para ${year}. Puede generarlos con “Generar expedientes del año”.`} />}
      <Table rowKey="studentId" loading={loading} dataSource={filtered} columns={columns} scroll={{ x: 1050 }} pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (total) => `${total} alumnos` }} />
    </Card>

    {selected && <Card
      title={`Consulta · ${selected.studentName}`}
      extra={<Space>
        {year && <SyncExpedienteButton studentId={selected.studentId} academicYearName={year} />}
        {selected.recordId && <Button icon={<EditOutlined />} onClick={() => openEdit(selected)}>Modificar datos administrativos</Button>}
      </Space>}
      style={{ marginBottom: 16 }}
    >
      <ExpedienteViewer key={`${selected.studentId}-${year}`} studentId={selected.studentId} initialAcademicYearName={year} showPdfButton showLomloeProgress />
      {selected.recordId && <OfficialDocumentsPanel studentId={selected.studentId} recordId={selected.recordId} />}
      {selected.recordId && <AcademicProceduresPanel studentId={selected.studentId} recordId={selected.recordId} academicYearId={years.find((item) => item.name === year)?.id} />}
    </Card>}

    <Drawer title={editing ? `Modificar expediente · ${editing.studentName}` : 'Modificar expediente'} width={520} open={!!editing} onClose={() => setEditing(null)} extra={<Button type="primary" loading={saving} onClick={saveRecord}>Guardar cambios</Button>}>
      <Alert type="info" showIcon message="Los resultados por asignatura se sincronizan desde el sistema de evaluación. Aquí se modifican únicamente los datos administrativos del expediente." style={{ marginBottom: 16 }} />
      <Form form={form} layout="vertical">
        <Form.Item name="status" label="Estado" rules={[{ required: true }]}><Select options={Object.entries(statusLabel).map(([value, label]) => ({ value, label }))} /></Form.Item>
        <Form.Item name="finalGPA" label="Media final propia (0–100)" rules={[{ type: 'number', min: 0, max: 100 }]}><InputNumber min={0} max={100} precision={2} style={{ width: '100%' }} /></Form.Item>
        <Row gutter={12}><Col span={12}><Form.Item name="absences" label="Faltas"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item></Col><Col span={12}><Form.Item name="tardiness" label="Retrasos"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item></Col></Row>
        <Form.Item name="isPromoted" label="Decisión de promoción" valuePropName="checked"><Switch checkedChildren="Promociona" unCheckedChildren="No promociona" /></Form.Item>
        <Form.Item name="promotionNotes" label="Motivación/observaciones de promoción"><Input.TextArea rows={3} maxLength={2000} showCount /></Form.Item>
        <Form.Item name="observations" label="Observaciones generales"><Input.TextArea rows={5} maxLength={4000} showCount /></Form.Item>
      </Form>
    </Drawer>
  </>
}

export default AcademicRecordsHub
