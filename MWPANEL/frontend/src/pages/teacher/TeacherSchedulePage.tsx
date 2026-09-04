import React, { useState, useEffect } from 'react';
import {
  Alert,
  Typography,
  Tag,
  Spin,
  Descriptions,
  Button,
  Drawer,
  Space,
  Row,
  Col,
} from 'antd';
import {
  ClockCircleOutlined,
  HomeOutlined,
  BookOutlined,
  CalendarOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import 'dayjs/locale/es';
import apiClient from '@services/apiClient';
import { academiaService, AcademiaSlot } from '@services/academiaService';
import AcademiaScheduleCalendar from '../../components/teacher/academia/AcademiaScheduleCalendar';
import PersonalWeeklySchedule from '@/components/schedule/PersonalWeeklySchedule';
import { useResponsive } from '../../hooks/useResponsive';
import { Page, PageHeader, DataTable, SectionCard, StatCard } from '@/components/ui';
import '@/components/dashboard/dashboard-home.css';
import './teacher-schedule-page.css';
import { useAcademicUpdateRevision } from '@/hooks/useAcademicUpdateRevision';
import {
  scheduleDisplayTime,
  scheduleSessionEnd,
  scheduleSessionStart,
  scheduleTimeToMinutes,
} from '@/utils/scheduleTime';
import {
  academicScheduleGroupLabel,
  teacherAcademicGroupHref,
} from '@/pages/shared/academicOrganizationPresentation';
import { teacherScheduleStats } from '@/utils/teacherScheduleStats';

dayjs.locale('es');

const { Text } = Typography;

interface ScheduleSession {
  id: string;
  dayOfWeek: number;
  startTime?: string;
  endTime?: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  notes?: string;
  subjectAssignment: {
    id: string;
    name?: string;
    weeklyHours: number;
    subject: {
      id: string;
      name: string;
      code: string;
      color?: string | null;
      course?: { id?: string; name?: string | null } | null;
    };
    classGroup?: {
      id: string;
      name: string;
      section: string;
    } | null;
  };
  classroom?: {
    id: string;
    name: string;
    code: string;
    capacity: number;
    type: string;
    building?: string;
    floor?: number;
  } | null;
  timeSlot?: {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
    order: number;
    isBreak: boolean;
  } | null;
  academicYear: {
    id: string;
    name: string;
    isCurrent: boolean;
  };
}

interface Teacher {
  id: string;
  employeeNumber: string;
  specialties: string[];
  user: {
    id: string;
    email: string;
    profile: {
      firstName: string;
      lastName: string;
    };
  };
}

export const latestTeacherSessionOccurrenceDate = (
  dayOfWeek: number,
  reference = dayjs()
): string => {
  const daysBack = (reference.day() - dayOfWeek + 7) % 7;
  return reference.subtract(daysBack, 'day').format('YYYY-MM-DD');
};

export const teacherScheduleContextLinks = (session: ScheduleSession) => {
  const shared = new URLSearchParams({
    subjectAssignmentId: session.subjectAssignment.id,
    academicYearId: session.academicYear.id,
  });
  const attendance = new URLSearchParams(shared);
  attendance.set('sessionId', session.id);
  attendance.set(
    'occurrenceDate',
    latestTeacherSessionOccurrenceDate(session.dayOfWeek)
  );
  const resources = new URLSearchParams({
    subjectId: session.subjectAssignment.subject.id,
    academicYearId: session.academicYear.id,
  });
  return {
    group: teacherAcademicGroupHref(session.subjectAssignment.id),
    attendance: `/teacher/attendance?${attendance.toString()}`,
    gradebook: `/teacher/cuaderno?${shared.toString()}`,
    resources: `/teacher/lessons?${resources.toString()}`,
  };
};

const TeacherSchedulePage: React.FC = () => {
  const navigate = useNavigate();
  const academicRevision = useAcademicUpdateRevision();
  const { isMobile } = useResponsive();
  const [schedule, setSchedule] = useState<ScheduleSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const [retryRevision, setRetryRevision] = useState(0);
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [academiaSlots, setAcademiaSlots] = useState<AcademiaSlot[]>([]);
  const [selectedSession, setSelectedSession] =
    useState<ScheduleSession | null>(null);

  // Días de la semana en español
  const daysOfWeek = {
    1: 'Lunes',
    2: 'Martes',
    3: 'Miércoles',
    4: 'Jueves',
    5: 'Viernes',
  };

  useEffect(() => {
    const controller = new AbortController();
    const fetchTeacherSchedule = async () => {
      setLoading(true);
      setLoadError(undefined);
      setSelectedSession(null);
      setSchedule([]);

      try {
        // Ambos endpoints resuelven el profesor desde la sesión autenticada.
        const [teacherResponse, scheduleResponse] = await Promise.all([
          apiClient.get('/teachers/me', { signal: controller.signal }),
          apiClient.get('/schedules/teacher/current', {
            signal: controller.signal,
          }),
        ]);
        if (!teacherResponse.data || !Array.isArray(scheduleResponse.data)) {
          throw new Error('Formato de horario no válido');
        }
        if (!controller.signal.aborted) {
          setTeacher(teacherResponse.data as Teacher);
          setSchedule(scheduleResponse.data);
        }
      } catch {
        if (!controller.signal.aborted) {
          setTeacher(null);
          setSchedule([]);
          setLoadError(
            'No se pudo cargar el horario del profesor. No se muestran datos guardados anteriormente.'
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void fetchTeacherSchedule();
    return () => controller.abort();
  }, [academicRevision, retryRevision]);

  useEffect(() => {
    let cancelled = false;
    // Franjas de tarde (academia), fail-soft si Secretaría no responde.
    academiaService
      .schedule()
      .then(slots => {
        if (!cancelled) setAcademiaSlots(Array.isArray(slots) ? slots : []);
      })
      .catch(() => {
        if (!cancelled) setAcademiaSlots([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const academicGroupLabel = (session: ScheduleSession) =>
    academicScheduleGroupLabel(session.subjectAssignment.subject);
  const sessionStart = (session: ScheduleSession) =>
    scheduleDisplayTime(scheduleSessionStart(session));
  const sessionEnd = (session: ScheduleSession) =>
    scheduleDisplayTime(scheduleSessionEnd(session));

  // Table columns for mobile - compact view
  const mobileColumns: ColumnsType<ScheduleSession> = [
    {
      title: 'Sesión',
      key: 'mobile',
      render: (_, session) => (
        <div className='py-1'>
          {/* Header: Día y hora */}
          <div className='flex items-center justify-between mb-1'>
            <Tag color='blue' className='text-xs m-0'>
              {daysOfWeek[session.dayOfWeek as keyof typeof daysOfWeek]}
            </Tag>
            <span className='text-xs text-gray-500'>
              {sessionStart(session) || '--:--'} -{' '}
              {sessionEnd(session) || '--:--'}
            </span>
          </div>
          {/* Grupo docente: asignatura y curso canónicos. */}
          <div className='font-medium text-sm text-blue-700 mb-1'>
            {academicGroupLabel(session)}
          </div>
          <div className='flex flex-wrap gap-2 text-xs text-gray-600'>
            <span>
              <HomeOutlined className='mr-1' />
              {session.classroom?.name || 'Sin aula'}
            </span>
          </div>
        </div>
      ),
    },
  ];

  // Table columns for detailed view - desktop
  const desktopColumns: ColumnsType<ScheduleSession> = [
    {
      title: 'Día',
      dataIndex: 'dayOfWeek',
      key: 'dayOfWeek',
      render: (day: number) => (
        <Tag color='blue'>{daysOfWeek[day as keyof typeof daysOfWeek]}</Tag>
      ),
      sorter: (a, b) => a.dayOfWeek - b.dayOfWeek,
    },
    {
      title: 'Hora',
      key: 'timeSlot',
      render: (_, session) => (
        <div>
          {session.timeSlot?.name && (
            <div className='font-medium'>{session.timeSlot.name}</div>
          )}
          <div className='text-sm text-gray-500'>
            {sessionStart(session) || '--:--'} -{' '}
            {sessionEnd(session) || '--:--'}
          </div>
        </div>
      ),
      sorter: (a, b) =>
        (scheduleTimeToMinutes(scheduleSessionStart(a)) ?? 24 * 60) -
        (scheduleTimeToMinutes(scheduleSessionStart(b)) ?? 24 * 60),
    },
    {
      title: 'Grupo docente',
      dataIndex: ['subjectAssignment', 'subject'],
      key: 'subject',
      render: (_, session) => (
        <div>
          <div className='font-medium'>{academicGroupLabel(session)}</div>
          <div className='text-sm text-gray-500'>
            {session.subjectAssignment.subject.code}
          </div>
        </div>
      ),
    },
    {
      title: 'Aula',
      dataIndex: 'classroom',
      key: 'classroom',
      render: classroom =>
        classroom ? (
          <div>
            <div className='font-medium flex items-center gap-1'>
              <HomeOutlined className='text-blue-500' />
              {classroom.name}
            </div>
            <div className='text-sm text-gray-500'>
              {classroom.building && `${classroom.building}, `}
              {classroom.floor !== null && `Planta ${classroom.floor}, `}
              Capacidad: {classroom.capacity}
            </div>
          </div>
        ) : (
          <Text type='secondary'>Sin aula</Text>
        ),
    },
    {
      title: 'Notas',
      dataIndex: 'notes',
      key: 'notes',
      render: notes => notes || '-',
    },
  ];

  const columns = isMobile ? mobileColumns : desktopColumns;

  if (loading) {
    return (
      <div className='flex justify-center items-center h-64'>
        <Spin size='large' />
      </div>
    );
  }

  if (loadError || !teacher) {
    return (
      <Page>
        <PageHeader
          icon={<CalendarOutlined />}
          title='Mi Horario'
          subtitle='Consulta tu horario semanal de clases'
        />
        <Alert
          type='error'
          showIcon
          message={
            loadError || 'No se pudo cargar la información del profesor.'
          }
          action={
            <Button
              size='small'
              onClick={() => setRetryRevision(current => current + 1)}
            >
              Reintentar
            </Button>
          }
        />
      </Page>
    );
  }

  const stats = teacherScheduleStats(schedule, academiaSlots);
  const weeklyDuration = `${Math.floor(stats.totalMinutes / 60)} h${stats.totalMinutes % 60 ? ` ${stats.totalMinutes % 60} min` : ''}`;
  const sessionBreakdown = stats.afternoonSessionCount
    ? `${stats.morningSessionCount} mañana · ${stats.afternoonSessionCount} tarde`
    : 'Horario académico';
  const unitBreakdown = stats.afternoonGroupCount
    ? `${stats.morningSubjectCount} materias · ${stats.afternoonGroupCount} grupos de tarde`
    : 'Materias académicas';
  const loadBreakdown = stats.afternoonMinutes
    ? `${Math.floor(stats.morningMinutes / 60)} h ${stats.morningMinutes % 60 ? `${stats.morningMinutes % 60} min ` : ''}mañana · ${Math.floor(stats.afternoonMinutes / 60)} h ${stats.afternoonMinutes % 60 ? `${stats.afternoonMinutes % 60} min ` : ''}tarde`
    : 'Cada semana';
  const selectedContextLinks = selectedSession
    ? teacherScheduleContextLinks(selectedSession)
    : null;

  return (
    <Page className='mw-dashboard mw-schedule-page'>
      <PageHeader
        icon={<CalendarOutlined />}
        title={isMobile ? 'Mi Horario' : 'Mi Horario de Clases'}
        subtitle={
          isMobile
            ? schedule[0]?.academicYear?.name || 'Curso sin asignar'
            : schedule[0]?.academicYear?.name
              ? `Horario académico del curso ${schedule[0].academicYear.name}`
              : 'Horario académico sin curso asignado'
        }
      />
      <div className={isMobile ? 'space-y-3 py-3' : 'space-y-6'}>
        <section className='mw-schedule-identity' aria-label='Profesor y curso del horario'>
          <div>
            <span className='mw-schedule-identity__eyebrow'>Horario personal</span>
            <h2>{teacher.user.profile.firstName} {teacher.user.profile.lastName}</h2>
            <p>{schedule[0]?.academicYear?.name ? `Curso ${schedule[0].academicYear.name}` : 'Curso académico activo'}</p>
          </div>
          <div className='mw-schedule-identity__tags'>
            {(teacher.specialties || []).slice(0, 4).map((specialty, index) => (
              <Tag key={index}>{specialty}</Tag>
            ))}
          </div>
        </section>

        <Row gutter={[12, 12]} className='mw-dashboard-kpis'>
          <Col xs={12} lg={6}>
            <StatCard title='Sesiones' value={stats.sessionCount} icon={<BookOutlined />} tone='blue' subLabel={sessionBreakdown} />
          </Col>
          <Col xs={12} lg={6}>
            <StatCard title='Materias y grupos' value={stats.teachingUnitCount} icon={<BookOutlined />} tone='green' subLabel={unitBreakdown} />
          </Col>
          <Col xs={12} lg={6}>
            <StatCard title='Días con clase' value={stats.teachingDays} icon={<CalendarOutlined />} tone='amber' subLabel={stats.afternoonSessionCount ? 'Mañana y tarde' : 'Horario académico'} />
          </Col>
          <Col xs={12} lg={6}>
            <StatCard title='Carga semanal' value={weeklyDuration} icon={<ClockCircleOutlined />} tone='blue' subLabel={loadBreakdown} />
          </Col>
        </Row>

        {/* Weekly Schedule Grid */}
        <SectionCard
          icon={<CalendarOutlined />}
          title={
            <span style={{ fontSize: isMobile ? '14px' : '16px' }}>
              {isMobile ? 'Semanal' : 'Horario Semanal'}
            </span>
          }
          size={isMobile ? 'small' : 'default'}
          bodyStyle={{ padding: isMobile ? '8px' : '24px' }}
        >
          <PersonalWeeklySchedule
            sessions={schedule}
            getLabel={academicGroupLabel}
            onSelect={setSelectedSession}
            emptyLabel='No tienes clases asignadas todavía'
          />
        </SectionCard>

        {/* Horario de Tarde (Academia) — vista calendario (diseño de Secretaría). Solo si tiene franjas. */}
        {academiaSlots.length > 0 && (
          <SectionCard
            icon={<ClockCircleOutlined style={{ color: '#B45309' }} />}
            title={
              <span style={{ fontSize: isMobile ? '14px' : '16px' }}>
                {isMobile ? 'Tarde (Academia)' : 'Horario de Tarde (Academia)'}
              </span>
            }
            size={isMobile ? 'small' : 'default'}
            bodyStyle={{ padding: isMobile ? '8px' : '16px' }}
          >
            <AcademiaScheduleCalendar slots={academiaSlots} />
          </SectionCard>
        )}

        {/* Detailed Schedule Table */}
        <SectionCard
          icon={<BookOutlined />}
          title={
            <span style={{ fontSize: isMobile ? '14px' : '16px' }}>
              {isMobile ? 'Detalle' : 'Horario Detallado'}
            </span>
          }
          size={isMobile ? 'small' : 'default'}
          bodyStyle={{ padding: isMobile ? '8px' : '24px' }}
        >
          <DataTable
            columns={columns}
            dataSource={schedule}
            rowKey='id'
            size={isMobile ? 'small' : 'middle'}
            scroll={isMobile ? undefined : { x: 800 }}
            pagination={{
              pageSize: isMobile ? 5 : 10,
              showSizeChanger: !isMobile,
              showQuickJumper: !isMobile,
              showTotal: isMobile
                ? undefined
                : (total, range) =>
                    `${range[0]}-${range[1]} de ${total} sesiones`,
              simple: isMobile,
            }}
            className='w-full'
            onRow={record => ({
              onClick: () => setSelectedSession(record),
              onKeyDown: event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setSelectedSession(record);
                }
              },
              tabIndex: 0,
              role: 'button',
              'aria-label': `Abrir ${academicGroupLabel(record)}, ${daysOfWeek[record.dayOfWeek as keyof typeof daysOfWeek] || 'día no disponible'} ${sessionStart(record) || 'hora no disponible'}`,
            })}
          />
        </SectionCard>
      </div>

      <Drawer
        title={
          selectedSession
            ? academicGroupLabel(selectedSession)
            : 'Espacio del grupo'
        }
        open={Boolean(selectedSession)}
        onClose={() => setSelectedSession(null)}
        width='min(480px, 100vw)'
        placement={isMobile ? 'bottom' : 'right'}
        height={isMobile ? '88vh' : undefined}
        destroyOnClose
      >
        {selectedSession && (
          <Space direction='vertical' size='large' style={{ width: '100%' }}>
            <Descriptions column={1} bordered size='small'>
              <Descriptions.Item label='Horario'>
                {
                  daysOfWeek[
                    selectedSession.dayOfWeek as keyof typeof daysOfWeek
                  ]
                }{' '}
                · {sessionStart(selectedSession) || '--:--'}–
                {sessionEnd(selectedSession) || '--:--'}
              </Descriptions.Item>
              <Descriptions.Item label='Aula'>
                {selectedSession.classroom?.name || 'Sin aula'}
              </Descriptions.Item>
              <Descriptions.Item label='Vigencia'>
                {selectedSession.startDate} – {selectedSession.endDate}
              </Descriptions.Item>
            </Descriptions>
            <Alert
              type='info'
              showIcon
              message='Espacio de trabajo de esta clase'
              description='Accede al grupo, su cuaderno, los recursos o la asistencia sin perder el contexto de la asignatura. En asistencia, el tutor puede editar y el resto del profesorado consulta estados y motivos.'
            />
            <Space wrap>
              <Button
                type='primary'
                onClick={() =>
                  selectedContextLinks && navigate(selectedContextLinks.group)
                }
              >
                Grupo y alumnado
              </Button>
              <Button
                onClick={() =>
                  selectedContextLinks &&
                  navigate(selectedContextLinks.attendance)
                }
              >
                Asistencia
              </Button>
              <Button
                onClick={() =>
                  selectedContextLinks &&
                  navigate(selectedContextLinks.gradebook)
                }
              >
                Cuaderno
              </Button>
              <Button
                onClick={() =>
                  selectedContextLinks &&
                  navigate(selectedContextLinks.resources)
                }
              >
                Recursos
              </Button>
            </Space>
          </Space>
        )}
      </Drawer>
    </Page>
  );
};

export default TeacherSchedulePage;
