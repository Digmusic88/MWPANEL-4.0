import React, { useState, useEffect } from 'react';
import {
  Card,
  Button,
  Space,
  Tag,
  Tooltip,
  Modal,
  Progress,
  message,
  Alert,
  Row,
  Col,
  Popconfirm,
  Typography,
  Descriptions,
} from 'antd';
import {
  CloudDownloadOutlined,
  DeleteOutlined,
  ReloadOutlined,
  SettingOutlined,
  PlayCircleOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import { motion } from 'framer-motion';
import apiClient from '@services/apiClient';
import { Page, PageHeader, StatCard, DataTable } from '@/components/ui';

const { Title, Text } = Typography;

interface BackupInfo {
  filename: string;
  size: string;
  created: string;
  type: 'full';
  localPath: string;
}

interface BackupStatus {
  isRunning: boolean;
  lastBackup?: string;
  totalBackups: number;
  totalSize: string;
  recentBackups: BackupInfo[];
}

interface TestResults {
  integrity: boolean;
  database: boolean;
  uploads: boolean;
  config: boolean;
  errors: string[];
}

const BackupManagementPage: React.FC = () => {
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [testLoading, setTestLoading] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<TestResults | null>(null);
  const [testModalVisible, setTestModalVisible] = useState(false);

  const fetchBackupStatus = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/settings/backup/status');
      setBackupStatus(response.data);
    } catch (error: any) {
      console.error('Error fetching backup status:', error);
      if (error?.response?.status === 401) {
        message.error('Sesión expirada. Por favor, cierre sesión y vuelva a iniciar sesión.');
      } else {
        message.error('Error al obtener estado de backups');
      }
    } finally {
      setLoading(false);
    }
  };

  const createBackup = async () => {
    setLoading(true);
    try {
      const response = await apiClient.post('/settings/backup/create', {});
      message.success(`Backup creado: ${response.data.filename}`);
      fetchBackupStatus();
    } catch (error: any) {
      console.error('Error creating backup:', error);
      if (error?.response?.status === 401) {
        message.error('Sesión expirada. Por favor, cierre sesión y vuelva a iniciar sesión.');
      } else {
        message.error(`Error: ${error?.response?.data?.message || 'Error de conexión al crear backup'}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const deleteBackup = async (filename: string) => {
    try {
      await apiClient.delete(`/settings/backup/${filename}`);
      message.success(`Backup eliminado: ${filename}`);
      fetchBackupStatus();
    } catch (error: any) {
      console.error('Error deleting backup:', error);
      if (error?.response?.status === 401) {
        message.error('Sesión expirada. Por favor, cierre sesión y vuelva a iniciar sesión.');
      } else {
        message.error(`Error: ${error?.response?.data?.message || 'Error de conexión al eliminar backup'}`);
      }
    }
  };

  const testRestoreBackup = async (filename: string) => {
    setTestLoading(filename);
    try {
      const response = await apiClient.post(`/settings/backup/test-restore/${filename}`);
      setTestResults(response.data.testResults);
      setTestModalVisible(true);
      message.success('Comprobación del contenido completada');
    } catch (error: any) {
      console.error('Error validating backup:', error);
      if (error?.response?.status === 401) {
        message.error('Sesión expirada. Por favor, cierre sesión y vuelva a iniciar sesión.');
      } else {
        message.error(`Error: ${error?.response?.data?.message || 'Error de conexión al validar el backup'}`);
      }
    } finally {
      setTestLoading(null);
    }
  };

  const cleanupBackups = async () => {
    setLoading(true);
    try {
      const response = await apiClient.post('/settings/backup/cleanup');
      message.success(response.data.message);
      fetchBackupStatus();
    } catch (error: any) {
      console.error('Error cleaning backups:', error);
      if (error?.response?.status === 401) {
        message.error('Sesión expirada. Por favor, cierre sesión y vuelva a iniciar sesión.');
      } else {
        message.error(`Error: ${error?.response?.data?.message || 'Error de conexión al limpiar backups'}`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBackupStatus();
  }, []);

  const columns = [
    {
      title: 'Nombre del Archivo',
      dataIndex: 'filename',
      key: 'filename',
      render: (filename: string) => (
        <Text code>{filename}</Text>
      ),
    },
    {
      title: 'Tamaño',
      dataIndex: 'size',
      key: 'size',
      render: (size: string) => (
        <Tag color="blue">{size}</Tag>
      ),
    },
    {
      title: 'Fecha de Creación',
      dataIndex: 'created',
      key: 'created',
      render: (created: string) => (
        new Date(created).toLocaleString('es-ES')
      ),
    },
    {
      title: 'Tipo',
      dataIndex: 'type',
      key: 'type',
      render: () => (
        <Tag color="green">Completo</Tag>
      ),
    },
    {
      title: 'Acciones',
      key: 'actions',
      render: (_: any, record: BackupInfo) => (
        <Space>
          <Tooltip title="Comprobar contenido del backup">
            <Button
              size="small"
              icon={<PlayCircleOutlined />}
              loading={testLoading === record.filename}
              onClick={() => testRestoreBackup(record.filename)}
            />
          </Tooltip>
          <Tooltip title="Eliminar Backup">
            <Popconfirm
              title="¿Eliminar este backup?"
              description="Esta acción no se puede deshacer."
              onConfirm={() => deleteBackup(record.filename)}
              okText="Eliminar"
              cancelText="Cancelar"
            >
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
              />
            </Popconfirm>
          </Tooltip>
        </Space>
      ),
    },
  ];

  const getTestResultIcon = (result: boolean) => {
    return result ? (
      <CheckCircleOutlined style={{ color: '#52c41a' }} />
    ) : (
      <CloseCircleOutlined style={{ color: '#ff4d4f' }} />
    );
  };

  return (
    <Page>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <PageHeader title="Gestión de Backups Locales" icon={<SettingOutlined />} />

        {backupStatus && (
          <Row gutter={[16, 16]} className="mb-6">
            <Col xs={24} sm={12} md={6}>
              <StatCard
                title="Total de Backups"
                value={backupStatus.totalBackups}
                icon={<CloudDownloadOutlined />}
                tone="green"
              />
            </Col>
            <Col xs={24} sm={12} md={6}>
              <StatCard
                title="Tamaño Total"
                value={backupStatus.totalSize}
                icon={<SettingOutlined />}
                tone="green"
              />
            </Col>
            <Col xs={24} sm={12} md={6}>
              <StatCard
                title="Último Backup"
                value={backupStatus.lastBackup ?
                  new Date(backupStatus.lastBackup).toLocaleDateString('es-ES') :
                  'Ninguno'
                }
              />
            </Col>
            <Col xs={24} sm={12} md={6}>
              <StatCard
                title="Estado"
                value={backupStatus.isRunning ? 'Ejecutando' : 'Inactivo'}
                tone={backupStatus.isRunning ? 'red' : 'green'}
              />
            </Col>
          </Row>
        )}

        <Card
          title="Backups Disponibles"
          extra={
            <Space>
              <Button
                type="primary"
                icon={<CloudDownloadOutlined />}
                loading={loading}
                onClick={createBackup}
                disabled={backupStatus?.isRunning}
              >
                Crear Backup
              </Button>
              <Button
                icon={<ReloadOutlined />}
                onClick={fetchBackupStatus}
                loading={loading}
              >
                Actualizar
              </Button>
              <Popconfirm
                title="¿Limpiar backups antiguos?"
                description="Se aplicará la retención configurada para los backups locales."
                onConfirm={cleanupBackups}
                okText="Limpiar"
                cancelText="Cancelar"
              >
                <Button
                  icon={<DeleteOutlined />}
                  loading={loading}
                >
                  Limpiar Antiguos
                </Button>
              </Popconfirm>
            </Space>
          }
        >
          {backupStatus?.isRunning && (
            <Alert
              message="Operación en Progreso"
              description="Se está ejecutando una operación de backup. Por favor espere."
              type="info"
              showIcon
              className="mb-4"
            />
          )}

          <Alert
            message="Copia local completa"
            description="Este sistema es complementario a Time Machine. La restauración directa permanece deshabilitada hasta disponer de un flujo transaccional verificado; la comprobación solo valida el contenido del archivo."
            type="warning"
            showIcon
            className="mb-4"
          />

          <DataTable
            columns={columns}
            dataSource={backupStatus?.recentBackups || []}
            rowKey="filename"
            loading={loading}
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              showQuickJumper: true,
            }}
          />
        </Card>

        <Modal
          title="Resultados de la Comprobación"
          open={testModalVisible}
          onCancel={() => setTestModalVisible(false)}
          footer={[
            <Button key="close" onClick={() => setTestModalVisible(false)}>
              Cerrar
            </Button>
          ]}
          width={600}
        >
          {testResults && (
            <div>
              <Descriptions bordered column={1}>
                <Descriptions.Item 
                  label={
                    <span>
                      {getTestResultIcon(testResults.integrity)} Integridad del Backup
                    </span>
                  }
                >
                  {testResults.integrity ? 'Válido' : 'Fallido'}
                </Descriptions.Item>
                <Descriptions.Item 
                  label={
                    <span>
                      {getTestResultIcon(testResults.database)} Base de Datos
                    </span>
                  }
                >
                  {testResults.database ? 'Válida' : 'Fallida'}
                </Descriptions.Item>
                <Descriptions.Item 
                  label={
                    <span>
                      {getTestResultIcon(testResults.uploads)} Archivos de Upload
                    </span>
                  }
                >
                  {testResults.uploads ? 'Presentes' : 'Ausentes'}
                </Descriptions.Item>
                <Descriptions.Item 
                  label={
                    <span>
                      {getTestResultIcon(testResults.config)} Configuración
                    </span>
                  }
                >
                  {testResults.config ? 'Presente' : 'Ausente'}
                </Descriptions.Item>
              </Descriptions>

              {testResults.errors.length > 0 && (
                <div className="mt-4">
                  <Title level={5}>Errores Encontrados:</Title>
                  <ul>
                    {testResults.errors.map((error, index) => (
                      <li key={index} style={{ color: '#ff4d4f' }}>
                        {error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <Alert
                message={
                  testResults.integrity && testResults.database
                    ? "Contenido básico del backup válido"
                    : "El backup presenta problemas de contenido"
                }
                type={testResults.integrity && testResults.database ? "success" : "warning"}
                className="mt-4"
              />
            </div>
          )}
        </Modal>
      </motion.div>
    </Page>
  );
};

export default BackupManagementPage;
