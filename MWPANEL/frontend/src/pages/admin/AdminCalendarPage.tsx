import React, { useState, useEffect } from 'react';
import {
  Card,
  Row,
  Col,
  Button,
  Space,
  Typography,
  Tag,
  Select,
  DatePicker,
  message,
  Modal,
  Form,
  Input,
  Switch,
  Alert,
  Tooltip,
} from 'antd';
import {
  CalendarOutlined,
  PlusOutlined,
  BarChartOutlined,
  TeamOutlined,
  SettingOutlined,
  ExportOutlined,
  ImportOutlined,
} from '@ant-design/icons';
import { Page, PageHeader, StatCard, DataTable } from '@/components/ui';
import CalendarPage from '../shared/CalendarPage';
// import SimpleCalendar from '@components/calendar/SimpleCalendar';
import apiClient from '@services/apiClient';
import dayjs from 'dayjs';

const { Text } = Typography;
const { Option } = Select;
const { RangePicker } = DatePicker;

interface CalendarStatistics {
  totalEvents: number;
  eventsByType: Array<{ type: string; count: number }>;
  eventsByVisibility: Array<{ visibility: string; count: number }>;
  upcomingEvents: number;
  recentEvents: number;
  participationRate: number | null;
}

interface EventTemplate {
  id: string;
  name: string;
  type: string;
  description: string;
  defaultDuration: number;
  recurrencePattern?: string;
}

const AdminCalendarPage: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [statistics, setStatistics] = useState<CalendarStatistics | null>(null);
  const [eventTemplates, setEventTemplates] = useState<EventTemplate[]>([]);
  const [templateModalVisible, setTemplateModalVisible] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EventTemplate | null>(null);
  const [bulkImportModalVisible, setBulkImportModalVisible] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    fetchStatistics();
    fetchEventTemplates();
  }, []);

  const fetchStatistics = async () => {
    try {
      const response = await apiClient.get('/calendar/admin/statistics');
      setStatistics(response.data);
    } catch (error: any) {
      console.error('Error fetching calendar statistics:', error);
      message.error('Error al cargar estadísticas del calendario');
    }
  };

  const fetchEventTemplates = async () => {
    try {
      const response = await apiClient.get('/calendar/admin/templates');
      setEventTemplates(response.data);
    } catch (error: any) {
      console.error('Error fetching event templates:', error);
    }
  };

  const handleCreateTemplate = async (values: any) => {
    try {
      if (editingTemplate) {
        await apiClient.patch(`/calendar/admin/templates/${editingTemplate.id}`, values);
        message.success('Plantilla actualizada exitosamente');
      } else {
        await apiClient.post('/calendar/admin/templates', values);
        message.success('Plantilla creada exitosamente');
      }
      setTemplateModalVisible(false);
      setEditingTemplate(null);
      form.resetFields();
      fetchEventTemplates();
    } catch (error: any) {
      console.error('Error saving template:', error);
      message.error(editingTemplate ? 'Error al actualizar la plantilla' : 'Error al crear la plantilla');
    }
  };

  const handleOpenEditTemplate = (template: EventTemplate) => {
    setEditingTemplate(template);
    form.setFieldsValue({
      name: template.name,
      type: template.type,
      description: template.description,
      defaultDuration: template.defaultDuration,
      recurrencePattern: template.recurrencePattern,
    });
    setTemplateModalVisible(true);
  };

  const handleCloseTemplateModal = () => {
    setTemplateModalVisible(false);
    setEditingTemplate(null);
    form.resetFields();
  };

  const handleBulkImport = async (values: any) => {
    try {
      await apiClient.post('/calendar/admin/bulk-import', values);
      message.success('Eventos importados exitosamente');
      setBulkImportModalVisible(false);
    } catch (error: any) {
      console.error('Error importing events:', error);
      message.error('Error al importar eventos');
    }
  };

  const handleDeleteTemplate = async (template: EventTemplate) => {
    try {
      await apiClient.delete(`/calendar/admin/templates/${template.id}`);
      message.success('Plantilla eliminada exitosamente');
      fetchEventTemplates();
    } catch (error: any) {
      console.error('Error deleting template:', error);
      message.error('Error al eliminar la plantilla');
    }
  };

  const exportEvents = async () => {
    try {
      const response = await apiClient.get('/calendar/admin/export', {
        responseType: 'blob',
      });
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `calendar-events-${dayjs().format('YYYY-MM-DD')}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
      message.success('Eventos exportados exitosamente');
    } catch (error: any) {
      console.error('Error exporting events:', error);
      message.error('Error al exportar eventos');
    }
  };

  const templateColumns = [
    {
      title: 'Nombre',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: 'Tipo',
      dataIndex: 'type',
      key: 'type',
      render: (type: string) => (
        <Tag>{type}</Tag>
      ),
    },
    {
      title: 'Duración (hrs)',
      dataIndex: 'defaultDuration',
      key: 'defaultDuration',
    },
    {
      title: 'Acciones',
      key: 'actions',
      render: (record: EventTemplate) => (
        <Space>
          <Tooltip title="No disponible todavía: el formulario de creación de eventos no admite pre-rellenado desde una plantilla">
            <Button size="small" type="primary" disabled>
              Usar
            </Button>
          </Tooltip>
          <Button
            size="small"
            onClick={() => handleOpenEditTemplate(record)}
            title="Editar esta plantilla"
          >
            Editar
          </Button>
          <Button
            size="small"
            danger
            onClick={() => handleDeleteTemplate(record)}
            title="Eliminar esta plantilla permanentemente"
          >
            Eliminar
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Page>
      {/* Header */}
      <PageHeader
        title="Administración del Calendario"
        subtitle="Panel de control avanzado para la gestión del calendario escolar"
        icon={<CalendarOutlined />}
        actions={
          <Space>
            <Button
              icon={<ExportOutlined />}
              onClick={exportEvents}
            >
              Exportar
            </Button>
            <Button
              icon={<ImportOutlined />}
              onClick={() => setBulkImportModalVisible(true)}
            >
              Importar
            </Button>
            <Button
              icon={<SettingOutlined />}
              onClick={() => {
                setEditingTemplate(null);
                form.resetFields();
                setTemplateModalVisible(true);
              }}
            >
              Plantillas
            </Button>
          </Space>
        }
      />

      {/* Statistics Cards */}
      {statistics && (
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} lg={6}>
            <StatCard
              title="Total Eventos"
              value={statistics.totalEvents}
              icon={<CalendarOutlined />}
              tone="blue"
            />
          </Col>
          <Col xs={24} sm={12} lg={6}>
            <StatCard
              title="Próximos Eventos"
              value={statistics.upcomingEvents}
              icon={<CalendarOutlined />}
              tone="green"
            />
          </Col>
          <Col xs={24} sm={12} lg={6}>
            <StatCard
              title="Eventos Recientes"
              value={statistics.recentEvents}
              icon={<BarChartOutlined />}
              tone="green"
            />
          </Col>
          <Col xs={24} sm={12} lg={6}>
            <StatCard
              title="Tasa Participación"
              value={statistics.participationRate === null ? 'Sin seguimiento' : `${statistics.participationRate}%`}
              icon={<TeamOutlined />}
              tone="amber"
            />
          </Col>
        </Row>
      )}

      {/* Event Distribution - Simplified */}
      {statistics && (
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <Card title="Distribución por Tipo de Evento">
              <Text>Total de eventos: {statistics.totalEvents || 0}</Text>
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="Distribución por Visibilidad">
              <Text>Estadísticas disponibles</Text>
            </Card>
          </Col>
        </Row>
      )}

      {/* Event Templates */}
      <Card
        title="Plantillas de Eventos"
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setEditingTemplate(null);
              form.resetFields();
              setTemplateModalVisible(true);
            }}
          >
            Nueva Plantilla
          </Button>
        }
      >
        <DataTable
          dataSource={eventTemplates}
          columns={templateColumns}
          rowKey="id"
          pagination={false}
          size="small"
          emptyTitle="No hay plantillas de eventos"
        />
      </Card>

      {/* Main Calendar */}
      <Card title="Calendario Principal">
        <CalendarPage />
      </Card>

      {/* Create/Edit Template Modal */}
      <Modal
        title={editingTemplate ? 'Editar Plantilla de Evento' : 'Crear Plantilla de Evento'}
        open={templateModalVisible}
        onCancel={handleCloseTemplateModal}
        footer={null}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleCreateTemplate}
        >
          <Form.Item
            name="name"
            label="Nombre de la Plantilla"
            rules={[{ required: true, message: 'El nombre es requerido' }]}
          >
            <Input placeholder="Ej: Reunión de Padres" />
          </Form.Item>

          <Form.Item
            name="type"
            label="Tipo de Evento"
            rules={[{ required: true, message: 'El tipo es requerido' }]}
          >
            <Select placeholder="Selecciona el tipo">
              <Option value="meeting">Reunión</Option>
              <Option value="evaluation">Evaluación</Option>
              <Option value="activity">Actividad</Option>
              <Option value="holiday">Festivo</Option>
              <Option value="excursion">Excursión</Option>
              <Option value="festival">Festival</Option>
            </Select>
          </Form.Item>

          <Form.Item
            name="description"
            label="Descripción"
          >
            <Input.TextArea rows={3} placeholder="Descripción de la plantilla" />
          </Form.Item>

          <Form.Item
            name="defaultDuration"
            label="Duración por Defecto (horas)"
            rules={[{ required: true, message: 'La duración es requerida' }]}
          >
            <Input type="number" placeholder="2" />
          </Form.Item>

          <Form.Item
            name="recurrencePattern"
            label="Patrón de Recurrencia"
          >
            <Select placeholder="Selecciona patrón (opcional)">
              <Option value="weekly">Semanal</Option>
              <Option value="monthly">Mensual</Option>
              <Option value="yearly">Anual</Option>
            </Select>
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                {editingTemplate ? 'Guardar Cambios' : 'Crear Plantilla'}
              </Button>
              <Button onClick={handleCloseTemplateModal}>
                Cancelar
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Bulk Import Modal */}
      <Modal
        title="Importar Eventos en Lote"
        open={bulkImportModalVisible}
        onCancel={() => setBulkImportModalVisible(false)}
        footer={null}
        width={600}
      >
        <Alert
          message="Importación de Eventos"
          description="Puedes importar eventos desde un archivo Excel o CSV. Asegúrate de que el archivo tenga las columnas: título, descripción, fecha_inicio, fecha_fin, tipo, visibilidad."
          type="info"
          showIcon
          className="mb-4"
        />
        
        <Form onFinish={handleBulkImport}>
          <Form.Item
            name="file"
            label="Archivo"
            rules={[{ required: true, message: 'Selecciona un archivo' }]}
          >
            <Input type="file" accept=".xlsx,.csv" />
          </Form.Item>

          <Form.Item
            name="overwriteExisting"
            label="Sobrescribir eventos existentes"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                Importar Eventos
              </Button>
              <Button onClick={() => setBulkImportModalVisible(false)}>
                Cancelar
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  );
};

export default AdminCalendarPage;
