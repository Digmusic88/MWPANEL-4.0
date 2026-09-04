import React, { useState, useEffect, useCallback } from 'react';
import {
  Row,
  Col,
  Button,
  Space,
  Typography,
  Tag,
  Select,
  DatePicker,
  message,
  List,
  Avatar,
  Badge,
  Tabs,
  Alert,
  Modal,
  Form,
  Input,
  Drawer,
} from 'antd';
import {
  CalendarOutlined,
  PlusOutlined,
  BookOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import CalendarPage from '../shared/CalendarPage';
import { useResponsive } from '../../hooks/useResponsive';
import apiClient from '@services/apiClient';
import dayjs from 'dayjs';
import { Page, PageHeader, StatCard, DataTable, SectionCard } from '@/components/ui';

const { Text } = Typography;
const { Option } = Select;
const { TabPane } = Tabs;

interface TeacherSchedule {
  id: string;
  subject: string;
  classGroup: string;
  timeSlot: string;
  dayOfWeek: string;
  classroom: string | { id?: string; name?: string; code?: string } | null;
}

interface TaskDeadline {
  id: string;
  title: string;
  dueDate: string;
  subject: string;
  classGroup: string;
  submissionCount: number;
  totalStudents: number;
  status: 'upcoming' | 'due_today' | 'overdue';
}

interface ClassEvent {
  id: string;
  title: string;
  date: string;
  type: string;
  subject: string;
  classGroup: string;
  description?: string;
}

interface TeacherClassGroupOption {
  id: string;
  name: string;
}

const DAY_NAMES: Record<number, string> = {
  0: 'Domingo',
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
};

const TeacherCalendarPage: React.FC = () => {
  const navigate = useNavigate();
  const { isMobile, isTablet } = useResponsive();

  // Safe Navigation: Protección condicional para evitar errores de navegación
  const safeNavigate = useCallback((path: string, options?: any) => {
    if (navigate && typeof navigate === "function") {
      try {
        navigate(path, options);
      } catch (error) {
        console.warn("Navigation error:", error, "Path:", path);
      }
    } else {
      console.warn("Navigate function not available:", path);
    }
  }, [navigate]);
  const [loading, setLoading] = useState(false);
  const [teacherSchedule, setTeacherSchedule] = useState<TeacherSchedule[]>([]);
  const [taskDeadlines, setTaskDeadlines] = useState<TaskDeadline[]>([]);
  const [classEvents, setClassEvents] = useState<ClassEvent[]>([]);
  const [quickEventModalVisible, setQuickEventModalVisible] = useState(false);
  const [teacherClassGroups, setTeacherClassGroups] = useState<TeacherClassGroupOption[]>([]);
  const [form] = Form.useForm();

  const readableName = (value: unknown, fallback = 'Sin aula') => {
    if (typeof value === 'string') return value || fallback;
    if (value && typeof value === 'object') {
      const named = value as { name?: string; label?: string; code?: string };
      return named.name || named.label || named.code || fallback;
    }
    return fallback;
  };

  const normalizeSchedule = (records: any[]): TeacherSchedule[] =>
    records.map(record => {
      const assignment = record.subjectAssignment || {};
      const slot = record.timeSlot;
      const timeSlot = typeof slot === 'string'
        ? slot
        : slot?.name ||
          [slot?.startTime || record.startTime, slot?.endTime || record.endTime]
            .filter(Boolean)
            .join(' – ') ||
          'Sin hora';

      return {
        id: record.id,
        subject: readableName(record.subject || assignment.subject, 'Sin asignatura'),
        classGroup: readableName(record.classGroup || assignment.classGroup, 'Sin grupo'),
        timeSlot,
        dayOfWeek:
          typeof record.dayOfWeek === 'number'
            ? DAY_NAMES[record.dayOfWeek] || `Día ${record.dayOfWeek}`
            : readableName(record.dayOfWeek, 'Sin día'),
        classroom: record.classroom,
      };
    });

  const todayName = DAY_NAMES[dayjs().day()];

  useEffect(() => {
    fetchTeacherData();
    fetchTeacherClassGroups();
  }, []);

  const fetchTeacherClassGroups = async () => {
    try {
      const response = await apiClient.get('/class-groups/my-classes');
      setTeacherClassGroups(response.data || []);
    } catch (error) {
      console.warn('Error loading teacher class groups:', error);
      setTeacherClassGroups([]);
    }
  };

  const fetchTeacherData = async () => {
    try {
      setLoading(true);
      
      // Use Promise.allSettled to handle individual failures gracefully
      const [scheduleResult, deadlinesResult, eventsResult] = await Promise.allSettled([
        apiClient.get('/schedules/teacher/current'),
        apiClient.get('/tasks/teacher/upcoming-deadlines'),
        apiClient.get('/calendar/teacher/class-events'),
      ]);

      // Handle schedule data
      if (scheduleResult.status === 'fulfilled') {
        setTeacherSchedule(normalizeSchedule(scheduleResult.value.data || []));
      } else {
        console.warn('Error loading schedule:', scheduleResult.reason);
        setTeacherSchedule([]);
      }

      // Handle deadlines data
      if (deadlinesResult.status === 'fulfilled') {
        setTaskDeadlines(deadlinesResult.value.data || []);
      } else {
        console.warn('Error loading deadlines:', deadlinesResult.reason);
        setTaskDeadlines([]);
      }

      // Handle events data
      if (eventsResult.status === 'fulfilled') {
        setClassEvents(eventsResult.value.data || []);
      } else {
        console.warn('Error loading events:', eventsResult.reason);
        setClassEvents([]);
      }

    } catch (error: any) {
      console.error('Error fetching teacher data:', error);
      message.error('Error al cargar datos del profesor');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickEvent = async (values: any) => {
    try {
      const { classGroupId, date, ...rest } = values;
      await apiClient.post('/calendar', {
        ...rest,
        startDate: date.toISOString(),
        endDate: date.add(1, 'hour').toISOString(),
        type: 'activity',
        visibility: 'class_specific',
        ...(classGroupId ? { classGroupIds: [classGroupId] } : {}),
      });
      
      message.success('Evento rápido creado exitosamente');
      setQuickEventModalVisible(false);
      form.resetFields();
    } catch (error: any) {
      console.error('Error creating quick event:', error);
      message.error('Error al crear el evento');
    }
  };

  // Columnas para móvil - vista compacta
  const mobileScheduleColumns = [
    {
      title: 'Sesión',
      key: 'mobile',
      render: (_: any, record: TeacherSchedule) => (
        <div className="py-1">
          <div className="flex items-center justify-between mb-1">
            <Tag color="blue" className="text-xs m-0">{record.dayOfWeek}</Tag>
            <span className="text-xs text-gray-500">{record.timeSlot}</span>
          </div>
          <div className="font-medium text-sm text-blue-700">{record.subject}</div>
          <div className="text-xs text-gray-500">
            {readableName(record.classGroup, 'Sin grupo')} • {readableName(record.classroom)}
          </div>
        </div>
      ),
    },
  ];

  // Columnas para desktop
  const desktopScheduleColumns = [
    {
      title: 'Hora',
      dataIndex: 'timeSlot',
      key: 'timeSlot',
    },
    {
      title: 'Asignatura',
      dataIndex: 'subject',
      key: 'subject',
      render: (subject: string) => (
        <Tag color="blue">{subject}</Tag>
      ),
    },
    {
      title: 'Grupo',
      dataIndex: 'classGroup',
      key: 'classGroup',
    },
    {
      title: 'Aula',
      dataIndex: 'classroom',
      key: 'classroom',
      render: (classroom: TeacherSchedule['classroom']) => readableName(classroom),
    },
    {
      title: 'Día',
      dataIndex: 'dayOfWeek',
      key: 'dayOfWeek',
    },
  ];

  const scheduleColumns = isMobile ? mobileScheduleColumns : desktopScheduleColumns;

  const getDeadlineStatus = (deadline: TaskDeadline) => {
    switch (deadline.status) {
      case 'due_today':
        return { color: 'orange', icon: <ClockCircleOutlined /> };
      case 'overdue':
        return { color: 'red', icon: <ExclamationCircleOutlined /> };
      default:
        return { color: 'blue', icon: <CheckCircleOutlined /> };
    }
  };

  const getCompletionRate = (deadline: TaskDeadline) => {
    return Math.round((deadline.submissionCount / deadline.totalStudents) * 100);
  };

  return (
    <Page>
      <PageHeader
        icon={<CalendarOutlined />}
        title={isMobile ? 'Calendario' : 'Mi Calendario de Clases'}
        subtitle={isMobile ? 'Horario y eventos' : 'Gestiona tu horario, eventos y fechas importantes'}
      />

      {/* Quick Stats */}
      <Row gutter={[isMobile ? 8 : 16, isMobile ? 8 : 16]} className={isMobile ? 'mb-3' : 'mb-6'}>
        <Col xs={8} sm={8}>
          <StatCard
            title={isMobile ? 'Hoy' : 'Clases Hoy'}
            value={teacherSchedule.filter(s => s.dayOfWeek === todayName).length}
            icon={<BookOutlined />}
            tone="blue"
          />
        </Col>
        <Col xs={8} sm={8}>
          <StatCard
            title={isMobile ? 'Vencer' : 'Tareas por Vencer'}
            value={taskDeadlines.filter(d => d.status === 'upcoming').length}
            icon={<ClockCircleOutlined />}
            tone="amber"
          />
        </Col>
        <Col xs={8} sm={8}>
          <StatCard
            title={isMobile ? 'Semana' : 'Eventos Esta Semana'}
            value={classEvents.filter(e => dayjs(e.date).isSame(dayjs(), 'week')).length}
            icon={<CalendarOutlined />}
            tone="green"
          />
        </Col>
      </Row>

      {/* Main Calendar - Full Width */}
      <Row gutter={[isMobile ? 8 : 24, isMobile ? 8 : 24]}>
        <Col span={24}>
          <SectionCard
            icon={<CalendarOutlined />}
            title={isMobile ? 'Calendario' : 'Calendario de Eventos'}
            size={isMobile ? 'small' : 'default'}
            bodyStyle={{ padding: isMobile ? '8px' : '24px' }}
          >
            <CalendarPage />
          </SectionCard>
        </Col>
      </Row>

      {/* Events and Actions - Below Calendar */}
      <Row gutter={[isMobile ? 8 : 16, isMobile ? 8 : 16]} className={isMobile ? 'mt-3' : 'mt-6'}>
        {/* Today's Schedule */}
        <Col xs={24} sm={12} lg={6}>
          <SectionCard
            title={isMobile ? 'Hoy' : 'Horario de Hoy'}
            size="small"
            extra={<Badge count={teacherSchedule.filter(s => s.dayOfWeek === todayName).length} />}
            bodyStyle={{ padding: isMobile ? '8px' : '12px' }}
          >
            <List
              size="small"
              dataSource={teacherSchedule.filter(s => s.dayOfWeek === todayName).slice(0, isMobile ? 3 : 5)}
              renderItem={(item) => (
                <List.Item style={{ padding: isMobile ? '6px 0' : '8px 0' }}>
                  <List.Item.Meta
                    avatar={<Avatar icon={<BookOutlined />} size={isMobile ? 24 : 'small'} />}
                    title={<Text style={{ fontSize: isMobile ? '12px' : '13px' }}>{item.subject}</Text>}
                    description={
                      <div style={{ fontSize: isMobile ? '10px' : '11px' }} className="text-gray-500">
                        {item.timeSlot} • {item.classGroup}
                      </div>
                    }
                  />
                </List.Item>
              )}
              locale={{ emptyText: <span style={{ fontSize: isMobile ? '11px' : '12px' }}>Sin clases hoy</span> }}
            />
          </SectionCard>
        </Col>

        {/* Task Deadlines */}
        <Col xs={24} sm={12} lg={6}>
          <SectionCard
            title={isMobile ? 'Vencimientos' : 'Fechas Límite de Tareas'}
            size="small"
            bodyStyle={{ padding: isMobile ? '8px' : '12px' }}
          >
            <List
              size="small"
              dataSource={taskDeadlines.slice(0, isMobile ? 3 : 5)}
              renderItem={(deadline) => {
                const status = getDeadlineStatus(deadline);
                const completionRate = getCompletionRate(deadline);

                return (
                  <List.Item style={{ padding: isMobile ? '6px 0' : '8px 0' }}>
                    <List.Item.Meta
                      avatar={
                        <Avatar
                          icon={status.icon}
                          style={{ backgroundColor: status.color }}
                          size={isMobile ? 24 : 'small'}
                        />
                      }
                      title={
                        <Text style={{ fontSize: isMobile ? '12px' : '13px' }} ellipsis>
                          {deadline.title}
                        </Text>
                      }
                      description={
                        <div style={{ fontSize: isMobile ? '10px' : '11px' }} className="text-gray-500">
                          {dayjs(deadline.dueDate).format('DD/MM')} • {completionRate}%
                        </div>
                      }
                    />
                  </List.Item>
                );
              }}
              locale={{ emptyText: <span style={{ fontSize: isMobile ? '11px' : '12px' }}>Sin vencimientos</span> }}
            />
          </SectionCard>
        </Col>

        {/* Upcoming Class Events */}
        <Col xs={24} sm={12} lg={6}>
          <SectionCard
            title={isMobile ? 'Eventos' : 'Próximos Eventos de Clase'}
            size="small"
            bodyStyle={{ padding: isMobile ? '8px' : '12px' }}
          >
            <List
              size="small"
              dataSource={classEvents
                .filter(event => dayjs(event.date).isAfter(dayjs()))
                .slice(0, isMobile ? 3 : 5)
              }
              renderItem={(event) => (
                <List.Item style={{ padding: isMobile ? '6px 0' : '8px 0' }}>
                  <List.Item.Meta
                    avatar={<Avatar icon={<CalendarOutlined />} size={isMobile ? 24 : 'small'} />}
                    title={
                      <Text style={{ fontSize: isMobile ? '12px' : '13px' }} ellipsis>
                        {event.title}
                      </Text>
                    }
                    description={
                      <div className="flex items-center gap-1 flex-wrap">
                        <span style={{ fontSize: isMobile ? '10px' : '11px' }} className="text-gray-500">
                          {dayjs(event.date).format('DD/MM')}
                        </span>
                        <Tag style={{ fontSize: isMobile ? '9px' : '10px', margin: 0, padding: '0 4px' }}>
                          {event.type}
                        </Tag>
                      </div>
                    }
                  />
                </List.Item>
              )}
              locale={{ emptyText: <span style={{ fontSize: isMobile ? '11px' : '12px' }}>Sin eventos</span> }}
            />
          </SectionCard>
        </Col>

        {/* Quick Actions */}
        <Col xs={24} sm={12} lg={6}>
          <SectionCard
            title={isMobile ? 'Acciones' : 'Acciones Rápidas'}
            size="small"
            bodyStyle={{ padding: isMobile ? '8px' : '12px' }}
          >
            {isMobile ? (
              /* Vista móvil: 2x2 grid */
              <div className="grid grid-cols-1 gap-2">
                <Button
                  size="small"
                  icon={<BookOutlined />}
                  onClick={() => safeNavigate('/teacher/tasks')}
                  className="text-xs"
                >
                  Tarea
                </Button>
              </div>
            ) : (
              /* Vista desktop: lista vertical */
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                <Button
                  block
                  size="small"
                  icon={<BookOutlined />}
                  onClick={() => safeNavigate('/teacher/tasks')}
                >
                  Nueva Tarea
                </Button>
              </Space>
            )}
          </SectionCard>
        </Col>
      </Row>

      {/* Weekly Schedule Tab */}
      <SectionCard
        icon={<CalendarOutlined />}
        title={isMobile ? 'Semanal' : 'Horario Semanal'}
        className={isMobile ? 'mt-3' : 'mt-6'}
        size={isMobile ? 'small' : 'default'}
        bodyStyle={{ padding: isMobile ? '8px' : '24px' }}
      >
        <DataTable
          dataSource={teacherSchedule}
          columns={scheduleColumns}
          rowKey="id"
          pagination={isMobile ? { pageSize: 5, simple: true } : false}
          size="small"
          scroll={isMobile ? undefined : { x: 600 }}
        />
      </SectionCard>

      {/* Quick Event - Drawer for mobile, Modal for desktop */}
      {isMobile ? (
        <Drawer
          title="Crear Evento"
          placement="bottom"
          height="85vh"
          open={quickEventModalVisible}
          onClose={() => {
            setQuickEventModalVisible(false);
            form.resetFields();
          }}
          styles={{ body: { padding: '12px', paddingBottom: '80px' } }}
          footer={
            <div className="flex gap-2 p-3 border-t bg-white">
              <Button
                block
                onClick={() => {
                  setQuickEventModalVisible(false);
                  form.resetFields();
                }}
              >
                Cancelar
              </Button>
              <Button block type="primary" onClick={() => form.submit()}>
                Crear
              </Button>
            </div>
          }
        >
          <Form
            form={form}
            layout="vertical"
            onFinish={handleQuickEvent}
            size="middle"
          >
            <Form.Item
              name="title"
              label={<span className="text-sm">Título</span>}
              rules={[{ required: true, message: 'Requerido' }]}
            >
              <Input placeholder="Ej: Reunión" />
            </Form.Item>

            <Form.Item
              name="date"
              label={<span className="text-sm">Fecha y Hora</span>}
              rules={[{ required: true, message: 'Requerido' }]}
            >
              <DatePicker
                showTime
                format="DD/MM/YYYY HH:mm"
                style={{ width: '100%' }}
                placeholder="Selecciona"
              />
            </Form.Item>

            <Form.Item
              name="description"
              label={<span className="text-sm">Descripción</span>}
            >
              <Input.TextArea rows={2} placeholder="Descripción" />
            </Form.Item>

            <Form.Item
              name="classGroupId"
              label={<span className="text-sm">Grupo</span>}
            >
              <Select placeholder="Opcional" allowClear>
                {teacherClassGroups.map(group => (
                  <Option key={group.id} value={group.id}>
                    {group.name}
                  </Option>
                ))}
              </Select>
            </Form.Item>
          </Form>
        </Drawer>
      ) : (
        <Modal
          title="Crear Evento Rápido"
          open={quickEventModalVisible}
          onCancel={() => {
            setQuickEventModalVisible(false);
            form.resetFields();
          }}
          footer={null}
          width={500}
        >
          <Form
            form={form}
            layout="vertical"
            onFinish={handleQuickEvent}
          >
            <Form.Item
              name="title"
              label="Título del Evento"
              rules={[{ required: true, message: 'El título es requerido' }]}
            >
              <Input placeholder="Ej: Reunión de departamento" />
            </Form.Item>

            <Form.Item
              name="date"
              label="Fecha y Hora"
              rules={[{ required: true, message: 'La fecha es requerida' }]}
            >
              <DatePicker
                showTime
                format="DD/MM/YYYY HH:mm"
                style={{ width: '100%' }}
                placeholder="Selecciona fecha y hora"
              />
            </Form.Item>

            <Form.Item
              name="description"
              label="Descripción (opcional)"
            >
              <Input.TextArea rows={3} placeholder="Descripción del evento" />
            </Form.Item>

            <Form.Item
              name="classGroupId"
              label="Grupo (opcional)"
            >
              <Select placeholder="Selecciona un grupo" allowClear>
                {teacherClassGroups.map(group => (
                  <Option key={group.id} value={group.id}>
                    {group.name}
                  </Option>
                ))}
              </Select>
            </Form.Item>

            <Form.Item>
              <Space>
                <Button type="primary" htmlType="submit">
                  Crear Evento
                </Button>
                <Button onClick={() => {
                  setQuickEventModalVisible(false);
                  form.resetFields();
                }}>
                  Cancelar
                </Button>
              </Space>
            </Form.Item>
          </Form>
        </Modal>
      )}
    </Page>
  );
};

export default TeacherCalendarPage;
