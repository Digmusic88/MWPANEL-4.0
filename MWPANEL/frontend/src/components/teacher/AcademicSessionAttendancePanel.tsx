import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import apiClient from '../../services/apiClient';
import {
  AcademicSession,
  academicOrganizationService,
} from '../../services/academicOrganizationService';
import { Page, PageHeader, SectionCard } from '@/components/ui';

const { Text } = Typography;

type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'late'
  | 'justified_late'
  | 'early_departure'
  | 'justified_absence';

export interface SessionAttendanceRecord {
  id?: string;
  studentId: string;
  enrollmentNumber?: string;
  firstName?: string;
  lastName?: string;
  status?: AttendanceStatus;
  justification?: string | null;
  arrivalTime?: string | null;
  departureTime?: string | null;
  version?: number;
}

export interface SessionAttendanceResponse {
  session: {
    id: string;
    groupVersion: number;
    sessionVersion: number;
    groupName: string;
    subjectName: string;
    classroomName: string;
    occurrenceDate: string;
    startTime: string;
    endTime: string;
  };
  records: SessionAttendanceRecord[];
  total: number;
  canEdit: boolean;
}

export function buildSessionAttendancePayload(
  occurrenceDate: string,
  reason: string,
  session: SessionAttendanceResponse['session'],
  records: SessionAttendanceRecord[]
) {
  return {
    occurrenceDate,
    expectedSessionVersion: session.sessionVersion,
    expectedGroupVersion: session.groupVersion,
    reason: reason.trim(),
    records: records.map(record => ({
      studentId: record.studentId,
      status: record.status || 'present',
      justification: record.justification || undefined,
      arrivalTime: ['late', 'justified_late'].includes(record.status || '')
        ? record.arrivalTime || undefined
        : undefined,
      departureTime:
        record.status === 'early_departure'
          ? record.departureTime || undefined
          : undefined,
      expectedVersion: record.id ? record.version : undefined,
    })),
  };
}

const STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  label: string;
  color: string;
}> = [
  { value: 'present', label: 'Presente', color: 'green' },
  { value: 'absent', label: 'Ausente', color: 'red' },
  { value: 'late', label: 'Retraso', color: 'orange' },
  { value: 'justified_late', label: 'Retraso justificado', color: 'blue' },
  { value: 'early_departure', label: 'Salida anticipada', color: 'gold' },
  { value: 'justified_absence', label: 'Ausencia justificada', color: 'cyan' },
];

function idempotencyKey(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `attendance-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function errorStatus(error: any): number | undefined {
  return error?.response?.status;
}

function errorMessage(error: any): string {
  const value = error?.response?.data?.message;
  return Array.isArray(value)
    ? value.join('. ')
    : value || 'No se pudo completar la operación';
}

export interface AcademicSessionAttendancePanelProps {
  academicYearId?: string | null;
  subjectAssignmentId: string;
  initialSessionId?: string | null;
  initialOccurrenceDate?: string | null;
}

const AcademicSessionAttendancePanel: React.FC<
  AcademicSessionAttendancePanelProps
> = ({
  academicYearId,
  subjectAssignmentId,
  initialSessionId,
  initialOccurrenceDate,
}) => {
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [sessionId, setSessionId] = useState<string>();
  const [occurrenceDate, setOccurrenceDate] = useState(
    initialOccurrenceDate || dayjs().format('YYYY-MM-DD')
  );
  const [data, setData] = useState<SessionAttendanceResponse>();
  const [drafts, setDrafts] = useState<Record<string, SessionAttendanceRecord>>(
    {}
  );
  const [reason, setReason] = useState(
    'Registro ordinario de la sesión lectiva'
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadNotice, setLoadNotice] = useState<string>();
  const retryKey = useRef<string>();

  useEffect(() => {
    let active = true;
    setSessions([]);
    setSessionId(undefined);
    setData(undefined);
    if (!academicYearId)
      return () => {
        active = false;
      };
    setLoading(true);
    academicOrganizationService
      .sessions(academicYearId, subjectAssignmentId)
      .then(items => {
        if (!active) return;
        const available = items.filter(item => item.status === 'active');
        setSessions(available);
        setSessionId(
          available.some(item => item.id === initialSessionId)
            ? initialSessionId || undefined
            : available[0]?.id
        );
        setLoadNotice(
          available.length ? undefined : 'Este grupo no tiene sesiones activas.'
        );
      })
      .catch(error => {
        if (active) setLoadNotice(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [academicYearId, initialSessionId, subjectAssignmentId]);

  const loadRoster = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setLoadNotice(undefined);
    try {
      const response = await apiClient.get<SessionAttendanceResponse>(
        `/academic-organization/sessions/${sessionId}/attendance`,
        { params: { occurrenceDate } }
      );
      const next = Object.fromEntries(
        response.data.records.map(record => [
          record.studentId,
          { ...record, status: record.status || 'present' },
        ])
      );
      setData(response.data);
      setDrafts(next);
      retryKey.current = undefined;
    } catch (error) {
      setData(undefined);
      setDrafts({});
      setLoadNotice(
        errorStatus(error) === 400
          ? 'No hay una clase efectiva en esta fecha (puede ser otro día, una cancelación o una jornada no lectiva).'
          : errorMessage(error)
      );
    } finally {
      setLoading(false);
    }
  }, [occurrenceDate, sessionId]);

  useEffect(() => {
    if (sessionId) void loadRoster();
  }, [loadRoster, sessionId]);

  const updateDraft = (
    studentId: string,
    change: Partial<SessionAttendanceRecord>
  ) => {
    retryKey.current = undefined;
    setDrafts(current => ({
      ...current,
      [studentId]: { ...current[studentId], ...change },
    }));
  };

  const records = useMemo(
    () =>
      (data?.records || []).map(record => drafts[record.studentId] || record),
    [data?.records, drafts]
  );

  const save = async () => {
    if (!sessionId || !data?.canEdit || !records.length) return;
    if (reason.trim().length < 10) {
      message.error('Indique un motivo de al menos 10 caracteres.');
      return;
    }
    const key = retryKey.current || idempotencyKey();
    retryKey.current = key;
    setSaving(true);
    try {
      await apiClient.post(
        `/academic-organization/sessions/${sessionId}/attendance`,
        buildSessionAttendancePayload(
          occurrenceDate,
          reason,
          data.session,
          records
        ),
        { headers: { 'Idempotency-Key': key } }
      );
      retryKey.current = undefined;
      message.success('Asistencia de la sesión guardada con su histórico.');
      await loadRoster();
    } catch (error) {
      if (errorStatus(error) === 409) {
        message.error(
          'Otro usuario cambió estos datos. Recargue antes de volver a guardar.'
        );
      } else {
        message.error(
          `${errorMessage(error)}. Puede reintentar sin duplicar registros.`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      title: 'Alumno',
      key: 'student',
      fixed: 'left' as const,
      width: 220,
      render: (_: unknown, record: SessionAttendanceRecord) => (
        <div>
          <Text strong>
            {`${record.lastName || ''}, ${record.firstName || ''}`.replace(
              /^,\s*/,
              ''
            ) || 'Alumno'}
          </Text>
          {record.enrollmentNumber && (
            <div>
              <Text type='secondary'>{record.enrollmentNumber}</Text>
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Estado',
      key: 'status',
      width: 220,
      render: (_: unknown, record: SessionAttendanceRecord) => (
        <Select
          aria-label={`Estado de ${record.firstName || 'alumno'}`}
          value={record.status || 'present'}
          style={{ width: '100%' }}
          disabled={!data?.canEdit}
          onChange={status =>
            updateDraft(record.studentId, {
              status,
              arrivalTime: ['late', 'justified_late'].includes(status)
                ? record.arrivalTime
                : null,
              departureTime:
                status === 'early_departure' ? record.departureTime : null,
            })
          }
          options={STATUS_OPTIONS.map(item => ({
            value: item.value,
            label: (
              <Space>
                <Tag color={item.color}>{item.label}</Tag>
              </Space>
            ),
          }))}
        />
      ),
    },
    {
      title: 'Hora',
      key: 'time',
      width: 140,
      render: (_: unknown, record: SessionAttendanceRecord) => {
        const isArrival = ['late', 'justified_late'].includes(
          record.status || ''
        );
        const isDeparture = record.status === 'early_departure';
        return (
          <Input
            aria-label={`Hora ${isDeparture ? 'de salida' : 'de llegada'} de ${record.firstName || 'alumno'}`}
            type='time'
            disabled={!data?.canEdit || (!isArrival && !isDeparture)}
            value={
              (isDeparture ? record.departureTime : record.arrivalTime)?.slice(
                0,
                5
              ) || ''
            }
            onChange={event =>
              updateDraft(
                record.studentId,
                isDeparture
                  ? { departureTime: event.target.value }
                  : { arrivalTime: event.target.value }
              )
            }
          />
        );
      },
    },
    {
      title: 'Observación',
      key: 'justification',
      width: 280,
      render: (_: unknown, record: SessionAttendanceRecord) => (
        <Input
          aria-label={`Observación de ${record.firstName || 'alumno'}`}
          maxLength={2000}
          value={record.justification || ''}
          disabled={!data?.canEdit}
          onChange={event =>
            updateDraft(record.studentId, { justification: event.target.value })
          }
          placeholder='Opcional'
        />
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title='Asistencia por sesión'
        subtitle='Cada registro conserva la clase, el grupo y el profesorado responsables en esa fecha.'
      />
      <Alert
        type='info'
        showIcon
        message='La asistencia diaria histórica se conserva'
        description='Esta vista registra las nuevas asistencias por cada clase sin sustituir ni reatribuir los registros diarios anteriores.'
        style={{ marginBottom: 16 }}
      />
      {!academicYearId ? (
        <Alert
          type='warning'
          showIcon
          message='Falta seleccionar el curso académico desde la ficha del grupo.'
        />
      ) : (
        <SectionCard title='Sesión y fecha' loading={loading}>
          <Space wrap style={{ width: '100%', marginBottom: 16 }}>
            <Select
              aria-label='Sesión académica'
              value={sessionId}
              onChange={value => {
                setSessionId(value);
                setData(undefined);
              }}
              placeholder='Seleccione una sesión'
              style={{ minWidth: 300, maxWidth: '100%' }}
              options={sessions.map(session => ({
                value: session.id,
                label: `${session.subjectName || session.groupName || 'Sesión'} · día ${session.dayOfWeek} · ${(session.startTime || session.timeSlot?.startTime || '').slice(0, 5)}`,
              }))}
            />
            <DatePicker
              aria-label='Fecha de la clase'
              value={dayjs(occurrenceDate)}
              format='DD/MM/YYYY'
              onChange={date => {
                retryKey.current = undefined;
                setOccurrenceDate((date || dayjs()).format('YYYY-MM-DD'));
              }}
              disabledDate={date => date.isAfter(dayjs(), 'day')}
            />
            <Button
              icon={<ReloadOutlined />}
              onClick={() => void loadRoster()}
              disabled={!sessionId}
            >
              Recargar
            </Button>
          </Space>
          {loadNotice && (
            <Alert
              type='warning'
              showIcon
              message={loadNotice}
              style={{ marginBottom: 16 }}
            />
          )}
          {data && (
            <Alert
              type='success'
              showIcon
              message={`${data.session.subjectName} · ${data.session.startTime.slice(0, 5)}–${data.session.endTime.slice(0, 5)}`}
              description={`${data.session.groupName} · ${data.session.classroomName}`}
              style={{ marginBottom: 16 }}
            />
          )}
          {data && !data.canEdit && (
            <Alert
              type='info'
              showIcon
              message='Consulta de asistencia'
              description='Puedes revisar el estado y el motivo de cada alumno porque impartes esta clase. La edición corresponde al tutor de todos los grupos base vinculados; si no existe esa trazabilidad, debe resolverlo administración.'
              style={{ marginBottom: 16 }}
            />
          )}
          {records.length ? (
            <>
              <Space
                wrap
                style={{
                  width: '100%',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                {data?.canEdit && (
                  <Button
                    icon={<CheckCircleOutlined />}
                    onClick={() => {
                      retryKey.current = undefined;
                      setDrafts(current =>
                        Object.fromEntries(
                          Object.entries(current).map(([id, record]) => [
                            id,
                            {
                              ...record,
                              status: 'present',
                              arrivalTime: null,
                              departureTime: null,
                            },
                          ])
                        )
                      );
                    }}
                  >
                    Todos presentes
                  </Button>
                )}
                <Text>{records.length} alumno(s)</Text>
              </Space>
              <Table
                rowKey='studentId'
                columns={columns}
                dataSource={records}
                pagination={false}
                scroll={{ x: 860 }}
                size='small'
              />
              {data?.canEdit && (
                <Space
                  direction='vertical'
                  style={{ width: '100%', marginTop: 16 }}
                >
                  <Text strong>Motivo del registro o corrección</Text>
                  <Input.TextArea
                    aria-label='Motivo del registro o corrección'
                    value={reason}
                    onChange={event => {
                      retryKey.current = undefined;
                      setReason(event.target.value);
                    }}
                    maxLength={1000}
                    showCount
                    autoSize={{ minRows: 2, maxRows: 4 }}
                  />
                  <Button
                    type='primary'
                    icon={<SaveOutlined />}
                    loading={saving}
                    onClick={() => void save()}
                  >
                    Guardar lote con histórico
                  </Button>
                </Space>
              )}
            </>
          ) : !loading && !loadNotice ? (
            <Empty description='Sin alumnado efectivo en esta fecha' />
          ) : null}
        </SectionCard>
      )}
    </Page>
  );
};

export default AcademicSessionAttendancePanel;
