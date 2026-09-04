import React, { useState, useEffect } from 'react';
import {
  Card,
  Button,
  Space,
  Typography,
  Modal,
  Form,
  Input,
  DatePicker,
  Select,
  message,
  Tag,
  Popconfirm,
  Row,
  Col,
  Alert,
  Timeline,
  Drawer,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  PlayCircleOutlined,
  LockOutlined,
  AuditOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import apiClient from '@services/apiClient';
import { Page, PageHeader, DataTable } from '@/components/ui';
import EvaluationSessionsPanel from '@/components/evaluation/EvaluationSessionsPanel';
import EvaluationQualityPanel from '@/components/evaluation/EvaluationQualityPanel';

const { Text } = Typography;
const { RangePicker } = DatePicker;
const { Option } = Select;

interface EvaluationPeriod {
  id: string;
  name: string;
  type: 'continuous' | 'trimester_1' | 'trimester_2' | 'trimester_3' | 'final' | 'extraordinary';
  startDate: string;
  endDate: string;
  isActive: boolean;
  academicYear: {
    id: string;
    name: string;
  };
  createdAt: string;
  updatedAt: string;
  workflowState?: 'draft' | 'review' | 'published' | 'closed';
  closedAt?: string | null;
  reopenReason?: string | null;
}

interface AuditEntry { id: string; action: string; reason: string; actorUserId?: string; previousValue?: any; newValue?: any; createdAt: string }

interface AcademicYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isArchived: boolean;
}

const PERIOD_TYPE_LABELS = {
  continuous: 'Evaluación Continua',
  trimester_1: '1º Trimestre',
  trimester_2: '2º Trimestre', 
  trimester_3: '3º Trimestre',
  final: 'Evaluación Final',
  extraordinary: 'Evaluación Extraordinaria',
};

const PERIOD_TYPE_COLORS = {
  continuous: 'blue',
  trimester_1: 'green',
  trimester_2: 'orange',
  trimester_3: 'purple',
  final: 'red',
  extraordinary: 'magenta',
};

const WORKFLOW_LABELS = { draft: 'Borrador', review: 'En revisión', published: 'Publicado', closed: 'Cerrado' };
const WORKFLOW_COLORS = { draft: 'default', review: 'orange', published: 'blue', closed: 'red' };

const EvaluationPeriodsPage: React.FC = () => {
  const [periods, setPeriods] = useState<EvaluationPeriod[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<EvaluationPeriod | null>(null);
  const [form] = Form.useForm();
  const [editForm] = Form.useForm();
  const [transitionForm] = Form.useForm();
  const [transition, setTransition] = useState<{ period: EvaluationPeriod; state: string; reopen?: boolean } | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string>();

  const selectedAcademicYear = academicYears.find(
    year => year.id === selectedAcademicYearId,
  );

  useEffect(() => {
    fetchAcademicYears();
  }, []);

  useEffect(() => {
    if (selectedAcademicYearId) fetchPeriods(selectedAcademicYearId);
  }, [selectedAcademicYearId]);

  const fetchPeriods = async (academicYearId = selectedAcademicYearId) => {
    if (!academicYearId) {
      setPeriods([]);
      return;
    }
    try {
      setLoading(true);
      const response = await apiClient.get('/evaluations/periods', {
        params: { academicYearId },
      });
      setPeriods(response.data);
    } catch (error: any) {
      console.error('Error fetching periods:', error);
      message.error('Error al cargar períodos de evaluación');
    } finally {
      setLoading(false);
    }
  };

  const fetchAcademicYears = async () => {
    try {
      const response = await apiClient.get('/academic-years');
      const years = response.data || [];
      setAcademicYears(years);
      setSelectedAcademicYearId(current =>
        current && years.some((year: AcademicYear) => year.id === current)
          ? current
          : years.find((year: AcademicYear) => year.isCurrent && !year.isArchived)?.id,
      );
    } catch (error: any) {
      console.error('Error fetching academic years:', error);
    }
  };

  const handleInitializePeriods = async () => {
    try {
      setLoading(true);
      const response = await apiClient.post('/evaluations/periods/initialize');
      message.success('Períodos de evaluación inicializados correctamente');
      fetchPeriods();
    } catch (error: any) {
      console.error('Error initializing periods:', error);
      message.error('Error al inicializar períodos de evaluación');
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePeriod = async (values: any) => {
    try {
      const periodData = {
        ...values,
        startDate: values.dateRange[0].format('YYYY-MM-DD'),
        endDate: values.dateRange[1].format('YYYY-MM-DD'),
      };
      delete periodData.dateRange;

      await apiClient.post('/evaluations/periods', periodData);
      message.success('Período creado exitosamente');
      setModalVisible(false);
      form.resetFields();
      fetchPeriods();
    } catch (error: any) {
      console.error('Error creating period:', error);
      message.error('Error al crear período');
    }
  };

  const handleUpdatePeriod = async (values: any) => {
    if (!selectedPeriod) return;

    try {
      const updateData = {
        ...values,
        startDate: values.dateRange[0].format('YYYY-MM-DD'),
        endDate: values.dateRange[1].format('YYYY-MM-DD'),
      };
      delete updateData.dateRange;

      await apiClient.patch(`/evaluations/periods/${selectedPeriod.id}`, updateData);
      message.success('Período actualizado exitosamente');
      setEditModalVisible(false);
      setSelectedPeriod(null);
      editForm.resetFields();
      fetchPeriods();
    } catch (error: any) {
      console.error('Error updating period:', error);
      message.error('Error al actualizar período');
    }
  };

  const handleDeletePeriod = async (periodId: string) => {
    try {
      await apiClient.delete(`/evaluations/periods/${periodId}`, { data: { reason: 'Eliminación confirmada desde administración' } });
      message.success('Período eliminado exitosamente');
      fetchPeriods();
    } catch (error: any) {
      console.error('Error deleting period:', error);
      message.error('Error al eliminar período');
    }
  };

  const openEditModal = (period: EvaluationPeriod) => {
    setSelectedPeriod(period);
    editForm.setFieldsValue({
      name: period.name,
      type: period.type,
      academicYearId: period.academicYear.id,
      dateRange: [dayjs(period.startDate), dayjs(period.endDate)],
      isActive: period.isActive,
      reason: '',
    });
    setEditModalVisible(true);
  };

  const submitTransition = async () => {
    if (!transition) return;
    const { reason } = await transitionForm.validateFields();
    try {
      if (transition.reopen) await apiClient.post(`/evaluations/periods/${transition.period.id}/reopen`, { reason });
      else await apiClient.post(`/evaluations/periods/${transition.period.id}/transition`, { state: transition.state, reason });
      message.success(transition.reopen ? 'Período reabierto con trazabilidad' : 'Estado formal actualizado');
      setTransition(null);
      transitionForm.resetFields();
      fetchPeriods();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudo cambiar el estado formal');
    }
  };

  const openAudit = async (period: EvaluationPeriod) => {
    try {
      const response = await apiClient.get('/evaluations/audit-log', { params: { entityType: 'evaluation_period', entityId: period.id } });
      setAuditEntries(response.data || []);
      setAuditOpen(true);
    } catch { message.error('No se pudo cargar la auditoría'); }
  };

  const workflowActions = (period: EvaluationPeriod) => {
    const state = period.workflowState || 'draft';
    const next = state === 'draft' ? 'review' : state === 'review' ? 'published' : state === 'published' ? 'closed' : null;
    return <Space wrap>
      {next && <Button icon={next === 'closed' ? <LockOutlined /> : <PlayCircleOutlined />} onClick={() => setTransition({ period, state: next })}>
        {next === 'review' ? 'Enviar a revisión' : next === 'published' ? 'Publicar' : 'Cerrar período'}
      </Button>}
      {state === 'closed' && <Button onClick={() => setTransition({ period, state: 'review', reopen: true })}>Reabrir</Button>}
      <Button aria-label="Ver auditoría" icon={<AuditOutlined />} onClick={() => openAudit(period)} />
    </Space>;
  };

  const columns: ColumnsType<EvaluationPeriod> = [
    {
      title: 'Nombre',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record: EvaluationPeriod) => (
        <div>
          <Text strong>{name}</Text>
          <br />
          <Tag color={PERIOD_TYPE_COLORS[record.type]}>
            {PERIOD_TYPE_LABELS[record.type]}
          </Tag>
        </div>
      ),
    },
    {
      title: 'Año Académico',
      key: 'academicYear',
      render: (_, record: EvaluationPeriod) => (
        <Text>{record.academicYear.name}</Text>
      ),
    },
    {
      title: 'Fechas',
      key: 'dates',
      render: (_, record: EvaluationPeriod) => (
        <div>
          <div><Text strong>Inicio:</Text> {dayjs(record.startDate).format('DD/MM/YYYY')}</div>
          <div><Text strong>Fin:</Text> {dayjs(record.endDate).format('DD/MM/YYYY')}</div>
        </div>
      ),
    },
    {
      title: 'Estado',
      key: 'status',
      render: (_, record: EvaluationPeriod) => (
        <Space direction="vertical" size={2}>
          <Tag color={WORKFLOW_COLORS[record.workflowState || 'draft']}>{WORKFLOW_LABELS[record.workflowState || 'draft']}</Tag>
          <Tag color={record.isActive ? 'green' : 'default'} icon={record.isActive ? <CheckCircleOutlined /> : undefined}>{record.isActive ? 'Activo' : 'Inactivo'}</Tag>
        </Space>
      ),
    },
    {
      title: 'Acciones',
      key: 'actions',
      render: (_, record: EvaluationPeriod) => (
        <Space>
          <Button
            type="text"
            icon={<EditOutlined />}
            disabled={(record.workflowState || 'draft') === 'closed'}
            onClick={() => openEditModal(record)}
          />
          {workflowActions(record)}
          <Popconfirm
            title="¿Estás seguro de eliminar este período?"
            description="Esta acción no se puede deshacer."
            onConfirm={() => handleDeletePeriod(record.id)}
            okText="Sí"
            cancelText="No"
          >
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              disabled={(record.workflowState || 'draft') === 'closed'}
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <Page>
      {/* Header */}
      <PageHeader
        title="Períodos de Evaluación"
        subtitle="Gestiona los períodos de evaluación del centro educativo"
        actions={
          <Space>
            <Select
              style={{ minWidth: 220 }}
              value={selectedAcademicYearId}
              onChange={setSelectedAcademicYearId}
              placeholder="Curso académico"
            >
              {academicYears.map(year => (
                <Option key={year.id} value={year.id}>
                  {year.name}
                  {year.isCurrent ? ' · Actual' : ''}
                  {year.isArchived ? ' · Archivado' : ''}
                </Option>
              ))}
            </Select>
            <Button
              icon={<CalendarOutlined />}
              onClick={handleInitializePeriods}
              loading={loading}
              disabled={!selectedAcademicYear?.isCurrent || selectedAcademicYear?.isArchived}
            >
              Inicializar Períodos
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                form.setFieldValue('academicYearId', selectedAcademicYearId);
                setModalVisible(true);
              }}
              disabled={selectedAcademicYear?.isArchived || !selectedAcademicYearId}
            >
              Nuevo Período
            </Button>
          </Space>
        }
      />

      {/* Información */}
      <Alert
        message="Gestión de Períodos de Evaluación"
        description="Flujo formal: borrador → revisión → publicado → cerrado. El cierre bloquea cambios en backend; cualquier reapertura queda motivada y registrada en una auditoría inmutable."
        type="info"
        showIcon
      />

      {/* Tabla de períodos */}
      <Card>
        <DataTable
          columns={columns}
          dataSource={periods}
          rowKey="id"
          loading={loading}
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total, range) =>
              `${range[0]}-${range[1]} de ${total} períodos`,
          }}
        />
      </Card>
      <EvaluationSessionsPanel periods={periods} />
      <EvaluationQualityPanel periods={periods} />

      <Modal title={transition?.reopen ? 'Reabrir período cerrado' : 'Confirmar cambio de estado'} open={!!transition} onCancel={() => setTransition(null)} onOk={submitTransition} okText="Confirmar">
        <Alert type={transition?.state === 'closed' ? 'warning' : 'info'} showIcon message={transition?.state === 'closed' ? 'El cierre bloqueará la modificación de evaluaciones y calificaciones.' : `Nuevo estado: ${WORKFLOW_LABELS[(transition?.state as keyof typeof WORKFLOW_LABELS) || 'draft']}`} style={{ marginBottom: 16 }} />
        <Form form={transitionForm} layout="vertical"><Form.Item name="reason" label="Motivo / acuerdo" rules={[{ required: true, min: transition?.reopen ? 10 : 3 }]}><Input.TextArea rows={4} maxLength={1000} showCount /></Form.Item></Form>
      </Modal>

      <Drawer title="Auditoría académica del período" width={560} open={auditOpen} onClose={() => setAuditOpen(false)}>
        <Timeline items={auditEntries.map((entry) => ({ color: entry.action === 'reopened' ? 'orange' : 'blue', children: <div><strong>{entry.action}</strong><div>{entry.reason}</div><Text type="secondary">{dayjs(entry.createdAt).format('DD/MM/YYYY HH:mm')}</Text></div> }))} />
        {!auditEntries.length && <Text type="secondary">Sin movimientos registrados.</Text>}
      </Drawer>

      {/* Modal crear período */}
      <Modal
        title="Nuevo Período de Evaluación"
        open={modalVisible}
        onCancel={() => {
          setModalVisible(false);
          form.resetFields();
        }}
        footer={null}
        width={600}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleCreatePeriod}
          initialValues={{ isActive: true }}
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="name"
                label="Nombre del Período"
                rules={[{ required: true, message: 'Ingrese el nombre del período' }]}
              >
                <Input placeholder="ej. 1º Trimestre" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="type"
                label="Tipo de Período"
                rules={[{ required: true, message: 'Seleccione el tipo' }]}
              >
                <Select placeholder="Seleccionar tipo">
                  {Object.entries(PERIOD_TYPE_LABELS).map(([key, label]) => (
                    <Option key={key} value={key}>
                      {label}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="academicYearId"
                label="Año Académico"
                rules={[{ required: true, message: 'Seleccione el año académico' }]}
              >
                <Select placeholder="Seleccionar año académico">
                  {academicYears.map(year => (
                    <Option key={year.id} value={year.id} disabled={year.isArchived}>
                      {year.name} {year.isCurrent && <Tag color="green">Actual</Tag>}
                      {year.isArchived && <Tag>Archivado</Tag>}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="dateRange"
                label="Fechas del Período"
                rules={[{ required: true, message: 'Seleccione las fechas' }]}
              >
                <RangePicker 
                  style={{ width: '100%' }}
                  format="DD/MM/YYYY"
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="isActive"
            valuePropName="checked"
          >
            <Input type="checkbox" />
            <Text> Período activo</Text>
          </Form.Item>

          <div className="flex justify-end space-x-2 mt-6">
            <Button onClick={() => setModalVisible(false)}>
              Cancelar
            </Button>
            <Button type="primary" htmlType="submit">
              Crear Período
            </Button>
          </div>
        </Form>
      </Modal>

      {/* Modal editar período */}
      <Modal
        title="Editar Período de Evaluación"
        open={editModalVisible}
        onCancel={() => {
          setEditModalVisible(false);
          setSelectedPeriod(null);
          editForm.resetFields();
        }}
        footer={null}
        width={600}
      >
        <Form
          form={editForm}
          layout="vertical"
          onFinish={handleUpdatePeriod}
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="name"
                label="Nombre del Período"
                rules={[{ required: true, message: 'Ingrese el nombre del período' }]}
              >
                <Input placeholder="ej. 1º Trimestre" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="type"
                label="Tipo de Período"
                rules={[{ required: true, message: 'Seleccione el tipo' }]}
              >
                <Select placeholder="Seleccionar tipo">
                  {Object.entries(PERIOD_TYPE_LABELS).map(([key, label]) => (
                    <Option key={key} value={key}>
                      {label}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="academicYearId"
                label="Año Académico"
                rules={[{ required: true, message: 'Seleccione el año académico' }]}
              >
                <Select placeholder="Seleccionar año académico">
                  {academicYears.map(year => (
                    <Option key={year.id} value={year.id} disabled={year.isArchived}>
                      {year.name} {year.isCurrent && <Tag color="green">Actual</Tag>}
                      {year.isArchived && <Tag>Archivado</Tag>}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="dateRange"
                label="Fechas del Período"
                rules={[{ required: true, message: 'Seleccione las fechas' }]}
              >
                <RangePicker 
                  style={{ width: '100%' }}
                  format="DD/MM/YYYY"
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="reason" label="Motivo de la modificación" rules={[{ required: true, min: 3, message: 'Indique el motivo del cambio' }]}>
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>

          <div className="flex justify-end space-x-2 mt-6">
            <Button onClick={() => setEditModalVisible(false)}>
              Cancelar
            </Button>
            <Button type="primary" htmlType="submit">
              Actualizar Período
            </Button>
          </div>
        </Form>
      </Modal>
    </Page>
  );
};

export default EvaluationPeriodsPage;
