import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Descriptions,
  Avatar,
  Typography,
  Space,
  Row,
  Col,
  Statistic,
  Tag,
  Spin,
  List,
  Progress,
  Divider,
  Timeline,
  Alert,
  Button,
  Modal,
  Form,
  Input,
  DatePicker,
  message,
  Tooltip,
} from 'antd';
import SafeBadge from '@components/common/SafeBadge';
import { PageHeader, SectionCard, StatCard } from '@/components/ui';
import {
  UserOutlined,
  MailOutlined,
  PhoneOutlined,
  HomeOutlined,
  IdcardOutlined,
  TeamOutlined,
  BookOutlined,
  MessageOutlined,
  CalendarOutlined,
  DatabaseOutlined,
  SafetyCertificateOutlined,
  ClockCircleOutlined,
  SettingOutlined,
  WarningOutlined,
  CheckCircleOutlined,
  BankOutlined,
  BarChartOutlined,
  CloudServerOutlined,
  EditOutlined,
} from '@ant-design/icons';
import apiClient from '@services/apiClient';
import dayjs from 'dayjs';

const { Title, Text } = Typography;

interface AdminProfile {
  id: string;
  employeeNumber?: string;
  department?: string;
  user: {
    id: string;
    email: string;
    isActive: boolean;
    createdAt: string;
    lastLoginAt?: string;
    profile: {
      firstName: string;
      lastName: string;
      dateOfBirth?: string;
      documentNumber?: string;
      phone?: string;
      address?: string;
    };
  };
}

interface SystemStats {
  totalUsers: number;
  totalTeachers: number;
  totalStudents: number;
  totalFamilies: number;
  totalSubjects: number;
  totalClassGroups: number;
  totalMessages: number;
  totalActivities: number;
  systemUptime: string;
  lastBackup?: string;
  activeUsers24h: number;
  storageUsed: number;
  storageTotal: number;
  academicYear?: string | null;
  pendingEvaluations?: number;
  averageGrade?: number | null;
  gradedStudents?: number;
}

interface ModuleStatus {
  name: string;
  enabled: boolean;
  checkedAt: string;
  recordCount: number | null;
  status: 'healthy' | 'warning' | 'error';
}

interface SystemAlert {
  id: string;
  type: 'info' | 'warning' | 'error' | 'success';
  title: string;
  description: string;
  timestamp: string;
  resolved?: boolean;
}

interface RecentActivity {
  id: string;
  action: string;
  user: string;
  timestamp: string;
  details?: string;
  type: 'login' | 'user_creation' | 'system_change' | 'error';
}

const AdminProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null);
  const [moduleStatus, setModuleStatus] = useState<ModuleStatus[]>([]);
  const [systemAlerts, setSystemAlerts] = useState<SystemAlert[]>([]);
  const [recentActivity, setRecentActivity] = useState<RecentActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editForm] = Form.useForm();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchAdminData();
  }, []);

  const fetchAdminData = async () => {
    try {
      setLoading(true);
      
      // Fetch admin profile from auth/me endpoint (real data)
      const requests = [
        apiClient.get('/auth/me'),
        apiClient.get('/admin/system-stats').catch(() => ({ data: null })),
        apiClient.get('/admin/modules-status').catch(() => ({ data: [] })),
        apiClient.get('/admin/system-alerts').catch(() => ({ data: [] })),
        apiClient.get('/admin/recent-activity').catch(() => ({ data: [] })),
      ];

      const [authRes, statsRes, modulesRes, alertsRes, activityRes] = await Promise.all(requests);

      // Map auth/me response to AdminProfile interface
      if (authRes.data) {
        const userData = authRes.data;
        setProfile({
          id: userData.id,
          // No hay campo de número de empleado para administradores en el backend;
          // se deja sin definir en vez de mostrar un valor inventado.
          department: undefined,
          user: {
            id: userData.id,
            email: userData.email,
            isActive: userData.isActive,
            createdAt: userData.createdAt,
            lastLoginAt: userData.lastLoginAt,
            profile: {
              firstName: userData.profile.firstName,
              lastName: userData.profile.lastName,
              dateOfBirth: userData.profile.dateOfBirth,
              documentNumber: userData.profile.documentNumber,
              phone: userData.profile.phone,
              address: userData.profile.address,
            }
          }
        });
      }

      // Datos reales del backend; si la petición falla o no hay datos, se muestra
      // un estado vacío honesto en lugar de sustituir por cifras inventadas.
      setSystemStats(statsRes.data || null);
      setModuleStatus(Array.isArray(modulesRes.data) ? modulesRes.data : []);
      setSystemAlerts(Array.isArray(alertsRes.data) ? alertsRes.data : []);
      setRecentActivity(Array.isArray(activityRes.data) ? activityRes.data : []);

    } catch (error: any) {
      console.error('Error fetching admin data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleEditProfile = () => {
    if (profile) {
      editForm.setFieldsValue({
        firstName: profile.user.profile.firstName,
        lastName: profile.user.profile.lastName,
        email: profile.user.email,
        phone: profile.user.profile.phone,
        address: profile.user.profile.address,
        documentNumber: profile.user.profile.documentNumber,
        dateOfBirth: profile.user.profile.dateOfBirth ? dayjs(profile.user.profile.dateOfBirth) : null,
      });
      setEditModalVisible(true);
    }
  };

  const handleSaveProfile = async (values: any) => {
    try {
      setSaving(true);
      
      // Prepare data for API
      const profileData = {
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: values.phone,
        address: values.address,
        documentNumber: values.documentNumber,
        dateOfBirth: values.dateOfBirth ? values.dateOfBirth.toISOString() : null,
      };

      // Update profile via API
      await apiClient.patch('/users/profile/me', profileData);

      // Re-fetch profile data from server to ensure sync
      try {
        const response = await apiClient.get('/auth/me');
        if (response.data) {
          const userData = response.data;
          setProfile({
            ...profile!,
            user: {
              ...profile!.user,
              email: userData.email,
              profile: {
                firstName: userData.profile.firstName,
                lastName: userData.profile.lastName,
                dateOfBirth: userData.profile.dateOfBirth,
                documentNumber: userData.profile.documentNumber,
                phone: userData.profile.phone,
                address: userData.profile.address,
              }
            }
          });
        }
      } catch (fetchError) {
        console.warn('Could not re-fetch profile, using local update:', fetchError);
        // Fallback: Update local state manually
        setProfile({
          ...profile!,
          user: {
            ...profile!.user,
            email: values.email,
            profile: {
              ...profile!.user.profile,
              firstName: values.firstName,
              lastName: values.lastName,
              phone: values.phone || null,
              address: values.address || null,
              documentNumber: values.documentNumber || null,
              dateOfBirth: values.dateOfBirth ? values.dateOfBirth.toISOString() : profile!.user.profile.dateOfBirth,
            }
          }
        });
      }

      message.success('Perfil actualizado correctamente');
      setEditModalVisible(false);
      editForm.resetFields();
    } catch (error: any) {
      console.error('Error updating profile:', error);
      message.error('Error al actualizar el perfil');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setEditModalVisible(false);
    editForm.resetFields();
  };

  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'error': return <WarningOutlined style={{ color: '#ff4d4f' }} />;
      case 'warning': return <WarningOutlined style={{ color: '#faad14' }} />;
      case 'success': return <CheckCircleOutlined style={{ color: '#52c41a' }} />;
      default: return <ClockCircleOutlined style={{ color: '#1890ff' }} />;
    }
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'login': return <UserOutlined style={{ color: '#1890ff' }} />;
      case 'user_creation': return <TeamOutlined style={{ color: '#52c41a' }} />;
      case 'system_change': return <SettingOutlined style={{ color: '#faad14' }} />;
      case 'error': return <WarningOutlined style={{ color: '#ff4d4f' }} />;
      default: return <ClockCircleOutlined style={{ color: '#6D9F83' }} />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'healthy': return 'green';
      case 'warning': return 'orange';
      case 'error': return 'red';
      default: return 'default';
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <Spin size="large">
          <div style={{ textAlign: 'center', marginTop: 20 }}>
            Cargando datos del administrador...
          </div>
        </Spin>
      </div>
    );
  }

  if (!profile) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <Text>Error al cargar el perfil del administrador</Text>
      </div>
    );
  }

  return (
    <div className="admin-profile-page">
      <div style={{ maxWidth: 1400, margin: '0 auto' }}>
        <PageHeader title="Mi Perfil" subtitle="Administrador del sistema" />
        <Row gutter={[16, 16]}>
          {/* Profile Header */}
          <Col span={24}>
            <Card>
              <Space size="large" wrap align="start">
                <Avatar
                  size={100}
                  icon={<UserOutlined />}
                  style={{ backgroundColor: '#6D9F83' }}
                />
                <div>
                  <Title level={3} style={{ margin: 0 }}>
                    {[profile?.user?.profile?.firstName, profile?.user?.profile?.lastName].filter(Boolean).join(' ') || 'Nombre no disponible'}
                  </Title>
                  <Text type="secondary" style={{ fontSize: '16px' }}>
                    Administrador del sistema
                  </Text>
                  <br />
                  {profile.employeeNumber && (
                    <Tag color="green" style={{ marginTop: 8 }}>
                      <IdcardOutlined /> {profile.employeeNumber}
                    </Tag>
                  )}
                  <Tag color={profile.user.isActive ? 'green' : 'red'}>
                    {profile.user.isActive ? 'Activo' : 'Inactivo'}
                  </Tag>
                  <Tag color="blue">
                    <SafetyCertificateOutlined /> Acceso Total
                  </Tag>
                  {profile.user.lastLoginAt && (
                    <Tag color="cyan">
                      Última sesión: {dayjs(profile.user.lastLoginAt).format('DD/MM/YYYY HH:mm')}
                    </Tag>
                  )}
                </div>
              </Space>
            </Card>
          </Col>

          {/* System Statistics */}
          {systemStats && (
            <Col span={24}>
              <SectionCard title="Estadísticas del Sistema" icon={<BarChartOutlined />}>
                <Row gutter={16}>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="blue"
                      title="Usuarios activos"
                      value={systemStats.totalUsers}
                      icon={<TeamOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="green"
                      title="Profesorado activo"
                      value={systemStats.totalTeachers}
                      icon={<UserOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="amber"
                      title="Alumnado activo"
                      value={systemStats.totalStudents}
                      icon={<BookOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="green"
                      title="Familias activas"
                      value={systemStats.totalFamilies}
                      icon={<HomeOutlined />}
                    />
                  </Col>
                </Row>
                <Divider />
                <Text type="secondary">
                  Datos académicos de {systemStats.academicYear || 'curso activo'}
                </Text>
                <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="blue"
                      title="Grupos del curso"
                      value={systemStats.totalClassGroups}
                      icon={<TeamOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="teal"
                      title="Asignaturas impartidas"
                      value={systemStats.totalSubjects}
                      icon={<BookOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="amber"
                      title="Evaluaciones pendientes"
                      value={systemStats.pendingEvaluations ?? 0}
                      icon={<ClockCircleOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="green"
                      title="Media del centro"
                      value={systemStats.averageGrade == null ? '—' : systemStats.averageGrade}
                      icon={<BarChartOutlined />}
                    />
                  </Col>
                </Row>
                <Divider />
                <Row gutter={16}>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="teal"
                      title="Mensajes conservados"
                      value={systemStats.totalMessages}
                      icon={<MessageOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="red"
                      title="Actividades del curso actual"
                      value={systemStats.totalActivities}
                      icon={<CalendarOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      tone="red"
                      title="Usuarios Activos (24h)"
                      value={systemStats.activeUsers24h}
                      icon={<ClockCircleOutlined />}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <Card size="small" style={{ textAlign: 'center' }}>
                      <Text strong>Almacenamiento</Text>
                      <Progress
                        type="dashboard"
                        percent={Math.round((systemStats.storageUsed / systemStats.storageTotal) * 100)}
                        format={() => `${systemStats.storageUsed}GB / ${systemStats.storageTotal}GB`}
                        strokeColor={
                          (systemStats.storageUsed / systemStats.storageTotal) > 0.8 ? '#ff4d4f' :
                          (systemStats.storageUsed / systemStats.storageTotal) > 0.6 ? '#faad14' : '#52c41a'
                        }
                      />
                    </Card>
                  </Col>
                </Row>
              </SectionCard>
            </Col>
          )}

          {/* Personal Information */}
          <Col xs={24} lg={12}>
            <Card 
              title="Información Personal"
              extra={
                <Button 
                  type="text" 
                  icon={<EditOutlined />} 
                  onClick={handleEditProfile}
                  size="small"
                >
                  Editar Perfil
                </Button>
              }
            >
              <Descriptions column={1} size="small">
                <Descriptions.Item label="Nombre Completo">
                  {[profile?.user?.profile?.firstName, profile?.user?.profile?.lastName].filter(Boolean).join(' ') || 'Nombre no disponible'}
                </Descriptions.Item>
                <Descriptions.Item label="Número de Empleado">
                  {profile.employeeNumber || 'No asignado'}
                </Descriptions.Item>
                <Descriptions.Item label="Departamento">
                  {profile.department || 'No especificado'}
                </Descriptions.Item>
                <Descriptions.Item 
                  label={<><MailOutlined /> Email</>}
                >
                  {profile.user.email}
                </Descriptions.Item>
                <Descriptions.Item 
                  label={<><PhoneOutlined /> Teléfono</>}
                >
                  {profile.user.profile.phone || 'No especificado'}
                </Descriptions.Item>
                <Descriptions.Item 
                  label={<><HomeOutlined /> Dirección</>}
                >
                  {profile.user.profile.address || 'No especificada'}
                </Descriptions.Item>
                <Descriptions.Item 
                  label={<><IdcardOutlined /> Documento de Identidad</>}
                >
                  {profile.user.profile.documentNumber || 'No especificado'}
                </Descriptions.Item>
                <Descriptions.Item label="Fecha de Nacimiento">
                  {profile.user.profile.dateOfBirth ? dayjs(profile.user.profile.dateOfBirth).format('DD/MM/YYYY') : 'No especificada'}
                </Descriptions.Item>
                <Descriptions.Item label="Miembro desde">
                  {dayjs(profile.user.createdAt).format('DD/MM/YYYY')}
                </Descriptions.Item>
                <Descriptions.Item label="Tiempo de actividad del sistema">
                  {systemStats?.systemUptime || 'No disponible'}
                </Descriptions.Item>
                {systemStats?.lastBackup && (
                  <Descriptions.Item label="Último backup">
                    {dayjs(systemStats.lastBackup).format('DD/MM/YYYY HH:mm')}
                  </Descriptions.Item>
                )}
              </Descriptions>
            </Card>
          </Col>

          {/* System Alerts */}
          <Col xs={24} lg={12}>
            <Card title="Alertas del Sistema" extra={<SafeBadge count={systemAlerts.filter(a => !a.resolved).length} />}>
              <List
                size="small"
                dataSource={systemAlerts.slice(0, 5)}
                renderItem={(alert) => (
                  <List.Item>
                    <List.Item.Meta
                      avatar={getAlertIcon(alert.type)}
                      title={
                        <Space>
                          <Text strong={!alert.resolved}>{alert.title}</Text>
                          {alert.resolved && <Tag color="green" size="small">Resuelto</Tag>}
                        </Space>
                      }
                      description={
                        <Space direction="vertical" size={0}>
                          <Text type="secondary">{alert.description}</Text>
                          <Text type="secondary" style={{ fontSize: '11px' }}>
                            {dayjs(alert.timestamp).format('DD/MM/YYYY HH:mm')}
                          </Text>
                        </Space>
                      }
                    />
                  </List.Item>
                )}
                locale={{ emptyText: 'No hay alertas activas' }}
              />
            </Card>
          </Col>

          {/* Module Status */}
          <Col xs={24} lg={12}>
            <Card title="Estado de Módulos" extra={<SafeBadge count={moduleStatus.length} />}>
              <List
                size="small"
                dataSource={moduleStatus}
                renderItem={(module) => (
                  <List.Item>
                    <List.Item.Meta
                      avatar={<Avatar icon={<DatabaseOutlined />} style={{ backgroundColor: getStatusColor(module.status) }} />}
                      title={
                        <Space>
                          <Text>{module.name}</Text>
                          <Tag color={getStatusColor(module.status)}>{module.status}</Tag>
                          {module.enabled ? 
                            <Tag color="green" size="small">Activo</Tag> : 
                            <Tag color="red" size="small">Inactivo</Tag>
                          }
                        </Space>
                      }
                      description={
                        <Space direction="vertical" size={0}>
                          {module.recordCount !== null && (
                            <Text type="secondary">Registros accesibles: {module.recordCount}</Text>
                          )}
                          <Text type="secondary" style={{ fontSize: '11px' }}>
                            Comprobado: {dayjs(module.checkedAt).format('DD/MM/YYYY HH:mm')}
                          </Text>
                        </Space>
                      }
                    />
                  </List.Item>
                )}
                locale={{ emptyText: 'No hay módulos configurados' }}
              />
            </Card>
          </Col>

          {/* Recent Activity */}
          <Col xs={24} lg={12}>
            <Card title="Actividad Reciente">
              <Timeline
                items={recentActivity.slice(0, 5).map((activity) => ({
                  dot: getActivityIcon(activity.type),
                  children: (
                    <div>
                      <Text strong>{activity.action}</Text>
                      <br />
                      <Text type="secondary">{activity.user}</Text>
                      {activity.details && (
                        <>
                          <br />
                          <Text type="secondary" style={{ fontSize: '12px' }}>{activity.details}</Text>
                        </>
                      )}
                      <br />
                      <Text type="secondary" style={{ fontSize: '11px' }}>
                        {dayjs(activity.timestamp).format('DD/MM/YYYY HH:mm')}
                      </Text>
                    </div>
                  ),
                }))}
              />
            </Card>
          </Col>

          {/* Quick Actions */}
          <Col span={24}>
            <Card title="Acciones Rápidas">
              <Space wrap>
                <Tooltip title="Próximamente: gestiona alumnos, profesores y familias desde sus páginas específicas">
                  <Button type="primary" icon={<TeamOutlined />} disabled>
                    Gestionar Usuarios
                  </Button>
                </Tooltip>
                <Button
                  icon={<DatabaseOutlined />}
                  onClick={() => navigate('/admin/backup-management')}
                >
                  Backup del Sistema
                </Button>
                <Tooltip title="Próximamente">
                  <Button icon={<BarChartOutlined />} disabled>
                    Informes Detallados
                  </Button>
                </Tooltip>
                <Button
                  icon={<SettingOutlined />}
                  onClick={() => navigate('/admin/settings')}
                >
                  Configuración Global
                </Button>
                <Tooltip title="No disponible: el panel de monitorización aún no está operativo">
                  <Button icon={<CloudServerOutlined />} disabled>
                    Estado del Servidor
                  </Button>
                </Tooltip>
                <Tooltip title="Próximamente">
                  <Button icon={<SafetyCertificateOutlined />} disabled>
                    Logs de Seguridad
                  </Button>
                </Tooltip>
              </Space>
            </Card>
          </Col>
        </Row>
      </div>

      {/* Edit Profile Modal */}
      <Modal
        title="Editar Perfil Completo"
        open={editModalVisible}
        onCancel={handleCancelEdit}
        footer={null}
        width={640}
        style={{ maxWidth: 'calc(100vw - 24px)' }}
        styles={{ body: { maxHeight: 'calc(100dvh - 140px)', overflowY: 'auto' } }}
      >
        <Form
          form={editForm}
          layout="vertical"
          onFinish={handleSaveProfile}
          style={{ marginTop: 16 }}
        >
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="firstName"
                label="Nombre"
                rules={[
                  { required: true, message: 'Por favor ingrese el nombre' },
                  { min: 2, message: 'El nombre debe tener al menos 2 caracteres' }
                ]}
              >
                <Input placeholder="Ingrese el nombre" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="lastName"
                label="Apellidos"
                rules={[
                  { required: true, message: 'Por favor ingrese los apellidos' },
                  { min: 2, message: 'Los apellidos deben tener al menos 2 caracteres' }
                ]}
              >
                <Input placeholder="Ingrese los apellidos" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="email"
            label="Correo Electrónico"
            rules={[
              { required: true, message: 'Por favor ingrese el correo electrónico' },
              { type: 'email', message: 'Por favor ingrese un correo electrónico válido' }
            ]}
          >
            <Input placeholder="Ingrese el correo electrónico" />
          </Form.Item>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="phone"
                label="Teléfono"
                rules={[
                  { pattern: /^[+]?[\d\s\-()]+$/, message: 'Por favor ingrese un teléfono válido' }
                ]}
              >
                <Input placeholder="Ingrese el teléfono" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="documentNumber"
                label="Documento de Identidad"
              >
                <Input placeholder="Ingrese el documento de identidad" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="address"
            label="Dirección"
          >
            <Input placeholder="Ingrese la dirección" />
          </Form.Item>

          <Form.Item
            name="dateOfBirth"
            label="Fecha de Nacimiento"
          >
            <DatePicker 
              style={{ width: '100%' }}
              placeholder="Seleccione fecha de nacimiento"
              format="DD/MM/YYYY"
            />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0, marginTop: 24 }}>
            <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
              <Button onClick={handleCancelEdit}>
                Cancelar
              </Button>
              <Button 
                type="primary" 
                htmlType="submit"
                loading={saving}
                icon={<EditOutlined />}
              >
                Guardar Cambios
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default AdminProfilePage;
