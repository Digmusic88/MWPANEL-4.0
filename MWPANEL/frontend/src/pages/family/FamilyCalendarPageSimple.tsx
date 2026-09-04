import React, { useState, useEffect } from 'react';
import {
  Row,
  Col,
  Typography,
  List,
  Avatar,
  Badge,
  Tag,
  Space,
  Progress,
} from 'antd';
import {
  CalendarOutlined,
  BookOutlined,
  ClockCircleOutlined,
  UserOutlined,
  BellOutlined,
  HomeOutlined,
} from '@ant-design/icons';
import apiClient from '@services/apiClient';
import dayjs from 'dayjs';
import { familyMeetingsService, meetingsService } from '../../services/meetingsService';
import { MeetingBooking, BookingStatus } from '../../types/meetings';
import { Page, PageHeader, StatCard, SectionCard } from '@/components/ui';
import CalendarWidget from '@/components/calendar/CalendarWidget';

const { Text } = Typography;

interface Student {
  id: string;
  firstName: string;
  lastName: string;
  classGroup: string;
  academicYear: string;
  averageGrade?: number | null; // media canónica base 100 (de /families/dashboard/my-family)
}

interface FamilyEvent {
  id: string;
  title: string;
  date?: string;
  startDate?: string;
  type: string;
  studentName?: string;
  description?: string;
  requiresResponse?: boolean;
  hasResponded?: boolean;
}

interface StudentAssignment {
  studentId: string;
  studentName: string;
  assignments: Array<{
    id: string;
    title: string;
    subject: string;
    dueDate: string;
    status: 'pending' | 'submitted' | 'graded' | 'late';
    grade?: number;
    maxPoints?: number;
  }>;
}

interface FamilyNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error';
  studentName?: string;
  date: string;
  isRead: boolean;
}

const FamilyCalendarPageSimple: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [familyEvents, setFamilyEvents] = useState<FamilyEvent[]>([]);
  const [studentAssignments, setStudentAssignments] = useState<StudentAssignment[]>([]);
  const [notifications, setNotifications] = useState<FamilyNotification[]>([]);
  const [meetings, setMeetings] = useState<MeetingBooking[]>([]);

  useEffect(() => {
    fetchFamilyData();
  }, []);

  const fetchFamilyData = async () => {
    try {
      setLoading(true);
      
      const requests = [
        apiClient.get('/families/dashboard/my-family').catch(() => ({ data: { students: [] } })),
        apiClient.get('/calendar').catch(() => ({ data: [] })),
        apiClient.get('/tasks/family/tasks?limit=50').catch(() => ({ data: { tasks: [] } })),
        apiClient.get('/families/alerts').catch(() => ({ data: { alerts: [] } })),
        familyMeetingsService.getMyBookings().catch(() => ({ bookings: [] })),
      ];

      const [studentsResponse, eventsResponse, tasksResponse, notificationsResponse, meetingsResponse] = await Promise.all(requests);

      const mappedStudents = (studentsResponse.data?.students || []).map((student: any) => ({
        id: student.id,
        firstName: student.user?.profile?.firstName || '',
        lastName: student.user?.profile?.lastName || '',
        classGroup: student.classGroups?.[0]?.name || 'Sin grupo',
        academicYear: new Date().getFullYear().toString(),
        averageGrade: student.stats?.averageGrade ?? null,
      }));

      const mappedAssignments = mappedStudents.map((student: any) => ({
        studentId: student.id,
        studentName: `${student.firstName} ${student.lastName}`,
        assignments: (tasksResponse.data?.tasks || [])
          .filter((task: any) => task.submissions?.some((s: any) => s.student?.id === student.id))
          .map((task: any) => ({
            id: task.id,
            title: task.title,
            subject: task.subjectAssignment?.subject?.name || '',
            dueDate: task.dueDate,
            status: task.submissions?.find((s: any) => s.student?.id === student.id)?.status || 'pending',
            grade: task.submissions?.find((s: any) => s.student?.id === student.id)?.finalGrade,
            maxPoints: task.maxPoints,
          })),
      }));

      const mappedNotifications = (notificationsResponse.data?.alerts || []).map((alert: any) => ({
        id: alert.id,
        title: alert.title,
        message: alert.description,
        type: alert.priority === 'critical' ? 'error' : alert.priority === 'high' ? 'warning' : 'info',
        studentName: alert.student?.firstName + ' ' + alert.student?.lastName,
        date: alert.createdAt,
        isRead: alert.isViewed,
      }));

      setStudents(mappedStudents);
      setFamilyEvents(eventsResponse.data || []);
      setStudentAssignments(mappedAssignments);
      setNotifications(mappedNotifications);
      setMeetings(meetingsResponse.bookings || []);
    } catch (error: any) {
      console.error('Error fetching family data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Funciones helper simples
  const getUnreadNotifications = () => {
    return notifications.filter(notif => !notif.isRead);
  };

  const getStudentProgress = (studentId: string) => {
    const studentData = studentAssignments.find(sa => sa.studentId === studentId);
    if (!studentData || studentData.assignments.length === 0) return 0;
    
    const completed = studentData.assignments.filter(a => a.status === 'submitted' || a.status === 'graded').length;
    return Math.round((completed / studentData.assignments.length) * 100);
  };

  const getStudentAverage = (studentId: string) => {
    // Media canónica base 100 (misma fuente que MyChildren/FamilyDashboard),
    // en vez de recalcular desde /tasks (que daba 0 si las tareas no traían nota).
    const student = students.find(s => s.id === studentId);
    const avg = student?.averageGrade;
    if (avg === null || avg === undefined) return 0;
    return Math.round(avg * 10) / 10;
  };

  const getPendingTasksCount = () => {
    return studentAssignments.reduce((total, sa) => 
      total + sa.assignments.filter(a => a.status === 'pending' || a.status === 'late').length, 0
    );
  };

  const getUpcomingEventsCount = () => {
    const now = dayjs();
    return familyEvents.filter(event => {
      const eventDate = event.startDate || event.date;
      return Boolean(eventDate) && dayjs(eventDate).isAfter(now) && dayjs(eventDate).diff(now, 'days') <= 7;
    }).length;
  };

  return (
    <Page>
      <PageHeader
        title="Calendario Familiar"
        subtitle="Mantente informado sobre las actividades y progreso académico de tus hijos"
        icon={<HomeOutlined />}
      />

      {/* Quick Stats */}
      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={24} sm={6}>
          <StatCard
            title="Tareas Pendientes"
            value={getPendingTasksCount()}
            icon={<BookOutlined />}
            tone="amber"
          />
        </Col>
        <Col xs={24} sm={6}>
          <StatCard
            title="Próximos Eventos"
            value={getUpcomingEventsCount()}
            icon={<ClockCircleOutlined />}
            tone="blue"
          />
        </Col>
        <Col xs={24} sm={6}>
          <StatCard
            title="Notificaciones"
            value={getUnreadNotifications().length}
            icon={<BellOutlined />}
            tone="red"
          />
        </Col>
        <Col xs={24} sm={6}>
          <StatCard
            title="Mis Hijos"
            value={students.length}
            icon={<UserOutlined />}
            tone="green"
          />
        </Col>
      </Row>

      {/* Main Calendar - Full Width */}
      <Row gutter={[24, 24]} className="mb-6">
        <Col xs={24} lg={16}>
          <CalendarWidget userRole="family" height={560} showEventList maxEvents={6} />
        </Col>

        <Col xs={24} lg={8}>
          <SectionCard
            title="Próximas Reuniones"
            icon={<CalendarOutlined />}
            extra={meetings.length > 0 && <Tag color="blue">{meetings.length} reunión(es)</Tag>}
          >
            {meetings.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '18px 12px' }}>
                <CalendarOutlined style={{ fontSize: '30px', color: '#c8d2cd' }} />
                <div style={{ marginTop: '8px' }}>
                  <Text type="secondary">No tienes reuniones programadas</Text>
                </div>
              </div>
            ) : (
              <List
                size="small"
                dataSource={meetings
                  .filter(m => dayjs(m.slot.startDatetime).isAfter(dayjs()))
                  .sort((a, b) => dayjs(a.slot.startDatetime).diff(dayjs(b.slot.startDatetime)))
                  .slice(0, 5)
                }
                renderItem={(meeting) => {
                  const teacherName = meeting.slot.teacher.user.profile
                    ? `${meeting.slot.teacher.user.profile.firstName} ${meeting.slot.teacher.user.profile.lastName}`
                    : 'Profesor'; // RGPD: no mostrar email del profesor
                  
                  const statusConfig = {
                    [BookingStatus.CONFIRMED]: { color: 'success', text: 'Confirmada' },
                    [BookingStatus.CANCELLED]: { color: 'default', text: 'Cancelada' },
                    [BookingStatus.PENDING]: { color: 'processing', text: 'Pendiente' },
                  };

                  return (
                    <List.Item>
                      <List.Item.Meta
                        avatar={<UserOutlined style={{ color: '#1890ff' }} />}
                        title={teacherName}
                        description={
                          <Space direction="vertical" size={0}>
                            <Text style={{ fontSize: '12px' }}>
                              {meetingsService.formatDateTime(meeting.slot.startDatetime)}
                            </Text>
                            <Tag size="small" color={statusConfig[meeting.status].color}>
                              {statusConfig[meeting.status].text}
                            </Tag>
                          </Space>
                        }
                      />
                    </List.Item>
                  );
                }}
              />
            )}
          </SectionCard>
        </Col>
      </Row>

      {/* Widgets en 3 columnas abajo */}
      <Row gutter={[24, 24]}>
        <Col xs={24} lg={8}>
          <SectionCard title="Progreso de Estudiantes" size="small">
            <List
              size="small"
              dataSource={students}
              renderItem={(student) => (
                <List.Item>
                  <List.Item.Meta
                    avatar={<Avatar icon={<UserOutlined />} />}
                    title={`${student.firstName} ${student.lastName}`}
                    description={
                      <Space direction="vertical" size={0}>
                        <Progress
                          percent={getStudentProgress(student.id)}
                          size="small"
                          format={(percent) => `${percent}%`}
                        />
                        <Text style={{ fontSize: '12px' }}>
                          Promedio: {getStudentAverage(student.id)}/100
                        </Text>
                      </Space>
                    }
                  />
                </List.Item>
              )}
            />
          </SectionCard>
        </Col>

        <Col xs={24} lg={8}>
          <SectionCard
            title="Notificaciones"
            size="small"
            extra={<Badge count={getUnreadNotifications().length} />}
          >
            <List
              size="small"
              dataSource={notifications.slice(0, 5)}
              renderItem={(notification) => (
                <List.Item>
                  <List.Item.Meta
                    avatar={
                      <Avatar 
                        icon={<BellOutlined />} 
                        style={{ 
                          backgroundColor: notification.isRead ? '#d9d9d9' : '#1890ff'
                        }}
                      />
                    }
                    title={notification.title}
                    description={
                      <Space direction="vertical" size={0}>
                        {notification.studentName && (
                          <Tag size="small">{notification.studentName}</Tag>
                        )}
                        <Text type="secondary" style={{ fontSize: '12px' }}>
                          {notification.message}
                        </Text>
                      </Space>
                    }
                  />
                </List.Item>
              )}
              locale={{ emptyText: 'No hay notificaciones' }}
            />
          </SectionCard>
        </Col>

        <Col xs={24} lg={8}>
          <SectionCard title="Resumen de Actividades" size="small">
            <Space direction="vertical" style={{ width: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <Text>Total estudiantes:</Text>
                <Tag color="green">{students.length}</Tag>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <Text>Tareas pendientes:</Text>
                <Tag color="orange">{getPendingTasksCount()}</Tag>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <Text>Próximos eventos:</Text>
                <Tag color="blue">{getUpcomingEventsCount()}</Tag>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <Text>Notificaciones:</Text>
                <Tag color="red">{getUnreadNotifications().length}</Tag>
              </div>
            </Space>
          </SectionCard>
        </Col>
      </Row>
    </Page>
  );
};

export default FamilyCalendarPageSimple;
