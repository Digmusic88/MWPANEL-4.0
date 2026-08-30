import React, { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Row,
  Col,
  Statistic,
  Progress,
  Button,
  Space,
  Typography,
  Alert,
  Badge,
  Select,
  DatePicker,
  Spin,
  message,
  Modal,
  Descriptions,
  Timeline,
  Tag,
  Tooltip,
} from 'antd';
import {
  DashboardOutlined,
  ReloadOutlined,
  SettingOutlined,
  WarningOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ThunderboltOutlined,
  BarChartOutlined,
  BugOutlined,
  DeleteOutlined,
  MonitorOutlined,
  CloudServerOutlined,
  DatabaseOutlined,
} from '@ant-design/icons';
import { Line, Column, Gauge } from '@ant-design/plots';
import apiClient from '@services/apiClient';
import { formatNumber } from '@utils/numberFormat';
import { Page, PageHeader, SectionCard, StatCard, DataTable } from '@/components/ui';

const { Text } = Typography;
const { Option } = Select;
const { RangePicker } = DatePicker;

// Tipos para el sistema de monitoreo
interface SystemMetrics {
  cpu: {
    usage: number;
    cores: number;
    loadAverage: number[];
  };
  memory: {
    used: number;
    total: number;
    usage: number;
    available: number;
  };
  disk: {
    used: number;
    total: number;
    usage: number;
    available: number;
  };
  network: {
    bytesIn: number;
    bytesOut: number;
    packetsIn: number;
    packetsOut: number;
  };
  uptime: number;
  timestamp: string;
}

interface PerformanceMetrics {
  responseTime: number;
  throughput: number;
  errorRate: number;
  activeConnections: number;
  cacheHitRate: number;
  databaseConnections: number;
  timestamp: string;
}

interface Alert {
  id: string;
  name: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'active' | 'resolved' | 'acknowledged';
  message: string;
  timestamp: string;
  category: string;
}

interface AlertRule {
  id: string;
  name: string;
  description: string;
  metric: string;
  condition: string;
  threshold: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  enabled: boolean;
  category: string;
}

interface ServiceStatus {
  name: string;
  status: 'healthy' | 'unhealthy' | 'degraded';
  uptime: number;
  lastCheck: string;
  responseTime?: number;
  error?: string;
}

const MonitoringDashboard: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [systemMetrics, setSystemMetrics] = useState<SystemMetrics | null>(null);
  const [performanceMetrics, setPerformanceMetrics] = useState<PerformanceMetrics | null>(null);
  const [activeAlerts, setActiveAlerts] = useState<Alert[]>([]);
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  const [alertHistory, setAlertHistory] = useState<Alert[]>([]);
  const [services, setServices] = useState<ServiceStatus[]>([]);
  const [timeRange, setTimeRange] = useState('1h');
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);
  const [isAlertModalVisible, setIsAlertModalVisible] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const fetchSystemMetrics = useCallback(async () => {
    try {
      const response = await apiClient.get('/monitoring/metrics/system', {
        params: { timeRange }
      });
      setSystemMetrics(response.data);
    } catch (error: any) {
      console.error('Error fetching system metrics:', error);
      message.error('Error al cargar métricas del sistema');
    }
  }, [timeRange]);

  const fetchPerformanceMetrics = useCallback(async () => {
    try {
      const response = await apiClient.get('/monitoring/metrics/performance', {
        params: { timeRange }
      });
      setPerformanceMetrics(response.data);
    } catch (error: any) {
      console.error('Error fetching performance metrics:', error);
      message.error('Error al cargar métricas de rendimiento');
    }
  }, [timeRange]);

  const fetchActiveAlerts = useCallback(async () => {
    try {
      const response = await apiClient.get('/monitoring/alerts/active');
      setActiveAlerts(response.data);
    } catch (error: any) {
      console.error('Error fetching active alerts:', error);
    }
  }, []);

  const fetchAlertRules = useCallback(async () => {
    try {
      const response = await apiClient.get('/monitoring/alerts/rules');
      setAlertRules(response.data);
    } catch (error: any) {
      console.error('Error fetching alert rules:', error);
    }
  }, []);

  const fetchAlertHistory = useCallback(async () => {
    try {
      const response = await apiClient.get('/monitoring/alerts/history');
      setAlertHistory(response.data);
    } catch (error: any) {
      console.error('Error fetching alert history:', error);
    }
  }, []);

  const checkServiceHealth = useCallback(async () => {
    try {
      const response = await apiClient.get('/monitoring/health');
      setServices(Array.isArray(response.data.services) ? response.data.services : []);
    } catch (error: any) {
      console.error('Error checking service health:', error);
      setServices([
        { name: 'API Backend', status: 'unhealthy', uptime: 0, lastCheck: new Date().toISOString(), error: error.message },
      ]);
    }
  }, []);

  const handleClearCache = async () => {
    try {
      await apiClient.post('/monitoring/diagnostics/clear-cache');
      message.success('Cache limpiado correctamente');
    } catch (error: any) {
      console.error('Error clearing cache:', error);
      message.error('Error al limpiar el cache');
    }
  };

  const formatUptime = (seconds: number) => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    
    if (days > 0) {
      return `${days}d ${hours}h ${minutes}m`;
    } else if (hours > 0) {
      return `${hours}h ${minutes}m`;
    } else {
      return `${minutes}m`;
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return '#ff4d4f';
      case 'high': return '#fa8c16';
      case 'medium': return '#fadb14';
      case 'low': return '#52c41a';
      default: return '#d9d9d9';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'healthy': return 'success';
      case 'unhealthy': return 'error';
      case 'degraded': return 'warning';
      default: return 'default';
    }
  };

  const refreshData = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetchSystemMetrics(),
      fetchPerformanceMetrics(),
      fetchActiveAlerts(),
      checkServiceHealth(),
    ]).finally(() => setLoading(false));
  }, [fetchSystemMetrics, fetchPerformanceMetrics, fetchActiveAlerts, checkServiceHealth]);

  useEffect(() => {
    refreshData();
    fetchAlertRules();
    fetchAlertHistory();
  }, [refreshData, fetchAlertRules, fetchAlertHistory]);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (autoRefresh) {
      interval = setInterval(() => {
        refreshData();
      }, 30000); // Refresh every 30 seconds
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [autoRefresh, refreshData]);

  const alertColumns = [
    {
      title: 'Severidad',
      dataIndex: 'severity',
      key: 'severity',
      width: 100,
      render: (severity: string) => (
        <Badge
          color={getSeverityColor(severity)}
          text={severity.toUpperCase()}
        />
      ),
    },
    {
      title: 'Nombre',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: 'Mensaje',
      dataIndex: 'message',
      key: 'message',
      ellipsis: true,
    },
    {
      title: 'Estado',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <Tag color={status === 'active' ? 'red' : status === 'resolved' ? 'green' : 'blue'}>
          {status}
        </Tag>
      ),
    },
    {
      title: 'Timestamp',
      dataIndex: 'timestamp',
      key: 'timestamp',
      width: 180,
      render: (timestamp: string) => new Date(timestamp).toLocaleString(),
    },
    {
      title: 'Acciones',
      key: 'actions',
      width: 120,
      render: (_, record: Alert) => (
        <Space>
          <Button
            size="small"
            type="link"
            onClick={() => {
              setSelectedAlert(record);
              setIsAlertModalVisible(true);
            }}
          >
            Detalles
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        icon={<MonitorOutlined />}
        title="Dashboard de Monitoreo del Sistema"
        subtitle="Supervisión en tiempo real del rendimiento y salud del sistema"
        actions={
          <Space>
            <Select
              value={timeRange}
              onChange={setTimeRange}
              style={{ width: 120 }}
            >
              <Option value="1h">1 hora</Option>
              <Option value="6h">6 horas</Option>
              <Option value="24h">24 horas</Option>
              <Option value="7d">7 días</Option>
            </Select>
            <Button
              type={autoRefresh ? 'primary' : 'default'}
              icon={<ReloadOutlined spin={autoRefresh} />}
              onClick={() => setAutoRefresh(!autoRefresh)}
            >
              Auto-refresh
            </Button>
            <Button
              type="primary"
              icon={<ReloadOutlined />}
              onClick={refreshData}
              loading={loading}
            >
              Actualizar
            </Button>
          </Space>
        }
      />

      {/* Estado de servicios críticos */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        {services.map((service) => (
          <Col xs={24} sm={12} md={6} key={service.name}>
            <Card size="small">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
                    <Badge status={getStatusColor(service.status)} />
                    <Text strong>{service.name}</Text>
                  </div>
                  <div>
                    <Text type="secondary" style={{ fontSize: '12px' }}>
                      Uptime: {formatUptime(service.uptime)}
                    </Text>
                  </div>
                  {service.responseTime && (
                    <div>
                      <Text type="secondary" style={{ fontSize: '12px' }}>
                        Latencia: {service.responseTime}ms
                      </Text>
                    </div>
                  )}
                </div>
                {service.error && <Tooltip title={service.error}><CloseCircleOutlined style={{ color: '#c43030' }} /></Tooltip>}
              </div>
            </Card>
          </Col>
        ))}
      </Row>

      {/* Métricas del sistema */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="CPU"
              value={systemMetrics?.cpu?.usage || 0}
              suffix="%"
              prefix={<ThunderboltOutlined />}
              valueStyle={{ 
                color: (systemMetrics?.cpu?.usage || 0) > 80 ? '#cf1322' : '#3f8600' 
              }}
              formatter={(value) => formatNumber(Number(value))}
            />
            <Progress 
              percent={systemMetrics?.cpu?.usage || 0} 
              showInfo={false} 
              size="small"
              strokeColor={(systemMetrics?.cpu?.usage || 0) > 80 ? '#cf1322' : '#3f8600'}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Memoria"
              value={systemMetrics?.memory?.usage || 0}
              suffix="%"
              prefix={<DatabaseOutlined />}
              valueStyle={{ 
                color: (systemMetrics?.memory?.usage || 0) > 80 ? '#cf1322' : '#3f8600' 
              }}
              formatter={(value) => formatNumber(Number(value))}
            />
            <Progress 
              percent={systemMetrics?.memory?.usage || 0} 
              showInfo={false} 
              size="small"
              strokeColor={(systemMetrics?.memory?.usage || 0) > 80 ? '#cf1322' : '#3f8600'}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Disco"
              value={systemMetrics?.disk?.usage || 0}
              suffix="%"
              prefix={<CloudServerOutlined />}
              valueStyle={{ 
                color: (systemMetrics?.disk?.usage || 0) > 80 ? '#cf1322' : '#3f8600' 
              }}
              formatter={(value) => formatNumber(Number(value))}
            />
            <Progress 
              percent={systemMetrics?.disk?.usage || 0} 
              showInfo={false} 
              size="small"
              strokeColor={(systemMetrics?.disk?.usage || 0) > 80 ? '#cf1322' : '#3f8600'}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Cache Hit Rate"
              value={performanceMetrics?.cacheHitRate || 0}
              suffix="%"
              prefix={<DashboardOutlined />}
              valueStyle={{ 
                color: (performanceMetrics?.cacheHitRate || 0) > 80 ? '#3f8600' : '#cf1322'
              }}
              formatter={(value) => formatNumber(Number(value))}
            />
            <Progress 
              percent={performanceMetrics?.cacheHitRate || 0} 
              showInfo={false} 
              size="small"
              strokeColor={(performanceMetrics?.cacheHitRate || 0) > 80 ? '#3f8600' : '#cf1322'}
            />
          </Card>
        </Col>
      </Row>

      {/* Métricas de rendimiento */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Tiempo de Respuesta"
              value={performanceMetrics?.responseTime || 0}
              suffix="ms"
              prefix={<BarChartOutlined />}
              valueStyle={{ 
                color: (performanceMetrics?.responseTime || 0) > 1000 ? '#cf1322' : '#3f8600' 
              }}
              formatter={(value) => formatNumber(Number(value))}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <StatCard
            tone="blue"
            title="Throughput"
            value={`${formatNumber(performanceMetrics?.throughput || 0)} req/s`}
            icon={<ThunderboltOutlined />}
          />
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Tasa de Error"
              value={performanceMetrics?.errorRate || 0}
              suffix="%"
              prefix={<BugOutlined />}
              valueStyle={{ 
                color: (performanceMetrics?.errorRate || 0) > 5 ? '#cf1322' : '#3f8600' 
              }}
              formatter={(value) => formatNumber(Number(value))}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <StatCard
            tone="green"
            title="Conexiones Activas"
            value={formatNumber(performanceMetrics?.activeConnections || 0)}
            icon={<CloudServerOutlined />}
          />
        </Col>
      </Row>

      {/* Alertas activas */}
      {activeAlerts.length > 0 && (
        <Alert
          message={`${activeAlerts.length} Alerta(s) Activa(s)`}
          description="Se han detectado problemas que requieren atención inmediata."
          type="warning"
          showIcon
          style={{ marginBottom: '24px' }}
        />
      )}

      {/* Acciones del sistema */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col xs={24} lg={8}>
          <Card title="Acciones del Sistema" size="small">
            <Space direction="vertical" style={{ width: '100%' }}>
              <Button
                block
                icon={<DeleteOutlined />}
                onClick={handleClearCache}
              >
                Limpiar Cache
              </Button>
            </Space>
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          <SectionCard title="Resumen de Alertas" size="small">
            <Row gutter={16}>
              <Col span={6}>
                <StatCard
                  tone="red"
                  title="Críticas"
                  value={activeAlerts.filter(a => a.severity === 'critical').length}
                />
              </Col>
              <Col span={6}>
                <StatCard
                  tone="amber"
                  title="Altas"
                  value={activeAlerts.filter(a => a.severity === 'high').length}
                />
              </Col>
              <Col span={6}>
                <StatCard
                  tone="amber"
                  title="Medias"
                  value={activeAlerts.filter(a => a.severity === 'medium').length}
                />
              </Col>
              <Col span={6}>
                <StatCard
                  tone="green"
                  title="Bajas"
                  value={activeAlerts.filter(a => a.severity === 'low').length}
                />
              </Col>
            </Row>
          </SectionCard>
        </Col>
      </Row>

      {/* Historial de alertas */}
      <Card title="Historial de Alertas Recientes">
        <DataTable
          columns={alertColumns}
          dataSource={[...activeAlerts, ...alertHistory.slice(0, 10)]}
          rowKey="id"
          size="small"
          pagination={{
            pageSize: 10,
            showSizeChanger: false,
            showQuickJumper: false,
          }}
        />
      </Card>

      {/* Modal de detalles de alerta */}
      <Modal
        title="Detalles de la Alerta"
        open={isAlertModalVisible}
        onCancel={() => setIsAlertModalVisible(false)}
        footer={[
          <Button key="close" onClick={() => setIsAlertModalVisible(false)}>
            Cerrar
          </Button>,
        ]}
        width={600}
      >
        {selectedAlert && (
          <Descriptions bordered column={1}>
            <Descriptions.Item label="Nombre">{selectedAlert.name}</Descriptions.Item>
            <Descriptions.Item label="Severidad">
              <Badge
                color={getSeverityColor(selectedAlert.severity)}
                text={selectedAlert.severity.toUpperCase()}
              />
            </Descriptions.Item>
            <Descriptions.Item label="Estado">
              <Tag color={selectedAlert.status === 'active' ? 'red' : selectedAlert.status === 'resolved' ? 'green' : 'blue'}>
                {selectedAlert.status}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Categoría">{selectedAlert.category}</Descriptions.Item>
            <Descriptions.Item label="Timestamp">
              {new Date(selectedAlert.timestamp).toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="Mensaje">{selectedAlert.message}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </Page>
  );
};

export default MonitoringDashboard;
