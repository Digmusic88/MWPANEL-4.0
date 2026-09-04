import React, { useState, useEffect, useMemo } from 'react';
import {
  Alert,
  Card,
  Typography,
  Row,
  Col,
  Tag,
  Empty,
  Spin,
  Descriptions,
  Avatar,
  Button,
  Drawer,
  Space,
} from 'antd';
import {
  BookOutlined,
  CalendarOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import 'dayjs/locale/es';
import apiClient from '@services/apiClient';
import { getSubjectColor } from '@utils/subjectColors';
import { Page, PageHeader, SectionCard } from '@/components/ui';
import WeeklyHoursPanel from '@/components/schedule/WeeklyHoursPanel';
import PersonalWeeklySchedule from '@/components/schedule/PersonalWeeklySchedule';
import { useAcademicUpdateRevision } from '@/hooks/useAcademicUpdateRevision';
import {
  scheduleDisplayTime,
  scheduleSessionEnd,
  scheduleSessionStart,
} from '@/utils/scheduleTime';
import { academicScheduleGroupLabel } from '@/pages/shared/academicOrganizationPresentation';

dayjs.locale('es');

const { Text } = Typography;

interface ScheduleSession {
  id: string;
  dayOfWeek: number;
  startTime?: string;
  endTime?: string;
  classroom?: {
    id: string;
    name: string;
    code: string;
  } | null;
  timeSlot?: {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
    order: number;
  } | null;
  subjectAssignment: {
    id: string;
    subject: {
      id: string;
      name: string;
      code: string;
      color?: string | null;
      course?: { id?: string; name?: string | null } | null;
    };
    teacher: {
      user: {
        profile: {
          firstName: string;
          lastName: string;
        };
      };
    };
    classGroup?: {
      id: string;
      name: string;
      section: string;
    } | null;
  };
}

const StudentSchedulePage: React.FC = () => {
  const navigate = useNavigate();
  const academicRevision = useAcademicUpdateRevision();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const [retryRevision, setRetryRevision] = useState(0);
  const [schedule, setSchedule] = useState<ScheduleSession[]>([]);
  const [selectedSession, setSelectedSession] =
    useState<ScheduleSession | null>(null);

  const daysOfWeek = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];

  useEffect(() => {
    const controller = new AbortController();
    const fetchStudentSchedule = async () => {
      setLoading(true);
      setLoadError(undefined);
      setSelectedSession(null);
      setSchedule([]);

      try {
        // Horario propio del alumno: el backend resuelve la identidad autenticada.
        const response = await apiClient.get('/schedules/student/current', {
          signal: controller.signal,
        });
        if (!Array.isArray(response.data))
          throw new Error('Formato de horario no válido');
        if (!controller.signal.aborted) setSchedule(response.data);
      } catch {
        if (!controller.signal.aborted) {
          setSchedule([]);
          setLoadError(
            'No se pudo cargar tu horario. No se muestran datos guardados anteriormente.'
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void fetchStudentSchedule();
    return () => controller.abort();
  }, [academicRevision, retryRevision]);

  const sessionStart = (session: ScheduleSession) =>
    scheduleDisplayTime(scheduleSessionStart(session)) || '--:--';
  const sessionEnd = (session: ScheduleSession) =>
    scheduleDisplayTime(scheduleSessionEnd(session)) || '--:--';
  const academicGroupLabel = (session: ScheduleSession) =>
    academicScheduleGroupLabel(session.subjectAssignment.subject);

  const groupLabels = useMemo(
    () =>
      Array.from(
        new Set(
          schedule.map(session =>
            academicScheduleGroupLabel(session.subjectAssignment.subject)
          )
        )
      ),
    [schedule]
  );

  if (loading) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: 400,
        }}
      >
        <Spin size='large'>
          <div style={{ paddingTop: 20 }}>Cargando horario...</div>
        </Spin>
      </div>
    );
  }

  return (
    <Page>
      <PageHeader
        title='Mi Horario'
        subtitle='Consulta tu horario semanal de clases'
        icon={<CalendarOutlined />}
      />

      {loadError ? (
        <Alert
          type='error'
          showIcon
          message={loadError}
          action={
            <Button
              size='small'
              onClick={() => setRetryRevision(current => current + 1)}
            >
              Reintentar
            </Button>
          }
        />
      ) : schedule.length === 0 ? (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description='No tienes horario asignado'
          />
        </Card>
      ) : (
        <>
          {/* Schedule Grid */}
          <SectionCard
            title='Horario semanal'
            icon={<CalendarOutlined />}
            style={{ marginBottom: 24 }}
            styles={{ body: { padding: '16px' } }}
          >
            <PersonalWeeklySchedule
              sessions={schedule}
              getLabel={academicGroupLabel}
              onSelect={setSelectedSession}
              emptyLabel='No tienes clases asignadas'
            />
          </SectionCard>

          {/* Weekly Hours Panel */}
          <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
            <Col xs={24} lg={12}>
              <WeeklyHoursPanel source={{ mode: 'current' }} />
            </Col>
          </Row>

          {/* Summary Information */}
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <SectionCard title='Resumen del Horario'>
                <Descriptions column={1} size='small'>
                  <Descriptions.Item label='Total de clases semanales'>
                    {schedule.length}
                  </Descriptions.Item>
                  <Descriptions.Item label='Asignaturas'>
                    {
                      new Set(
                        schedule
                          .map(s => s?.subjectAssignment?.subject?.id)
                          .filter(Boolean)
                      ).size
                    }
                  </Descriptions.Item>
                  <Descriptions.Item label='Grupos docentes'>
                    {groupLabels.length
                      ? groupLabels.join(', ')
                      : 'Sin grupos docentes'}
                  </Descriptions.Item>
                </Descriptions>
              </SectionCard>
            </Col>

            <Col xs={24} lg={12}>
              <SectionCard title='Asignaturas'>
                <div
                  style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  {Array.from(
                    new Set(
                      schedule
                        .map(s => s?.subjectAssignment?.subject?.id)
                        .filter(Boolean)
                    )
                  )
                    .map(subjectId => {
                      const subject = schedule.find(
                        s => s?.subjectAssignment?.subject?.id === subjectId
                      )?.subjectAssignment?.subject;
                      const subjectColors = getSubjectColor(
                        subject?.name || '',
                        subject?.color
                      );
                      const sessionCount = schedule.filter(
                        s => s?.subjectAssignment?.subject?.id === subjectId
                      ).length;

                      if (!subject) return null;

                      return (
                        <div
                          key={subjectId}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <Avatar
                            size='small'
                            style={{
                              backgroundColor: subjectColors.border,
                              color: 'white',
                              fontWeight: 'bold',
                            }}
                          >
                            {subject?.code?.slice(0, 2) || 'AS'}
                          </Avatar>
                          <Text>{academicScheduleGroupLabel(subject)}</Text>
                          <Tag
                            style={{
                              backgroundColor: subjectColors.background,
                              borderColor: subjectColors.border,
                              color: subjectColors.text,
                            }}
                          >
                            {sessionCount} clases/semana
                          </Tag>
                        </div>
                      );
                    })
                    .filter(Boolean)}
                </div>
              </SectionCard>
            </Col>
          </Row>
        </>
      )}

      <Drawer
        title={
          selectedSession
            ? academicGroupLabel(selectedSession)
            : 'Detalle de la clase'
        }
        open={Boolean(selectedSession)}
        onClose={() => setSelectedSession(null)}
        width='min(420px, 100vw)'
        destroyOnClose
      >
        {selectedSession && (
          <Space direction='vertical' size='large' style={{ width: '100%' }}>
            <Descriptions column={1} bordered size='small'>
              <Descriptions.Item label='Profesorado'>
                {selectedSession.subjectAssignment.teacher?.user?.profile
                  ?.firstName || ''}{' '}
                {selectedSession.subjectAssignment.teacher?.user?.profile
                  ?.lastName || ''}
              </Descriptions.Item>
              <Descriptions.Item label='Horario'>
                {daysOfWeek[selectedSession.dayOfWeek - 1]} ·{' '}
                {sessionStart(selectedSession)}–{sessionEnd(selectedSession)}
              </Descriptions.Item>
              <Descriptions.Item label='Aula'>
                {selectedSession.classroom?.name || 'Sin aula'}
              </Descriptions.Item>
            </Descriptions>
            <Space wrap>
              <Button
                icon={<FileTextOutlined />}
                onClick={() => navigate('/student/tasks')}
              >
                Tareas
              </Button>
              <Button
                icon={<BookOutlined />}
                onClick={() => navigate('/student/educational-resources')}
              >
                Materiales
              </Button>
              <Button onClick={() => navigate('/student/grades')}>
                Mis calificaciones
              </Button>
              <Button onClick={() => navigate('/student/profile')}>
                Mi asistencia
              </Button>
            </Space>
          </Space>
        )}
      </Drawer>
    </Page>
  );
};

export default StudentSchedulePage;
