import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Select,
  Space,
  Spin,
  Typography,
} from 'antd';
import {
  BookOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { Page, PageHeader, SectionCard } from '@/components/ui';
import { useAcademicUpdateRevision } from '@/hooks/useAcademicUpdateRevision';
import {
  scheduleDisplayTime,
  scheduleSessionEnd,
  scheduleSessionStart,
} from '@/utils/scheduleTime';
import { academicScheduleGroupLabel } from '@/pages/shared/academicOrganizationPresentation';

interface FamilyChild {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  classGroups: Array<{ id: string; name: string }>;
}

interface FamilyScheduleSession {
  id: string;
  dayOfWeek: number;
  startTime?: string;
  endTime?: string;
  startDate?: string;
  endDate?: string;
  subjectAssignment: {
    id: string;
    subject: {
      id: string;
      name: string;
      code?: string;
      course?: { id?: string; name?: string | null } | null;
    };
    teacher?: {
      user?: { profile?: { firstName?: string; lastName?: string } };
    };
    classGroup?: { id: string; name: string } | null;
  };
  classroom?: { id: string; name: string } | null;
  timeSlot?: {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
    order: number;
  } | null;
}

const DAYS = [
  { id: 1, label: 'Lunes' },
  { id: 2, label: 'Martes' },
  { id: 3, label: 'Miércoles' },
  { id: 4, label: 'Jueves' },
  { id: 5, label: 'Viernes' },
];

const FamilySchedulePage: React.FC = () => {
  const navigate = useNavigate();
  const academicRevision = useAcademicUpdateRevision();
  const [children, setChildren] = useState<FamilyChild[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string>();
  const [sessions, setSessions] = useState<FamilyScheduleSession[]>([]);
  const [selectedSession, setSelectedSession] =
    useState<FamilyScheduleSession | null>(null);
  const [loadingChildren, setLoadingChildren] = useState(true);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [childrenError, setChildrenError] = useState<string>();
  const [scheduleError, setScheduleError] = useState<string>();
  const [childrenRetryRevision, setChildrenRetryRevision] = useState(0);
  const [scheduleRetryRevision, setScheduleRetryRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingChildren(true);
    setChildrenError(undefined);
    apiClient
      .get('/attendance/family/my-children', { signal: controller.signal })
      .then(response => {
        if (!Array.isArray(response.data))
          throw new Error('Formato de alumnado no válido');
        const linkedChildren = response.data
          .filter((child: any) => typeof child?.id === 'string')
          .map((child: any) => ({
            ...child,
            name:
              child.name ||
              `${child.firstName || ''} ${child.lastName || ''}`.trim() ||
              'Alumno sin nombre disponible',
            classGroups: Array.isArray(child.classGroups)
              ? child.classGroups
              : [],
          })) as FamilyChild[];
        if (controller.signal.aborted) return;
        setChildren(linkedChildren);
        // With several children an explicit selection is required so that data
        // from siblings can never be mixed by an implicit page default.
        setSelectedChildId(current => {
          if (current && linkedChildren.some(child => child.id === current))
            return current;
          return linkedChildren.length === 1 ? linkedChildren[0].id : undefined;
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setChildren([]);
        setSelectedChildId(undefined);
        setChildrenError(
          'No se pudieron cargar los alumnos vinculados a esta cuenta.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingChildren(false);
      });
    return () => controller.abort();
  }, [childrenRetryRevision]);

  useEffect(() => {
    const controller = new AbortController();
    setSelectedSession(null);
    setScheduleError(undefined);
    setSessions([]);
    if (!selectedChildId) {
      setLoadingSchedule(false);
      return () => controller.abort();
    }
    setLoadingSchedule(true);
    apiClient
      .get(`/schedules/family/child/${selectedChildId}`, {
        signal: controller.signal,
      })
      .then(response => {
        if (!Array.isArray(response.data))
          throw new Error('Formato de horario no válido');
        if (!controller.signal.aborted) setSessions(response.data);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setSessions([]);
        setScheduleError(
          'No se pudo cargar el horario del alumno seleccionado. No se muestran datos de otro alumno.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSchedule(false);
      });
    return () => controller.abort();
  }, [selectedChildId, academicRevision, scheduleRetryRevision]);

  const selectedChild = children.find(child => child.id === selectedChildId);
  const sessionStart = (session: FamilyScheduleSession) =>
    scheduleDisplayTime(scheduleSessionStart(session)) || '--:--';
  const sessionEnd = (session: FamilyScheduleSession) =>
    scheduleDisplayTime(scheduleSessionEnd(session)) || '--:--';
  const academicGroupLabel = (session: FamilyScheduleSession) =>
    academicScheduleGroupLabel(session.subjectAssignment.subject);
  const sessionsByDay = useMemo(() => {
    const grouped = new Map<number, FamilyScheduleSession[]>();
    DAYS.forEach(day => grouped.set(day.id, []));
    sessions.forEach(session => grouped.get(session.dayOfWeek)?.push(session));
    grouped.forEach(daySessions =>
      daySessions.sort((left, right) =>
        scheduleSessionStart(left).localeCompare(scheduleSessionStart(right))
      )
    );
    return grouped;
  }, [sessions]);

  return (
    <Page>
      <PageHeader
        title='Horario familiar'
        subtitle='Consulta el horario del alumno seleccionado'
        icon={<CalendarOutlined />}
      />

      <SectionCard title='Alumno' style={{ marginBottom: 20 }}>
        {loadingChildren ? (
          <Spin />
        ) : childrenError ? (
          <Alert
            type='error'
            showIcon
            message={childrenError}
            action={
              <Button
                size='small'
                onClick={() => setChildrenRetryRevision(current => current + 1)}
              >
                Reintentar
              </Button>
            }
          />
        ) : children.length === 0 ? (
          <Empty description='No hay alumnos vinculados a esta cuenta familiar' />
        ) : (
          <Space direction='vertical' size='middle' style={{ width: '100%' }}>
            <Select
              aria-label='Seleccionar alumno'
              placeholder='Selecciona un alumno'
              value={selectedChildId}
              onChange={childId => {
                setSelectedSession(null);
                setSessions([]);
                setScheduleError(undefined);
                setLoadingSchedule(true);
                setSelectedChildId(childId);
              }}
              style={{ width: 'min(100%, 420px)' }}
              options={children.map(child => ({
                value: child.id,
                label: child.name,
              }))}
            />
            {selectedChild && (
              <Alert
                type='info'
                showIcon
                message={`Estás viendo el horario de ${selectedChild.name}`}
                description={
                  selectedChild.classGroups?.length
                    ? `Grupo propio: ${selectedChild.classGroups.map(group => group.name).join(', ')}`
                    : 'Sin etiqueta de grupo base'
                }
              />
            )}
          </Space>
        )}
      </SectionCard>

      {!selectedChildId ? (
        <Card>
          <Empty description='Selecciona un alumno para consultar su horario' />
        </Card>
      ) : loadingSchedule ? (
        <div style={{ minHeight: 260, display: 'grid', placeItems: 'center' }}>
          <Spin size='large' />
        </div>
      ) : scheduleError ? (
        <Alert
          type='error'
          showIcon
          message={scheduleError}
          action={
            <Button
              size='small'
              onClick={() => setScheduleRetryRevision(current => current + 1)}
            >
              Reintentar
            </Button>
          }
        />
      ) : sessions.length === 0 ? (
        <Card>
          <Empty description='Este alumno todavía no tiene sesiones asignadas' />
        </Card>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 14,
          }}
        >
          {DAYS.map(day => (
            <SectionCard key={day.id} title={day.label}>
              <Space
                direction='vertical'
                size='small'
                style={{ width: '100%' }}
              >
                {(sessionsByDay.get(day.id) || []).length === 0 ? (
                  <Typography.Text type='secondary'>Sin clases</Typography.Text>
                ) : (
                  (sessionsByDay.get(day.id) || []).map(session => (
                    <button
                      key={session.id}
                      type='button'
                      onClick={() => setSelectedSession(session)}
                      aria-label={`Abrir ${academicGroupLabel(session)}, ${day.label} ${sessionStart(session)}`}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        cursor: 'pointer',
                        padding: 12,
                        borderRadius: 'var(--mw-radius-md)',
                        border: '1px solid var(--mw-border-light)',
                        background: 'var(--mw-surface)',
                        color: 'inherit',
                      }}
                    >
                      <Typography.Text strong>
                        {academicGroupLabel(session)}
                      </Typography.Text>
                      <div>
                        <ClockCircleOutlined /> {sessionStart(session)}–
                        {sessionEnd(session)}
                      </div>
                      {session.classroom?.name && (
                        <div>
                          <EnvironmentOutlined /> {session.classroom.name}
                        </div>
                      )}
                    </button>
                  ))
                )}
              </Space>
            </SectionCard>
          ))}
        </div>
      )}

      <Drawer
        title={
          selectedSession
            ? academicGroupLabel(selectedSession)
            : 'Detalle de la asignatura'
        }
        open={Boolean(selectedSession)}
        onClose={() => setSelectedSession(null)}
        width='min(440px, 100vw)'
        destroyOnClose
      >
        {selectedSession && selectedChild && (
          <Space direction='vertical' size='large' style={{ width: '100%' }}>
            <Alert
              type='info'
              showIcon
              message={`Información de ${selectedChild.name}`}
            />
            <Descriptions column={1} bordered size='small'>
              <Descriptions.Item label='Profesorado'>
                {selectedSession.subjectAssignment.teacher?.user?.profile
                  ?.firstName || ''}{' '}
                {selectedSession.subjectAssignment.teacher?.user?.profile
                  ?.lastName || ''}
              </Descriptions.Item>
              <Descriptions.Item label='Aula'>
                {selectedSession.classroom?.name || 'Sin aula'}
              </Descriptions.Item>
              <Descriptions.Item label='Horario'>
                {DAYS[selectedSession.dayOfWeek - 1]?.label} ·{' '}
                {sessionStart(selectedSession)}–{sessionEnd(selectedSession)}
              </Descriptions.Item>
            </Descriptions>
            <Space wrap>
              <Button
                icon={<BookOutlined />}
                onClick={() => navigate('/family/tasks')}
              >
                Tareas
              </Button>
              <Button onClick={() => navigate('/family/grades')}>
                Calificaciones
              </Button>
              <Button onClick={() => navigate('/family/attendance')}>
                Asistencia
              </Button>
            </Space>
          </Space>
        )}
      </Drawer>
    </Page>
  );
};

export default FamilySchedulePage;
