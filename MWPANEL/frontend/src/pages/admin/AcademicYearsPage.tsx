import { useEffect, useState } from 'react'
import dayjs from 'dayjs'
import { useAcademicYear } from '../../contexts/AcademicYearContext'
import {
  Button,
  Space,
  Input,
  Modal,
  Form,
  message,
  Tag,
  Tooltip,
  Popconfirm,
  DatePicker,
  Alert,
} from 'antd'
import { Page, PageHeader, DataTable, FilterBar, StatCard } from '@/components/ui'
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  CalendarOutlined,
  SwapOutlined,
  ExclamationCircleOutlined,
  CheckCircleOutlined,
  InboxOutlined,
  FileTextOutlined,
  UnlockOutlined,
} from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import apiClient from '@services/apiClient'
import { YearClosureWizard } from '@/components/admin/year-closure/YearClosureWizard'
import { yearClosureService } from '@/services/yearClosureService'

const { RangePicker } = DatePicker

interface AcademicYear {
  id: string
  name: string
  startDate: string
  endDate: string
  isCurrent: boolean
  isArchived: boolean
  archivedAt?: string
  closedAt?: string
  closureReason?: string
  createdAt: string
  updatedAt: string
}

const AcademicYearsPage = () => {
  const { refetchCurrent, refetchAll } = useAcademicYear()
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([])
  const [loading, setLoading] = useState(true)
  const [isModalVisible, setIsModalVisible] = useState(false)
  const [editingAcademicYear, setEditingAcademicYear] = useState<AcademicYear | null>(null)
  const [searchValue, setSearchValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [form] = Form.useForm()
  const [wizardOpen, setWizardOpen] = useState(false)
  const [yearActionId, setYearActionId] = useState<string | null>(null)

  // Fetch academic years
  const fetchAcademicYears = async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await apiClient.get('/academic-years')
      setAcademicYears(response.data || [])
    } catch (error: any) {
      console.error('Error fetching academic years:', error)
      const errorMessage = error.response?.data?.message || 'Error al cargar años académicos'
      setError(errorMessage)
      message.error(errorMessage)
      setAcademicYears([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAcademicYears()
  }, [])

  // Handle create academic year (siempre como borrador; la activación es paso del asistente)
  const handleCreateAcademicYear = async (values: any) => {
    try {
      const dateRange = values.dateRange
      const payload = {
        name: values.name,
        startDate: dateRange[0].format('YYYY-MM-DD'),
        endDate: dateRange[1].format('YYYY-MM-DD'),
      }

      await apiClient.post('/academic-years', payload)
      message.success('Año académico creado')
      setIsModalVisible(false)
      form.resetFields()
      fetchAcademicYears()
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || 'Error al crear año académico'
      message.error(errorMessage)
      console.error('Error creating academic year:', error)
    }
  }

  // Handle edit academic year
  const handleEditAcademicYear = (academicYear: AcademicYear) => {
    setEditingAcademicYear(academicYear)
    form.setFieldsValue({
      name: academicYear.name,
      dateRange: [dayjs(academicYear.startDate), dayjs(academicYear.endDate)],
    })
    setIsModalVisible(true)
  }

  // Handle update academic year (solo nombre/fechas; el estado se gestiona desde el asistente)
  const handleUpdateAcademicYear = async (values: any) => {
    if (!editingAcademicYear) return

    try {
      const dateRange = values.dateRange
      const payload = {
        name: values.name,
        startDate: dateRange[0].format('YYYY-MM-DD'),
        endDate: dateRange[1].format('YYYY-MM-DD'),
      }

      await apiClient.put(`/academic-years/${editingAcademicYear.id}`, payload)
      message.success('Año académico actualizado')
      setIsModalVisible(false)
      setEditingAcademicYear(null)
      form.resetFields()
      fetchAcademicYears()
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || 'Error al actualizar año académico'
      message.error(errorMessage)
      console.error('Error updating academic year:', error)
    }
  }

  // Handle delete academic year (solo borradores: ni actual ni archivado)
  const handleDeleteAcademicYear = async (id: string) => {
    try {
      await apiClient.delete(`/academic-years/${id}`)
      message.success('Año académico eliminado')
      fetchAcademicYears()
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || 'Error al eliminar año académico'
      message.error(errorMessage)
      console.error('Error deleting academic year:', error)
    }
  }

  const refreshYearState = async () => {
    await fetchAcademicYears()
    await Promise.all([refetchAll(), refetchCurrent()])
  }

  const handleCloseAcademicYear = async (year: AcademicYear) => {
    try {
      setYearActionId(year.id)
      const response = await apiClient.put(`/academic-years/${year.id}/close`, { reason: `Cierre ordinario del curso académico ${year.name} confirmado por administración` })
      const records = response.data?.expediente?.records
      message.success(
        typeof records === 'number'
          ? `${year.name} cerrado y archivado. Expediente consolidado: ${records} registros.`
          : `${year.name} cerrado y archivado`,
      )
      await refreshYearState()
    } catch (error: any) {
      message.error(
        error.response?.data?.message ||
          'No se pudo cerrar el curso. No se ha archivado ningún dato.',
      )
    } finally {
      setYearActionId(null)
    }
  }

  const handleUnarchiveAcademicYear = async (year: AcademicYear) => {
    try {
      setYearActionId(year.id)
      await apiClient.put(`/academic-years/${year.id}/unarchive`)
      message.success(
        `${year.name} desarchivado. Sigue sin ser el curso actual hasta que se active expresamente.`,
      )
      await refreshYearState()
    } catch (error: any) {
      message.error(
        error.response?.data?.message || 'No se pudo desarchivar el año académico',
      )
    } finally {
      setYearActionId(null)
    }
  }

  // Filter + sort (por fecha de inicio, descendente)
  const filteredAcademicYears = academicYears
    .filter((academicYear) => academicYear.name.toLowerCase().includes(searchValue.toLowerCase()))
    .sort((a, b) => dayjs(b.startDate).valueOf() - dayjs(a.startDate).valueOf())

  const currentAcademicYear = academicYears.find((year) => year.isCurrent)
  const archivedCount = academicYears.filter((year) => year.isArchived).length
  const draftCount = academicYears.filter((year) => !year.isCurrent && !year.isArchived).length

  // Reanudabilidad del traspaso: si hay un cierre en curso persistido (el admin activó el año
  // nuevo y recargó), reanudar contra el año ANTIGUO en vez del recién activado (que ahora es
  // isCurrent). Si el año persistido ya no existe o está archivado, se considera obsoleto.
  const pendingHandover = yearClosureService.getPendingHandover()
  const resumeYear = pendingHandover
    ? academicYears.find((y) => y.id === pendingHandover.sourceYearId && !y.isArchived) ?? null
    : null
  if (pendingHandover && !resumeYear && academicYears.length > 0) {
    // Traspaso persistido obsoleto (año inexistente o ya archivado): limpiar.
    yearClosureService.clearHandover()
  }
  const wizardSource = resumeYear ?? currentAcademicYear
  const isResuming = !!resumeYear && resumeYear.id !== currentAcademicYear?.id

  const columns: ColumnsType<AcademicYear> = [
    {
      title: 'Año académico',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <Space>
          <CalendarOutlined style={{ color: record.isCurrent ? 'var(--mw-success)' : 'var(--mw-text-muted)' }} />
          <div>
            <div style={{ fontWeight: record.isCurrent ? 600 : 400 }}>{name}</div>
            <div style={{ fontSize: 12, color: 'var(--mw-text-secondary)' }}>
              {dayjs(record.startDate).format('DD/MM/YYYY')} - {dayjs(record.endDate).format('DD/MM/YYYY')}
            </div>
          </div>
        </Space>
      ),
    },
    {
      title: 'Estado',
      key: 'status',
      render: (_, record) =>
        record.isCurrent ? (
          <Tag color="success">Actual</Tag>
        ) : record.closedAt ? (
          <Tooltip title={record.closureReason || 'Cierre académico definitivo'}><Tag color="gold">Cerrado</Tag></Tooltip>
        ) : record.isArchived ? (
          <Tag color="default">Archivado temporal</Tag>
        ) : (
          <Tag color="cyan">Borrador</Tag>
        ),
    },
    {
      title: 'Acciones',
      key: 'actions',
      render: (_, record) => (
        <Space>
          {!record.isCurrent && !record.isArchived && (
            <Popconfirm
              title={`¿Cerrar y archivar ${record.name}?`}
              description="Primero se consolidará el expediente. Si ese proceso falla, el curso no se archivará. Después dejará de aparecer en las vistas operativas."
              onConfirm={() => handleCloseAcademicYear(record)}
              okText="Cerrar y archivar"
              cancelText="Cancelar"
            >
              <Button
                type="text"
                icon={<InboxOutlined />}
                loading={yearActionId === record.id}
              >
                Cerrar
              </Button>
            </Popconfirm>
          )}
          {record.isArchived && !record.closedAt && (
            <Popconfirm
              title={`¿Desarchivar ${record.name}?`}
              description="Volverá a estar disponible para correcciones administrativas, pero no sustituirá al curso actual."
              onConfirm={() => handleUnarchiveAcademicYear(record)}
              okText="Desarchivar"
              cancelText="Cancelar"
            >
              <Button
                type="text"
                icon={<UnlockOutlined />}
                loading={yearActionId === record.id}
              >
                Desarchivar
              </Button>
            </Popconfirm>
          )}
          <Tooltip title={record.isArchived ? 'Los años archivados no se pueden editar' : 'Editar'}>
            <span>
              <Button
                type="text"
                icon={<EditOutlined />}
                disabled={record.isArchived}
                onClick={() => handleEditAcademicYear(record)}
              />
            </span>
          </Tooltip>
          <Tooltip
            title={
              record.isCurrent || record.isArchived
                ? 'Solo se pueden eliminar años en borrador'
                : 'Eliminar'
            }
          >
            <span>
              <Popconfirm
                title="¿Eliminar este año académico?"
                description="Esta acción no se puede deshacer."
                onConfirm={() => handleDeleteAcademicYear(record.id)}
                okText="Sí"
                cancelText="No"
                disabled={record.isCurrent || record.isArchived}
              >
                <Button
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  disabled={record.isCurrent || record.isArchived}
                />
              </Popconfirm>
            </span>
          </Tooltip>
        </Space>
      ),
    },
  ]

  return (
    <Page>
      <PageHeader
        title="Gestión de años académicos"
        subtitle="Administra los periodos académicos del centro y traspasa el curso mediante el asistente guiado"
        actions={
          <Space>
            <Button
              icon={<PlusOutlined />}
              onClick={() => {
                setEditingAcademicYear(null)
                form.resetFields()
                setIsModalVisible(true)
              }}
            >
              Nuevo año académico
            </Button>
            <Tooltip title={!wizardSource ? 'Activa un año académico para poder iniciar el traspaso' : ''}>
              <span>
                <Button
                  type="primary"
                  icon={<SwapOutlined />}
                  disabled={!wizardSource}
                  onClick={() => setWizardOpen(true)}
                >
                  {isResuming && resumeYear ? `Reanudar cierre de ${resumeYear.name}` : 'Cerrar curso / Traspaso'}
                </Button>
              </span>
            </Tooltip>
          </Space>
        }
      />

      {!currentAcademicYear && (
        <Alert
          message="No hay ningún año académico activo"
          description="Crea o activa un año académico para que sirva como base de las operaciones del sistema."
          type="warning"
          icon={<ExclamationCircleOutlined />}
          showIcon
        />
      )}

      <Alert
        message="Un único curso operativo"
        description="El curso marcado como Actual alimenta por defecto horarios, grupos, asistencia, cuaderno, actividades y recursos. Al cerrar un curso se consolida su expediente y se archiva: conserva todo el histórico, pero deja de mezclarse con el trabajo diario. Los cursos archivados siguen disponibles mediante selección histórica explícita."
        type="info"
        showIcon
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <StatCard title="Total de años" value={academicYears.length} icon={<FileTextOutlined />} tone="blue" />
        <StatCard
          title="Año actual"
          value={currentAcademicYear ? currentAcademicYear.name : '—'}
          icon={<CheckCircleOutlined />}
          tone="green"
        />
        <StatCard title="Borradores" value={draftCount} icon={<PlusOutlined />} tone="green" />
        <StatCard title="Archivados" value={archivedCount} icon={<InboxOutlined />} tone="amber" />
      </div>

      <FilterBar
        search={{
          value: searchValue,
          onChange: setSearchValue,
          placeholder: 'Buscar año académico...',
        }}
      />

      <DataTable
        columns={columns}
        dataSource={filteredAcademicYears}
        rowKey="id"
        loading={loading}
        emptyTitle={error ? 'Error al cargar años académicos' : 'Sin años académicos'}
        emptyDescription={error ?? 'Crea el primer año académico para empezar.'}
        pagination={{
          total: filteredAcademicYears.length,
          pageSize: 10,
          showSizeChanger: true,
          showQuickJumper: true,
          showTotal: (total, range) =>
            `${range[0]}-${range[1]} de ${total} años académicos`,
        }}
      />

      {/* Create/Edit Academic Year Modal */}
      <Modal
        title={editingAcademicYear ? 'Editar año académico' : 'Nuevo año académico'}
        open={isModalVisible}
        onCancel={() => {
          setIsModalVisible(false)
          setEditingAcademicYear(null)
          form.resetFields()
        }}
        footer={null}
        width={560}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={editingAcademicYear ? handleUpdateAcademicYear : handleCreateAcademicYear}
        >
          <Form.Item
            name="name"
            label="Nombre del año académico"
            rules={[{ required: true, message: 'Ingrese el nombre del año académico' }]}
          >
            <Input placeholder={`Curso ${new Date().getFullYear()}-${new Date().getFullYear() + 1}`} />
          </Form.Item>

          <Form.Item
            name="dateRange"
            label="Periodo"
            rules={[{ required: true, message: 'Seleccione el periodo del año académico' }]}
          >
            <RangePicker
              style={{ width: '100%' }}
              placeholder={['Fecha de inicio', 'Fecha de fin']}
              format="DD/MM/YYYY"
            />
          </Form.Item>

          {editingAcademicYear?.isCurrent && (
            <Alert
              message="Este año académico está activo"
              description="El estado (activar/cerrar) se gestiona desde el asistente de traspaso, no desde este formulario."
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
            />
          )}

          <div className="flex justify-end space-x-2">
            <Button
              onClick={() => {
                setIsModalVisible(false)
                setEditingAcademicYear(null)
                form.resetFields()
              }}
            >
              Cancelar
            </Button>
            <Button type="primary" htmlType="submit">
              {editingAcademicYear ? 'Actualizar' : 'Crear'} año académico
            </Button>
          </div>
        </Form>
      </Modal>

      {/* Asistente de cierre / traspaso de año */}
      {wizardSource && (
        <YearClosureWizard
          open={wizardOpen}
          sourceYear={wizardSource}
          onClose={() => setWizardOpen(false)}
          onCompleted={async () => {
            await fetchAcademicYears()
            await Promise.all([refetchAll(), refetchCurrent()])
          }}
        />
      )}
    </Page>
  )
}

export default AcademicYearsPage
