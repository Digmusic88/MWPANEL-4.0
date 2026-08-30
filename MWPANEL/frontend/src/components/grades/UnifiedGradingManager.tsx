import React, { useState, useEffect } from 'react';
import {
  Card,
  Button,
  Table,
  Modal,
  Form,
  Input,
  Select,
  InputNumber,
  Space,
  message,
  Tabs,
  Row,
  Col,
  Statistic,
  Tag,
  Tooltip,
  Popconfirm,
  Divider,
  Alert,
  Typography,
  Descriptions,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  BarChartOutlined,
  SwapOutlined,
  InfoCircleOutlined,
  CheckCircleOutlined,
  ExclamationTriangleOutlined
} from '@ant-design/icons';
import { unifiedGradingService } from '../../services/unifiedGradingService';
import { normalizeOriginalGrade } from '../../utils/lomloe';

const { TabPane } = Tabs;
const { Title, Text } = Typography;
const { Option } = Select;

interface GradingScale {
  id: string;
  name: string;
  type: 'numeric' | 'letter' | 'rubric' | 'custom';
  description: string;
  minValue: number;
  maxValue: number;
  steps: Array<{
    min: number;
    max: number;
    label: string;
    description?: string;
  }>;
}

interface ScaleFormData {
  name: string;
  type: 'numeric' | 'letter' | 'rubric' | 'custom';
  description: string;
  minValue: number;
  maxValue: number;
  steps: Array<{
    min: number;
    max: number;
    label: string;
    description?: string;
  }>;
}

/**
 * 🎯 COMPONENTE PRINCIPAL - GESTIÓN DE ESCALAS DE CALIFICACIÓN
 * Panel administrativo completo para crear, editar y gestionar escalas personalizadas
 */
const UnifiedGradingManager: React.FC = () => {
  // Estados principales
  const [scales, setScales] = useState<GradingScale[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingScale, setEditingScale] = useState<GradingScale | null>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [systemHealth, setSystemHealth] = useState<any>(null);
  const [conversionResult, setConversionResult] = useState<{
    value: number;
    max: number;
    center: number;
    lomloe: number;
  } | null>(null);

  // Formulario
  const [form] = Form.useForm<ScaleFormData>();
  const [converterForm] = Form.useForm();
  const [formSteps, setFormSteps] = useState<Array<{
    min: number;
    max: number;
    label: string;
    description?: string;
  }>>([]);

  // Cargar datos iniciales
  useEffect(() => {
    loadScales();
    loadSystemHealth();
    loadAnalytics();
  }, []);

  /**
   * 📊 CARGA DE DATOS
   */
  const loadScales = async () => {
    setLoading(true);
    try {
      const scalesData = await unifiedGradingService.getAvailableScales();
      setScales(scalesData);
    } catch (error: any) {
      message.error(`Error cargando escalas: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const loadSystemHealth = async () => {
    try {
      const health = await unifiedGradingService.checkSystemHealth();
      setSystemHealth(health);
    } catch (error: any) {
      console.error('Error verificando salud del sistema:', error);
    }
  };

  const loadAnalytics = async () => {
    try {
      const analyticsData = await unifiedGradingService.getSystemAnalytics();
      setAnalytics(analyticsData);
    } catch (error: any) {
      console.error('Error cargando analytics:', error);
    }
  };

  /**
   * 🔧 GESTIÓN DE FORMULARIOS
   */
  const showCreateModal = () => {
    setEditingScale(null);
    setModalVisible(true);
    setFormSteps([]);
    form.resetFields();
  };

  const showEditModal = (scale: GradingScale) => {
    setEditingScale(scale);
    setModalVisible(true);
    setFormSteps(scale.steps);
    form.setFieldsValue({
      name: scale.name,
      type: scale.type,
      description: scale.description,
      minValue: scale.minValue,
      maxValue: scale.maxValue
    });
  };

  const handleModalCancel = () => {
    setModalVisible(false);
    setEditingScale(null);
    setFormSteps([]);
    form.resetFields();
  };

  const handleSubmit = async (values: ScaleFormData) => {
    try {
      setLoading(true);

      // Usar los steps del estado local
      const scaleData = {
        ...values,
        steps: formSteps
      };

      if (editingScale) {
        const result = await unifiedGradingService.updateCustomScale(editingScale.id, scaleData);
        message.success(`Escala "${result.scale.name}" actualizada correctamente`);
      } else {
        const result = await unifiedGradingService.createCustomScale(scaleData);
        message.success(`Escala "${result.scale.name}" creada exitosamente`);
      }

      handleModalCancel();
      loadScales();
    } catch (error: any) {
      message.error(`Error: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteScale = async (scale: GradingScale) => {
    try {
      setLoading(true);
      await unifiedGradingService.deleteCustomScale(scale.id);
      message.success(`Escala "${scale.name}" eliminada correctamente`);
      await loadScales();
    } catch (error: any) {
      message.error(error.message || 'No se pudo eliminar la escala');
    } finally {
      setLoading(false);
    }
  };

  const handleConvert = ({ value, max }: { value: number; max: number }) => {
    if (value < 0 || max <= 0 || value > max) {
      message.error('La calificación debe estar entre 0 y el máximo de su escala');
      return;
    }
    const normalized = normalizeOriginalGrade(value, max);
    setConversionResult({
      value,
      max,
      center: normalized.centerGrade,
      lomloe: normalized.lomloeGrade,
    });
  };

  /**
   * 🎨 GESTIÓN DE STEPS DINÁMICOS
   */
  const addStep = () => {
    const newStep = {
      min: formSteps.length > 0 ? formSteps[formSteps.length - 1].max + 1 : 0,
      max: formSteps.length > 0 ? formSteps[formSteps.length - 1].max + 10 : 10,
      label: `Nivel ${formSteps.length + 1}`,
      description: ''
    };
    setFormSteps([...formSteps, newStep]);
  };

  const removeStep = (index: number) => {
    const newSteps = formSteps.filter((_, i) => i !== index);
    setFormSteps(newSteps);
  };

  const updateStep = (index: number, field: string, value: any) => {
    const newSteps = [...formSteps];
    newSteps[index] = { ...newSteps[index], [field]: value };
    setFormSteps(newSteps);
  };

  /**
   * 🎯 UTILIDADES DE VISUALIZACIÓN
   */
  const getScaleTypeColor = (type: string) => {
    switch (type) {
      case 'numeric': return 'blue';
      case 'letter': return 'green';
      case 'rubric': return 'purple';
      case 'custom': return 'orange';
      default: return 'default';
    }
  };

  const getScaleTypeLabel = (type: string) => {
    switch (type) {
      case 'numeric': return 'Numérica';
      case 'letter': return 'Por Letras';
      case 'rubric': return 'Rúbrica';
      case 'custom': return 'Personalizada';
      default: return type;
    }
  };

  /**
   * 📋 CONFIGURACIÓN DE COLUMNAS DE TABLA
   */
  const columns = [
    {
      title: 'Nombre',
      dataIndex: 'name',
      key: 'name',
      render: (text: string, record: GradingScale) => (
        <div>
          <strong>{text}</strong>
          <br />
          <Text type="secondary" style={{ fontSize: '12px' }}>
            {record.description}
          </Text>
        </div>
      ),
    },
    {
      title: 'Tipo',
      dataIndex: 'type',
      key: 'type',
      render: (type: string) => (
        <Tag color={getScaleTypeColor(type)}>
          {getScaleTypeLabel(type)}
        </Tag>
      ),
    },
    {
      title: 'Rango',
      key: 'range',
      render: (record: GradingScale) => (
        <Text>{record.minValue} - {record.maxValue}</Text>
      ),
    },
    {
      title: 'Niveles',
      dataIndex: 'steps',
      key: 'steps',
      render: (steps: any[]) => (
        <Space>
          <Text>{steps.length} niveles</Text>
          <Tooltip title={steps.map(s => `${s.label}: ${s.min}-${s.max}`).join(', ')}>
            <InfoCircleOutlined />
          </Tooltip>
        </Space>
      ),
    },
    {
      title: 'Acciones',
      key: 'actions',
      render: (record: GradingScale) => (
        <Space>
          <Button 
            icon={<EditOutlined />} 
            size="small" 
            onClick={() => showEditModal(record)}
            disabled={['standard', 'cambridge', 'rubric', 'numeric_10'].includes(record.id)}
          >
            Editar
          </Button>
          {!['standard', 'cambridge', 'rubric', 'numeric_10'].includes(record.id) && (
            <Popconfirm
              title="¿Está seguro de eliminar esta escala?"
              description="La escala dejará de estar disponible, pero las notas existentes conservarán su información."
              onConfirm={() => handleDeleteScale(record)}
            >
              <Button 
                icon={<DeleteOutlined />} 
                size="small" 
                danger
              >
                Eliminar
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: 'clamp(12px, 2vw, 24px)' }}>
      <div style={{ marginBottom: '24px' }}>
        <Title level={2}>
          <BarChartOutlined /> Sistema de Calificaciones Unificadas
        </Title>
        <Text type="secondary">
          Gestione escalas de calificación, conversiones y estadísticas del sistema
        </Text>
      </div>

      {/* Estado del Sistema */}
      {systemHealth && (
        <Alert
          message={`Estado del Sistema: ${systemHealth.status}`}
          description={systemHealth.message}
          type={systemHealth.status === 'OPERATIONAL' ? 'success' : 'warning'}
          style={{ marginBottom: '24px' }}
          showIcon
        />
      )}

      <Tabs defaultActiveKey="scales">
        {/* TAB 1: Gestión de Escalas */}
        <TabPane tab="Escalas de Calificación" key="scales">
          <Card
            title="Escalas Disponibles"
            extra={
              <Button type="primary" icon={<PlusOutlined />} onClick={showCreateModal}>
                Nueva Escala Personalizada
              </Button>
            }
          >
            <Table
              columns={columns}
              dataSource={scales}
              rowKey="id"
              loading={loading}
              pagination={{ pageSize: 10 }}
            />
          </Card>
        </TabPane>

        {/* TAB 2: Analytics */}
        <TabPane tab="Estadísticas" key="analytics">
          {analytics && (
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12} xl={6}>
                <Card>
                  <Statistic
                    title="Total Calificaciones"
                    value={analytics.statistics?.totalGrades || 0}
                    prefix={<BarChartOutlined />}
                  />
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card>
                  <Statistic
                    title="Promedio General"
                    value={analytics.statistics?.averageGrade ?? 'Sin datos'}
                    precision={analytics.statistics?.averageGrade === null ? undefined : 1}
                    suffix={analytics.statistics?.averageGrade === null ? undefined : '/100'}
                  />
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card>
                  <Statistic
                    title="Escalas Activas"
                    value={scales.length}
                    prefix={<SwapOutlined />}
                  />
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card>
                  <Statistic
                    title="Tendencia Semanal"
                    value={analytics.statistics?.trends?.improvement ?? 'Sin histórico'}
                    valueStyle={{ color: analytics.statistics?.trends?.improvement == null ? '#64748b' : '#3f8600' }}
                    prefix={<CheckCircleOutlined />}
                  />
                </Card>
              </Col>
            </Row>
          )}
        </TabPane>

        {/* TAB 3: Herramientas */}
        <TabPane tab="Herramientas" key="tools">
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={14}>
              <Card title="Conversión proporcional" size="small">
                <Alert
                  type="info"
                  showIcon
                  message="La escala original se conserva"
                  description="La conversión sirve para cálculos internos: centro 0–100 y equivalencia LOMLOE 0–10. No sustituye la nota introducida por el profesor."
                  style={{ marginBottom: 16 }}
                />
                <Form form={converterForm} layout="vertical" onFinish={handleConvert}>
                  <Row gutter={12}>
                    <Col xs={24} sm={12}>
                      <Form.Item name="value" label="Calificación original" rules={[{ required: true, message: 'Indica la calificación' }]}>
                        <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="Ej. 15" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12}>
                      <Form.Item name="max" label="Máximo de la escala" rules={[{ required: true, message: 'Indica el máximo' }]}>
                        <InputNumber min={0.01} precision={2} style={{ width: '100%' }} placeholder="Ej. 20" />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Button type="primary" htmlType="submit">Convertir</Button>
                </Form>
              </Card>
            </Col>
            <Col xs={24} lg={10}>
              <Card title="Resultado" size="small">
                {conversionResult ? (
                  <Descriptions column={1} size="small" bordered>
                    <Descriptions.Item label="Original">
                      {conversionResult.value}/{conversionResult.max}
                    </Descriptions.Item>
                    <Descriptions.Item label="Centro (cálculo interno)">
                      {conversionResult.center}/100
                    </Descriptions.Item>
                    <Descriptions.Item label="LOMLOE proporcional">
                      {conversionResult.lomloe}/10
                    </Descriptions.Item>
                  </Descriptions>
                ) : (
                  <Text type="secondary">Introduce una calificación para ver sus equivalencias.</Text>
                )}
              </Card>
            </Col>
          </Row>
        </TabPane>
      </Tabs>

      {/* MODAL DE CREACIÓN/EDICIÓN */}
      <Modal
        title={editingScale ? 'Editar Escala' : 'Nueva Escala Personalizada'}
        open={modalVisible}
        onCancel={handleModalCancel}
        footer={null}
        width={800}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="name"
                label="Nombre de la Escala"
                rules={[{ required: true, message: 'Nombre obligatorio' }]}
              >
                <Input placeholder="Ej: Escala Personalizada Instituto" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="type"
                label="Tipo de Escala"
                rules={[{ required: true, message: 'Tipo obligatorio' }]}
              >
                <Select placeholder="Seleccione tipo">
                  <Option value="custom">Personalizada</Option>
                  <Option value="numeric">Numérica</Option>
                  <Option value="letter">Por Letras</Option>
                  <Option value="rubric">Rúbrica</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="description"
            label="Descripción"
            rules={[{ required: true, message: 'Descripción obligatoria' }]}
          >
            <Input.TextArea 
              rows={2}
              placeholder="Describe el propósito y uso de esta escala..."
            />
          </Form.Item>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="minValue"
                label="Valor Mínimo"
                rules={[{ required: true, message: 'Valor mínimo obligatorio' }]}
              >
                <InputNumber min={0} max={999} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="maxValue"
                label="Valor Máximo"
                rules={[{ required: true, message: 'Valor máximo obligatorio' }]}
              >
                <InputNumber min={1} max={1000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Divider>Niveles de la Escala</Divider>

          {formSteps.map((step, index) => (
            <Card key={index} size="small" style={{ marginBottom: '8px' }}>
              <Row gutter={[8, 8]} align="middle">
                <Col xs={12} sm={4}>
                  <InputNumber
                    placeholder="Mín"
                    value={step.min}
                    onChange={(value) => updateStep(index, 'min', value || 0)}
                    style={{ width: '100%' }}
                  />
                </Col>
                <Col xs={12} sm={4}>
                  <InputNumber
                    placeholder="Máx"
                    value={step.max}
                    onChange={(value) => updateStep(index, 'max', value || 0)}
                    style={{ width: '100%' }}
                  />
                </Col>
                <Col xs={24} sm={6}>
                  <Input
                    placeholder="Etiqueta"
                    value={step.label}
                    onChange={(e) => updateStep(index, 'label', e.target.value)}
                  />
                </Col>
                <Col xs={20} sm={8}>
                  <Input
                    placeholder="Descripción (opcional)"
                    value={step.description}
                    onChange={(e) => updateStep(index, 'description', e.target.value)}
                  />
                </Col>
                <Col xs={4} sm={2}>
                  <Button
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => removeStep(index)}
                  />
                </Col>
              </Row>
            </Card>
          ))}

          <Button
            type="dashed"
            onClick={addStep}
            style={{ width: '100%', marginBottom: '16px' }}
            icon={<PlusOutlined />}
          >
            Agregar Nivel
          </Button>

          {formSteps.length === 0 && (
            <Alert
              message="Debe definir al menos un nivel para la escala"
              type="warning"
              style={{ marginBottom: '16px' }}
            />
          )}

          <div style={{ textAlign: 'right' }}>
            <Space>
              <Button onClick={handleModalCancel}>
                Cancelar
              </Button>
              <Button 
                type="primary" 
                htmlType="submit"
                loading={loading}
                disabled={formSteps.length === 0}
              >
                {editingScale ? 'Actualizar' : 'Crear'} Escala
              </Button>
            </Space>
          </div>
        </Form>
      </Modal>
    </div>
  );
};

export default UnifiedGradingManager;
