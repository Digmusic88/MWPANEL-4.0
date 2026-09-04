import React, { useState, useEffect } from 'react';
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
  Button,
  Modal,
  Form,
  Input,
  DatePicker,
  message,
} from 'antd';
import ProfilePhotoUploader from '../../components/profile/ProfilePhotoUploader';
import {
  UserOutlined,
  MailOutlined,
  PhoneOutlined,
  BookOutlined,
  TeamOutlined,
  CalendarOutlined,
  HomeOutlined,
  IdcardOutlined,
  EditOutlined,
} from '@ant-design/icons';
import apiClient from '@services/apiClient';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import SafeBadge from '@components/common/SafeBadge';
import { Page, PageHeader, StatCard, SectionCard } from '@/components/ui';
import PersonalWeeklySchedule from '@/components/schedule/PersonalWeeklySchedule';

const { Title, Text } = Typography;

const formatWeeklyHours = (hours: number) => {
  const minutes = Math.round((Number(hours) || 0) * 60);
  const wholeHours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  if (!wholeHours) return `${remaining} min`;
  return remaining ? `${wholeHours} h ${remaining} min` : `${wholeHours} h`;
};

interface TeacherProfile {
  id: string;
  employeeNumber: string;
  department?: string;
  user: {
    id: string;
    email: string;
    isActive: boolean;
    createdAt: string;
    profile: {
      firstName: string;
      lastName: string;
      avatarUrl?: string;
      dateOfBirth?: string;
      documentNumber?: string;
      phone?: string;
      address?: string;
    };
  };
  subjectAssignments?: Array<{
    id: string;
    subject: {
      id: string;
      name: string;
      code: string;
    };
    classGroup: {
      id: string;
      name: string;
    };
  }>;
}

interface TeacherStats {
  totalStudents: number;
  totalSubjects: number;
  totalClasses: number;
  weeklyHours: number;
}

interface Schedule {
  id: string;
  dayOfWeek: number;
  startTime?: string;
  endTime?: string;
  timeSlot?: { startTime?: string; endTime?: string };
  subjectAssignment: {
    id: string;
    subject: { id: string; name: string; code?: string; color?: string };
    classGroup?: { name?: string };
  };
  classroom?: { name?: string };
}

interface ScheduleSessionResponse {
  id: string;
  dayOfWeek: number | string;
  startTime?: string;
  endTime?: string;
  timeSlot?: { startTime?: string; endTime?: string };
  subjectAssignment?: {
    id?: string;
    subject?: { id?: string; name: string; code: string; color?: string };
    classGroup?: { name: string };
  };
  classroom?: { name: string };
}

const TeacherProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [stats, setStats] = useState<TeacherStats | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editForm] = Form.useForm();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const [response, scheduleResponse] = await Promise.all([
        apiClient.get('/teachers/me'),
        apiClient
          .get<ScheduleSessionResponse[]>('/schedules/teacher/current')
          .catch(() => ({ data: [] as ScheduleSessionResponse[] })),
      ]);
      setProfile(response.data);
      
      // Si el endpoint incluye estadísticas, usarlas
      if (response.data.statistics) {
        setStats(response.data.statistics);
      } else {
        // No hay estadísticas - mostrar datos vacíos o reales
        setStats({
          totalStudents: 0,
          totalSubjects: 0,
          totalClasses: 0,
          weeklyHours: 0,
        });
      }
      
      setSchedules((scheduleResponse.data || []).flatMap((session): Schedule[] => {
        const subject = session.subjectAssignment?.subject;
        const classGroup = session.subjectAssignment?.classGroup;
        if (!subject?.id || !session.subjectAssignment?.id || !classGroup) return [];
        return [{
          id: session.id,
          dayOfWeek: Number(session.dayOfWeek),
          startTime: session.startTime,
          endTime: session.endTime,
          timeSlot: session.timeSlot,
          subjectAssignment: {
            id: session.subjectAssignment.id,
            subject: { ...subject, id: subject.id },
            classGroup,
          },
          classroom: session.classroom,
        }];
      }));
      
      setLoading(false);
    } catch (error: any) {
      console.error('Error fetching teacher profile:', error);
      setProfile(null);
      setSchedules([]);
      setLoading(false);
    }
  };

  const getUniqueSubjects = () => {
    if (!profile?.subjectAssignments) return [];
    const subjects = profile.subjectAssignments.map(sa => sa.subject);
    return subjects.filter((subject, index, self) => 
      index === self.findIndex(s => s.id === subject.id)
    );
  };

  const getUniqueClassGroups = () => {
    if (!profile?.subjectAssignments) return [];
    const groups = profile.subjectAssignments.map(sa => sa.classGroup);
    return groups.filter((group, index, self) => 
      index === self.findIndex(g => g.id === group.id)
    );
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
        const response = await apiClient.get('/teachers/me');
        if (response.data) {
          setProfile(response.data);
        }
      } catch (fetchError) {
        console.warn('Could not re-fetch from teachers/me, trying auth/me:', fetchError);
        // Try auth/me as fallback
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
                  dateOfBirth: userData.profile.dateOfBirth,
                  documentNumber: userData.profile.documentNumber,
                  phone: userData.profile.phone,
                  address: userData.profile.address,
                }
              }
            });
          }
        } catch (authError) {
          console.warn('Could not re-fetch from auth/me either, using local update:', authError);
          // Final fallback: Update local state manually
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

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <Spin size="large">
          <div style={{ textAlign: 'center', marginTop: 20 }}>
            Cargando perfil del profesor...
          </div>
        </Spin>
      </div>
    );
  }

  if (!profile) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <Text>Error al cargar el perfil del profesor</Text>
      </div>
    );
  }

  return (
    <Page maxWidth={1200}>
      <PageHeader title="Mi Perfil" subtitle="Información personal y profesional" />
      <div className="teacher-profile-page">
        <Row gutter={[16, 16]}>
          {/* Profile Header */}
          <Col span={24}>
            <SectionCard>
              <Space size="large" wrap align="start">
                <ProfilePhotoUploader
                  currentPhotoUrl={profile.user.profile.avatarUrl}
                  size={100}
                  showUploadButton={true}
                  showPreviewButton={true}
                  onPhotoUpdated={(newPhotoUrl) => {
                    // Update local state to reflect the new photo
                    setProfile(prev => ({
                      ...prev,
                      user: {
                        ...prev.user,
                        profile: {
                          ...prev.user.profile,
                          avatarUrl: newPhotoUrl
                        }
                      }
                    }));
                  }}
                />
                <div>
                  <Title level={2} style={{ margin: 0 }}>
                    {profile.user.profile.firstName} {profile.user.profile.lastName}
                  </Title>
                  <Text type="secondary" style={{ fontSize: '16px' }}>
                    Profesor {profile.department && `- ${profile.department}`}
                  </Text>
                  <br />
                  <Tag color="green" style={{ marginTop: 8 }}>
                    <IdcardOutlined /> {profile.employeeNumber}
                  </Tag>
                  <Tag color={profile.user.isActive ? 'blue' : 'red'}>
                    {profile.user.isActive ? 'Activo' : 'Inactivo'}
                  </Tag>
                  <Tag color="orange">
                    {getUniqueSubjects().length} Asignatura{getUniqueSubjects().length !== 1 ? 's' : ''}
                  </Tag>
                  <Tag color="cyan">
                    {getUniqueClassGroups().length} Grupo{getUniqueClassGroups().length !== 1 ? 's' : ''}
                  </Tag>
                </div>
              </Space>
            </SectionCard>
          </Col>

          {/* Teaching Statistics */}
          {stats && (
            <Col span={24}>
              <SectionCard title="Estadísticas de Enseñanza">
                <Row gutter={16}>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      title="Total Estudiantes"
                      value={stats.totalStudents}
                      icon={<TeamOutlined />}
                      tone="blue"
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      title="Asignaturas"
                      value={stats.totalSubjects}
                      icon={<BookOutlined />}
                      tone="green"
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      title="Grupos docentes"
                      value={stats.totalClasses}
                      icon={<TeamOutlined />}
                      tone="green"
                    />
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <StatCard
                      title="Horas Semanales"
                      value={formatWeeklyHours(stats.weeklyHours)}
                      icon={<CalendarOutlined />}
                      tone="amber"
                    />
                  </Col>
                </Row>
              </SectionCard>
            </Col>
          )}

          {/* Personal Information */}
          <Col xs={24} lg={12}>
            <SectionCard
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
                  {profile.user.profile.firstName} {profile.user.profile.lastName}
                </Descriptions.Item>
                <Descriptions.Item label="Número de Empleado">
                  {profile.employeeNumber}
                </Descriptions.Item>
                <Descriptions.Item label="Departamento">
                  {profile.department || 'No especificado'}
                </Descriptions.Item>
                <Descriptions.Item label="Documento de Identidad">
                  {profile.user.profile.documentNumber || 'No especificado'}
                </Descriptions.Item>
                <Descriptions.Item label="Fecha de Nacimiento">
                  {profile.user.profile.dateOfBirth
                    ? dayjs(profile.user.profile.dateOfBirth).format('DD/MM/YYYY')
                    : 'No especificada'
                  }
                </Descriptions.Item>
              </Descriptions>
            </SectionCard>
          </Col>

          {/* Contact Information */}
          <Col xs={24} lg={12}>
            <SectionCard title="Información de Contacto">
              <Descriptions column={1} size="small">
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

          {/* Subject Assignments */}
          <Col xs={24} lg={12}>
            <SectionCard title="Asignaturas Asignadas" extra={<SafeBadge count={getUniqueSubjects().length} />}>
              <List
                size="small"
                dataSource={getUniqueSubjects()}
                renderItem={(subject) => (
                  <List.Item>
                    <List.Item.Meta
                      avatar={<Avatar icon={<BookOutlined />} style={{ backgroundColor: '#1890ff' }} />}
                      title={subject.name}
                      description={`Código: ${subject.code}`}
                    />
                  </List.Item>
                )}
                locale={{ emptyText: 'No hay asignaturas asignadas' }}
              />
            </SectionCard>
          </Col>

          {/* Class Groups */}
          <Col xs={24} lg={12}>
            <SectionCard title="Grupos de Clase" extra={<SafeBadge count={getUniqueClassGroups().length} />}>
              <List
                size="small"
                dataSource={getUniqueClassGroups()}
                renderItem={(group) => (
                  <List.Item>
                    <List.Item.Meta
                      avatar={<Avatar icon={<TeamOutlined />} style={{ backgroundColor: '#52c41a' }} />}
                      title={group.name}
                      description={`Estudiantes en este grupo`}
                    />
                  </List.Item>
                )}
                locale={{ emptyText: 'No hay grupos asignados' }}
              />
            </SectionCard>
          </Col>

          {/* Weekly Schedule */}
          <Col span={24}>
            <SectionCard title="Horario semanal activo" extra={<SafeBadge count={schedules.length} />}>
              <PersonalWeeklySchedule
                sessions={schedules}
                getLabel={(schedule) => [
                  schedule.subjectAssignment.subject.name,
                  schedule.subjectAssignment.classGroup?.name,
                ].filter(Boolean).join(' · ')}
                onSelect={() => navigate('/teacher/schedule')}
                emptyLabel="No hay clases programadas en el curso activo"
              />
            </SectionCard>
          </Col>
        </Row>
      </div>

      {/* Edit Profile Modal */}
      <Modal
        title="Editar Perfil"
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
    </Page>
  );
};

export default TeacherProfilePage;
