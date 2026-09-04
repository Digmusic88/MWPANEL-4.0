import React, { useState, useEffect } from 'react';
import { useProfilePhoto } from '../../hooks/useProfilePhoto';
import {
  Card,
  Descriptions,
  Avatar,
  Typography,
  Space,
  Row,
  Col,
  Tag,
  Spin,
  List,
  Progress,
  Divider,
  Alert,
  Button,
  Modal,
  Form,
  Input,
  DatePicker,
  message,
} from 'antd';
import { Page, PageHeader, StatCard, DataTable, SectionCard } from '@/components/ui';
import SafeBadge from '@components/common/SafeBadge';
import {
  UserOutlined,
  MailOutlined,
  PhoneOutlined,
  HomeOutlined,
  TeamOutlined,
  BookOutlined,
  MessageOutlined,
  CalendarOutlined,
  TrophyOutlined,
  ClockCircleOutlined,
  SafetyCertificateOutlined,
  ContactsOutlined,
  BellOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  HeartOutlined,
  IdcardOutlined,
  EditOutlined,
} from '@ant-design/icons';
import apiClient from '@services/apiClient';
import dayjs from 'dayjs';
import LomloeCompetencyRadar from '@components/competencies/LomloeCompetencyRadar';
import { useStudentLomloeCompetencies } from '@hooks/useStudentLomloeCompetencies';

const { Title, Text } = Typography;

interface FamilyProfile {
  id: string;
  familyCode: string;
  user: {
    id: string;
    email: string;
    isActive: boolean;
    createdAt: string;
    profile: {
      firstName: string;
      lastName: string;
      phone?: string;
      address?: string;
      documentNumber?: string;
    };
  };
  emergencyContact?: {
    name: string;
    phone: string;
    relationship: string;
    address?: string;
  };
  preferences?: {
    communicationMethod: 'email' | 'sms' | 'both';
    receiveNewsletters: boolean;
    receiveReminders: boolean;
  };
}

interface FamilyChild {
  id: string;
  birthDate?: string;
  user: {
    profile: {
      firstName: string;
      lastName: string;
      dateOfBirth?: string;
    };
  };
  enrollmentNumber: string;
  classGroups: Array<{
    id: string;
    name: string;
    section?: string;
  }>;
  academicStats: {
    averageGrade: number | null;
    attendanceRate: number | null;
    completedActivities: number;
    pendingActivities: number;
    totalActivities: number;
  };
}

interface FamilyStats {
  totalChildren: number;
  totalMessages: number | null;
  unreadMessages: number;
  totalNotifications: number | null;
  unreadNotifications: number;
  upcomingEvents: number | null;
  pendingActivities: number;
}

interface RecentActivity {
  id: string;
  type: 'message' | 'notification' | 'grade' | 'attendance' | 'event';
  title: string;
  description: string;
  studentName?: string;
  timestamp: string;
  isRead: boolean;
}

// Componente para Avatar de familia con foto real
const FamilyAvatar: React.FC<{ 
  avatarUrl?: string | null, 
  size?: number 
}> = ({ avatarUrl, size = 100 }) => {
  const { photoUrl, hasPhoto } = useProfilePhoto(avatarUrl)
  
  return (
    <Avatar
      size={size}
      src={photoUrl}
      icon={!hasPhoto ? <HeartOutlined /> : undefined}
      style={{ 
        backgroundColor: hasPhoto ? undefined : '#eb2f96' 
      }}
    />
  )
}

// Subcomponente: encapsula el hook de competencias LOMLOE por hijo
// (un hook por instancia, para no violar las reglas de hooks al iterar en .map())
const ChildCompetencyRadar: React.FC<{ studentId: string; childName: string }> = ({ studentId, childName }) => {
  const lomloe = useStudentLomloeCompetencies(studentId);
  if (lomloe.loading) return null;
  if (!lomloe.hasData || lomloe.byKey.length === 0) return null; // aditivo: sin datos, no se muestra nada
  return <LomloeCompetencyRadar data={lomloe.byKey} title={`Competencias LOMLOE — ${childName}`} height={340} />;
};

const FamilyProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<FamilyProfile | null>(null);
  const [children, setChildren] = useState<FamilyChild[]>([]);
  const [stats, setStats] = useState<FamilyStats | null>(null);
  const [recentActivity, setRecentActivity] = useState<RecentActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editForm] = Form.useForm();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchFamilyData();
  }, []);

  const fetchFamilyData = async () => {
    try {
      setLoading(true);
      
      const requests = [
        apiClient.get('/families/dashboard/my-family').catch(() => ({ data: null })),
        apiClient.get('/families/my-children').catch(() => ({ data: [] })),
        apiClient.get('/auth/me').catch(() => ({ data: null })),
        // Contadores reales de no leídos (mismo endpoint que usa la campanita del header)
        apiClient.get('/communications/badges').catch(() => ({ data: { messages: 0, notifications: 0 } })),
        apiClient.get('/families/me/settings').catch(() => ({ data: null })),
      ];

      const [dashboardRes, childrenRes, userRes, badgesRes, settingsRes] = await Promise.all(requests);

      // Usar datos reales del usuario actual desde auth/me
      const currentUser = userRes.data;
      const familyDashboard = dashboardRes.data;
      
      // Crear perfil basado en datos reales de auth/me
      if (currentUser) {
        setProfile({
          id: familyDashboard?.family?.id || currentUser.id,
          familyCode: familyDashboard?.family?.familyCode || currentUser.familyCode || '',
          user: {
            id: currentUser.id,
            email: currentUser.email,
            isActive: currentUser.isActive,
            createdAt: currentUser.createdAt,
            profile: {
              firstName: currentUser.profile?.firstName || '',
              lastName: currentUser.profile?.lastName || '',
              phone: currentUser.profile?.phone || '',
              address: currentUser.profile?.address || '',
              documentNumber: currentUser.profile?.documentNumber || '',
            }
          },
          emergencyContact: settingsRes.data?.emergencyContact?.name
            ? settingsRes.data.emergencyContact
            : null,
          preferences: settingsRes.data?.communication ? {
            communicationMethod: settingsRes.data.communication.preferredMethod || 'email',
            receiveNewsletters: Boolean(settingsRes.data.communication.receiveNewsletters),
            receiveReminders: Boolean(settingsRes.data.communication.receiveEventInvitations),
          } : undefined,
        });
      }

      // Mapear hijos reales con datos académicos reales
      const mappedChildren = await Promise.all((childrenRes.data || []).map(async (child: any) => {
        // Obtener datos académicos reales usando el endpoint de dashboard familiar
        let realAcademicStats = {
          averageGrade: null,
          attendanceRate: null,
          completedActivities: 0,
          pendingActivities: 0,
          totalActivities: 0,
        };

        try {
          // Buscar datos del estudiante en el dashboard familiar
          if (familyDashboard?.students) {
            const studentData = familyDashboard.students.find((s: any) => s.id === child.id);
            if (studentData?.stats) {
              realAcademicStats = {
                averageGrade: studentData.stats.averageGrade ?? null,
                attendanceRate: studentData.stats.attendance,
                completedActivities: studentData.stats.completedEvaluations || 0,
                pendingActivities: studentData.stats.pendingEvaluations || 0,
                totalActivities: studentData.stats.totalEvaluations || 0,
              };
            }
          }
        } catch (error) {
          console.warn('Error getting real academic stats for student:', child.id, error);
          // Usar datos por defecto si no hay datos reales disponibles
          realAcademicStats = {
            averageGrade: null,
            attendanceRate: null,
            completedActivities: 0,
            pendingActivities: 0,
            totalActivities: 0,
          };
        }

        return {
          id: child.id,
          birthDate: child.birthDate || child.user?.profile?.dateOfBirth,
          user: {
            profile: {
              firstName: child.user?.profile?.firstName || 'Nombre no disponible',
              lastName: child.user?.profile?.lastName || '',
              dateOfBirth: child.user?.profile?.dateOfBirth,
            }
          },
          enrollmentNumber: child.enrollmentNumber || 'Sin matrícula', // Honesto: no fabricar un código aleatorio
          classGroups: child.classGroups || [],
          academicStats: realAcademicStats
        };
      }));

      setChildren(mappedChildren);

      // Estadísticas basadas en datos reales del dashboard familiar
      const realStats = {
        totalChildren: mappedChildren.length,
        totalMessages: familyDashboard?.summary?.totalMessages ?? null,
        unreadMessages: badgesRes?.data?.messages ?? 0, // Real: GET /communications/badges
        totalNotifications: familyDashboard?.summary?.totalNotifications ?? null,
        unreadNotifications: badgesRes?.data?.notifications ?? 0, // Real: GET /communications/badges
        upcomingEvents: familyDashboard?.summary?.upcomingEvents ?? null,
        pendingActivities: mappedChildren.reduce((sum: number, child: any) => sum + (child.academicStats.pendingActivities || 0), 0),
      };

      setStats(realStats);

      // Actividad reciente basada en evaluaciones reales
      const recentActivities: RecentActivity[] = [];
      
      if (familyDashboard?.students) {
        familyDashboard.students.forEach((student: any) => {
          const studentName = `${student.user?.profile?.firstName || ''} ${student.user?.profile?.lastName || ''}`.trim() || 'Estudiante';
          
          // Agregar evaluaciones recientes del estudiante
          if (student.recentEvaluations?.length > 0) {
            student.recentEvaluations.slice(0, 2).forEach((evaluation: any, index: number) => {
              if (evaluation.competencyEvaluations?.length > 0) {
                const competency = evaluation.competencyEvaluations[0];
                recentActivities.push({
                  id: `eval-${student.id}-${evaluation.id}-${index}`,
                  type: 'grade',
                  title: 'Nueva evaluación competencial',
                  description: `${competency.competencyName}: ${competency.displayGrade || 'Sin calificar'}`,
                  studentName,
                  timestamp: evaluation.createdAt,
                  // No existe en backend un estado real de "leído/no leído" para evaluaciones,
                  // así que no se fabrica: se muestran siempre como leídas (sin marca de "nuevo").
                  isRead: true,
                });
              }
            });
          }

          // Nota: se ha retirado la entrada sintética "Asistencia actualizada" que existía aquí.
          // No hay una marca de tiempo real del último cambio de asistencia expuesta por
          // `/families/dashboard/my-family` (solo devuelve la tasa agregada), y el timestamp
          // se generaba con `Math.random()`. Antes que fabricar una fecha, se omite la entrada.
        });
      }
      
      // Ordenar por fecha más reciente y limitar a 8 elementos
      const sortedActivities = recentActivities
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, 8);
      
      // Si no hay actividades reales, mostrar mensaje apropiado
      setRecentActivity(sortedActivities.length > 0 ? sortedActivities : [
        {
          id: 'no-data',
          type: 'message',
          title: 'Sin actividad reciente',
          description: 'No hay evaluaciones o actividades recientes para mostrar',
          studentName: undefined,
          timestamp: new Date().toISOString(),
          isRead: true,
        }
      ]);

    } catch (error: any) {
      console.error('Error fetching family data:', error);
    } finally {
      setLoading(false);
    }
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'message': return <MailOutlined style={{ color: '#1890ff' }} />;
      case 'notification': return <BellOutlined style={{ color: '#faad14' }} />;
      case 'grade': return <TrophyOutlined style={{ color: '#52c41a' }} />;
      case 'attendance': return <ClockCircleOutlined style={{ color: '#6D9F83' }} />;
      case 'event': return <CalendarOutlined style={{ color: '#13c2c2' }} />;
      default: return <BookOutlined style={{ color: '#eb2f96' }} />;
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
      };

      // Update profile via API
      await apiClient.patch('/users/profile/me', profileData);

      // Re-fetch profile data from server to ensure sync
      try {
        const authResponse = await apiClient.get('/auth/me');
        if (authResponse.data) {
          const userData = authResponse.data;
          setProfile({
            ...profile!,
            user: {
              ...profile!.user,
              email: userData.email,
              profile: {
                firstName: userData.profile.firstName,
                lastName: userData.profile.lastName,
                phone: userData.profile.phone,
                address: userData.profile.address,
                documentNumber: userData.profile.documentNumber,
              }
            }
          });
        }
      } catch (fetchError) {
        console.warn('Could not re-fetch from auth/me, using local update:', fetchError);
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

  const childrenColumns = [
    {
      title: 'Estudiante',
      key: 'student',
      render: (child: FamilyChild) => (
        <Space>
          <Avatar icon={<UserOutlined />} style={{ backgroundColor: '#1890ff' }} />
          <div>
            <Text strong>{child.user.profile.firstName} {child.user.profile.lastName}</Text>
            <br />
            <Text type="secondary" style={{ fontSize: '12px' }}>
              {child.enrollmentNumber}
            </Text>
          </div>
        </Space>
      ),
    },
    {
      title: 'Nacimiento',
      key: 'birthDate',
      responsive: ['md'] as any,
      render: (child: FamilyChild) => child.birthDate
        ? dayjs(child.birthDate).format('DD/MM/YYYY')
        : <Text type="secondary">Sin registrar</Text>,
    },
    {
      title: 'Promedio',
      key: 'average',
      render: (child: FamilyChild) => {
        if (child.academicStats.averageGrade === null) {
          return <Text type="secondary">Sin datos</Text>;
        }
        return (
          <Text strong style={{ color: child.academicStats.averageGrade >= 70 ? '#52c41a' : child.academicStats.averageGrade >= 50 ? '#faad14' : '#ff4d4f' }}>
            {Math.round(child.academicStats.averageGrade * 10) / 10}/100
          </Text>
        );
      },
    },
    {
      title: 'Asistencia',
      key: 'attendance',
      render: (child: FamilyChild) => {
        if (child.academicStats.attendanceRate === null || child.academicStats.attendanceRate === undefined) {
          return <Text type="secondary">Sin datos</Text>;
        }
        return (
          <Space>
            <Progress 
              type="circle" 
              size={40} 
              percent={Math.round(child.academicStats.attendanceRate)}
              format={() => `${Math.round(child.academicStats.attendanceRate)}%`}
              strokeColor={child.academicStats.attendanceRate >= 95 ? '#52c41a' : child.academicStats.attendanceRate >= 90 ? '#faad14' : '#ff4d4f'}
            />
          </Space>
        );
      },
    },
    {
      title: 'Actividades',
      key: 'activities',
      render: (child: FamilyChild) => {
        const total = child.academicStats.totalActivities;
        const completed = child.academicStats.completedActivities;
        const pending = child.academicStats.pendingActivities;
        
        if (total === 0) {
          return <Text type="secondary">Sin datos</Text>;
        }
        
        return (
          <Space direction="vertical" size={0}>
            <Text style={{ fontSize: '12px' }}>
              <CheckCircleOutlined style={{ color: '#52c41a', marginRight: 4 }} />
              {completed} completadas
            </Text>
            <Text style={{ fontSize: '12px' }}>
              <ExclamationCircleOutlined style={{ color: '#faad14', marginRight: 4 }} />
              {pending} pendientes
            </Text>
          </Space>
        );
      },
    },
  ];

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <Spin size="large">
          <div style={{ textAlign: 'center', marginTop: 20 }}>
            Cargando perfil familiar...
          </div>
        </Spin>
      </div>
    );
  }

  if (!profile) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <Text>Error al cargar el perfil familiar</Text>
      </div>
    );
  }

  return (
    <Page maxWidth={1200}>
      <PageHeader title="Mi Familia" />
      <Row gutter={[16, 16]}>
          {/* Profile Header */}
          <Col span={24}>
            <SectionCard>
              <Space size="large" wrap align="start">
                <FamilyAvatar
                  avatarUrl={profile.user.profile.avatarUrl}
                  size={100}
                />
                <div>
                  <Title level={2} style={{ margin: 0 }}>
                    Familia {profile.user.profile.lastName}
                  </Title>
                  <Text type="secondary" style={{ fontSize: '16px' }}>
                    {profile.user.profile.firstName} {profile.user.profile.lastName}
                  </Text>
                  <br />
                  <Tag color="pink" style={{ marginTop: 8 }}>
                    <IdcardOutlined /> {profile.familyCode}
                  </Tag>
                  <Tag color={profile.user.isActive ? 'green' : 'red'}>
                    {profile.user.isActive ? 'Activa' : 'Inactiva'}
                  </Tag>
                  <Tag color="green">
                    {stats?.totalChildren || 0} {(stats?.totalChildren || 0) === 1 ? 'Hijo' : 'Hijos'}
                  </Tag>
                  {/* Se retiró el tag "Participación" (engagementLevel): era un valor
                      estático 'medium' sin ninguna métrica real que lo respaldara. */}
                </div>
              </Space>
            </SectionCard>
          </Col>

          {/* Family Statistics */}
          {stats && (
            <Col span={24}>
              <SectionCard title="Estadísticas Familiares">
                <Row gutter={16}>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      title="Hijos"
                      value={stats.totalChildren}
                      icon={<TeamOutlined />}
                      tone="green"
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      title="Mensajes"
                      value={stats.totalMessages ?? '—'}
                      icon={<MessageOutlined />}
                      tone="blue"
                      subLabel={stats.unreadMessages > 0 ? <SafeBadge count={stats.unreadMessages} /> : 'Total no disponible'}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      title="Notificaciones"
                      value={stats.totalNotifications ?? '—'}
                      icon={<BellOutlined />}
                      tone="amber"
                      subLabel={stats.unreadNotifications > 0 ? <SafeBadge count={stats.unreadNotifications} /> : 'Total no disponible'}
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      title="Eventos Próximos"
                      value={stats.upcomingEvents ?? '—'}
                      icon={<CalendarOutlined />}
                      tone="green"
                      subLabel={stats.upcomingEvents == null ? 'Total no disponible' : undefined}
                    />
                  </Col>
                </Row>
                <Divider />
                <Row gutter={16}>
                  {/* La antigua tarjeta "Puntuación de Comunicación" mostraba un valor
                      hardcodeado (85%) sin ninguna fuente real de datos en el backend.
                      Se retira en lugar de seguir mostrando una cifra inventada. */}
                  <Col xs={24}>
                    <Card size="small" style={{ textAlign: 'center' }}>
                      <Text strong>Actividades Pendientes</Text>
                      <div style={{ fontSize: '24px', color: stats.pendingActivities > 5 ? '#ff4d4f' : '#52c41a', marginTop: '10px' }}>
                        {stats.pendingActivities}
                      </div>
                    </Card>
                  </Col>
                </Row>
              </SectionCard>
            </Col>
          )}

          {/* Personal Information */}
          <Col xs={24} lg={12}>
            <SectionCard
              title="Información de Contacto"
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
                <Descriptions.Item label="Responsable Principal">
                  {profile.user.profile.firstName} {profile.user.profile.lastName}
                </Descriptions.Item>
                <Descriptions.Item label="Código Familiar">
                  {profile.familyCode}
                </Descriptions.Item>
                <Descriptions.Item label="Documento de Identidad">
                  {profile.user.profile.documentNumber || 'No especificado'}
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
                <Descriptions.Item label="Miembro desde">
                  {dayjs(profile.user.createdAt).format('DD/MM/YYYY')}
                </Descriptions.Item>
              </Descriptions>
            </SectionCard>
          </Col>

          {/* Emergency Contact */}
          <Col xs={24} lg={12}>
            <SectionCard title="Contacto de Emergencia">
              {profile.emergencyContact ? (
                <Descriptions column={1} size="small">
                  <Descriptions.Item
                    label={<><ContactsOutlined /> Nombre</>}
                  >
                    {profile.emergencyContact.name}
                  </Descriptions.Item>
                  <Descriptions.Item label="Relación">
                    {profile.emergencyContact.relationship}
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={<><PhoneOutlined /> Teléfono</>}
                  >
                    {profile.emergencyContact.phone}
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={<><HomeOutlined /> Dirección</>}
                  >
                    {profile.emergencyContact.address || 'No especificada'}
                  </Descriptions.Item>
                </Descriptions>
              ) : (
                <Alert
                  message="Sin contacto de emergencia"
                  description="Se recomienda configurar un contacto de emergencia."
                  type="warning"
                  showIcon
                />
              )}
            </SectionCard>
          </Col>

          {/* Children Academic Overview */}
          <Col span={24}>
            <SectionCard title="Resumen Académico de los Hijos" extra={<SafeBadge count={children.length} />}>
              <DataTable
                dataSource={children}
                columns={childrenColumns}
                rowKey="id"
                pagination={false}
                locale={{ emptyText: 'No hay hijos registrados' }}
              />
            </SectionCard>
          </Col>

          {/* Competencias LOMLOE por hijo (aditivo: si un hijo no tiene datos, no se muestra nada) */}
          {children.length > 0 && (
            <Col span={24}>
              <Row gutter={[16, 16]}>
                {children.map((child) => (
                  <Col xs={24} lg={12} key={`lomloe-${child.id}`}>
                    <ChildCompetencyRadar
                      studentId={child.id}
                      childName={`${child.user.profile.firstName} ${child.user.profile.lastName}`.trim() || 'Alumno'}
                    />
                  </Col>
                ))}
              </Row>
            </Col>
          )}

          {/* Recent Activity */}
          <Col span={24}>
            <SectionCard title="Actividad Reciente" extra={<SafeBadge count={recentActivity.filter(a => !a.isRead).length} />}>
              <List
                size="small"
                dataSource={recentActivity.slice(0, 8)}
                renderItem={(activity) => (
                  <List.Item
                    style={{
                      backgroundColor: !activity.isRead ? '#f6ffed' : 'transparent',
                      borderLeft: !activity.isRead ? '3px solid #52c41a' : 'none',
                      paddingLeft: !activity.isRead ? '13px' : '16px',
                    }}
                  >
                    <List.Item.Meta
                      avatar={getActivityIcon(activity.type)}
                      title={
                        <Space>
                          <Text strong={!activity.isRead}>{activity.title}</Text>
                          {!activity.isRead && <SafeBadge status="processing" />}
                        </Space>
                      }
                      description={
                        <Space direction="vertical" size={0}>
                          <Text type="secondary">{activity.description}</Text>
                          {activity.studentName && (
                            <Tag size="small" color="blue">{activity.studentName}</Tag>
                          )}
                          <Text type="secondary" style={{ fontSize: '11px' }}>
                            {dayjs(activity.timestamp).format('DD/MM/YYYY HH:mm')}
                          </Text>
                        </Space>
                      }
                    />
                  </List.Item>
                )}
                locale={{ emptyText: 'No hay actividad reciente' }}
              />
            </SectionCard>
          </Col>

          {/* Communication Preferences */}
          <Col span={24}>
            <SectionCard title="Preferencias de Comunicación">
              {profile.preferences ? (
                <Descriptions column={3} size="small">
                  <Descriptions.Item label="Método preferido">
                    <Tag color="blue">
                      {profile.preferences.communicationMethod === 'email' ? 'Email' :
                       profile.preferences.communicationMethod === 'sms' ? 'SMS' : 'Ambos'}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Boletines">
                    <Tag color={profile.preferences.receiveNewsletters ? 'green' : 'red'}>
                      {profile.preferences.receiveNewsletters ? 'Activado' : 'Desactivado'}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Recordatorios">
                    <Tag color={profile.preferences.receiveReminders ? 'green' : 'red'}>
                      {profile.preferences.receiveReminders ? 'Activado' : 'Desactivado'}
                    </Tag>
                  </Descriptions.Item>
                </Descriptions>
              ) : (
                <Alert
                  message="Sin preferencias configuradas"
                  description="Configura tus preferencias de comunicación en la página de configuración."
                  type="info"
                  showIcon
                />
              )}
            </SectionCard>
          </Col>
        </Row>

      {/* Edit Profile Modal */}
      <Modal
        title="Editar Perfil Familiar"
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
    </Page>
  );
};

export default FamilyProfilePage;
