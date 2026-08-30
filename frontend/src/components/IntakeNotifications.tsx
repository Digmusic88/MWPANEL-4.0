import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Drawer,
  Dropdown,
  Empty,
  Grid,
  List,
  Popconfirm,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CheckOutlined,
  ClockCircleOutlined,
  ReloadOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { api } from '../api';
import { useLiveQuery } from '../realtime/useLiveQuery';
import { InscripcionDrawer } from './InscripcionDrawer';

const { Text } = Typography;

type IntakeService = {
  id: string;
  name: string;
  status: string;
};

type IntakeStudent = {
  id: string;
  name: string;
  services: IntakeService[];
};

type IntakeSubmission = {
  id: string;
  familyId: string;
  familyName: string;
  webRef?: string | null;
  createdAt: string;
  primaryContactName?: string | null;
  primaryPhone?: string | null;
  primaryEmail?: string | null;
  students: IntakeStudent[];
};

type IntakeResponse = {
  count: number;
  submissions: IntakeSubmission[];
};

type SelectedStudent = {
  submissionId: string;
  studentId: string;
  studentName: string;
};

const EMPTY_DATA: IntakeResponse = { count: 0, submissions: [] };

function receivedLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Aviso global de alumnos recibidos desde la pasarela web. El estado pendiente
 * es independiente del badge genérico de Preinscripciones: abrir el panel no lo
 * limpia; cada alumno desaparece al guardar su revisión o marcarla expresamente.
 */
export function IntakeNotifications() {
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<IntakeResponse>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reviewingKey, setReviewingKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedStudent | null>(null);
  const loadedRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    try {
      const response = await api.get<IntakeResponse>('/intake-notifications');
      if (requestId !== requestRef.current) return;
      setData({
        count: Number(response.data?.count) || 0,
        submissions: Array.isArray(response.data?.submissions) ? response.data.submissions : [],
      });
      setError(false);
      loadedRef.current = true;
    } catch {
      if (requestId === requestRef.current) setError(true);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useLiveQuery(['intake_notifications', 'enrollments'], load);

  const rows = useMemo(() => data.submissions.flatMap((submission) =>
    submission.students.map((student) => ({ submission, student }))), [data.submissions]);

  const markReviewed = useCallback(async (
    submissionId: string,
    studentId: string,
    studentName: string,
    announce = true,
  ) => {
    const key = `${submissionId}:${studentId}`;
    setReviewingKey(key);
    try {
      await api.patch(`/intake-notifications/${submissionId}/students/${studentId}/review`);
      if (announce) message.success(`${studentName} marcado como revisado`);
      await load();
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'No se pudo marcar la inscripción como revisada');
    } finally {
      setReviewingKey((current) => current === key ? null : current);
    }
  }, [load]);

  const openStudent = (submission: IntakeSubmission, student: IntakeStudent) => {
    setOpen(false);
    setSelected({
      submissionId: submission.id,
      studentId: student.id,
      studentName: student.name,
    });
  };

  const panelContent = (
    <div>
      <div style={{ padding: '13px 16px 11px', borderBottom: '1px solid #eee' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <Text strong style={{ fontSize: 15 }}>Inscripciones web pendientes</Text>
            <div>
              <Text type="secondary" style={{ fontSize: 11 }}>
                {data.count === 1 ? '1 alumno por revisar' : `${data.count} alumnos por revisar`}
              </Text>
            </div>
          </div>
          <Tooltip title="Actualizar">
            <Button
              type="text"
              size="small"
              aria-label="Actualizar inscripciones web pendientes"
              icon={<ReloadOutlined spin={loading && loadedRef.current} />}
              onClick={() => void load()}
            />
          </Tooltip>
        </div>
      </div>

      {error && (
        <Alert
          type="warning"
          showIcon
          message="No se pudo actualizar el listado"
          action={<Button size="small" onClick={() => void load()}>Reintentar</Button>}
          style={{ margin: 12 }}
        />
      )}

      <div style={{ maxHeight: isMobile ? 'calc(78vh - 160px)' : 430, overflowY: 'auto' }}>
        {loading && !loadedRef.current ? (
          <div style={{ padding: 36, textAlign: 'center' }}><Spin size="small" /></div>
        ) : rows.length === 0 ? (
          <div style={{ padding: 30 }}>
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No hay alumnos pendientes de revisar" />
          </div>
        ) : (
          <List
            size="small"
            dataSource={rows}
            renderItem={({ submission, student }) => {
              const key = `${submission.id}:${student.id}`;
              const webReference = submission.webRef ? String(submission.webRef) : '';
              const contact = [submission.primaryContactName, submission.primaryPhone, submission.primaryEmail]
                .filter(Boolean).join(' · ');
              return (
                <List.Item
                  key={key}
                  style={{
                    padding: '12px 16px',
                    alignItems: 'flex-start',
                    background: '#fff8f5',
                    borderLeft: '3px solid #c45d45',
                    borderBottom: '1px solid #f0e8e4',
                  }}
                >
                  <div style={{ width: '100%', minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <Text strong ellipsis style={{ minWidth: 0 }}>{student.name}</Text>
                      <Tag
                        color="volcano"
                        title={webReference ? `Referencia web ${webReference}` : 'Inscripción web'}
                        style={{ marginInlineEnd: 0, flexShrink: 0, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis' }}
                      >
                        {webReference ? `Web #${webReference}` : 'Web'}
                      </Tag>
                    </div>
                    {submission.familyName && submission.familyName !== student.name && (
                      <Text type="secondary" style={{ display: 'block', fontSize: 11 }} ellipsis>
                        Familia: {submission.familyName}
                      </Text>
                    )}
                    <div style={{ marginTop: 6 }}>
                      {(student.services || []).map((service) => (
                        <Tag key={service.id} color="purple" style={{ marginBottom: 4 }}>{service.name}</Tag>
                      ))}
                    </div>
                    {contact && (
                      <Text type="secondary" style={{ display: 'block', fontSize: 11 }} ellipsis title={contact}>
                        {contact}
                      </Text>
                    )}
                    <Text type="secondary" style={{ display: 'block', fontSize: 10, marginTop: 3 }}>
                      <ClockCircleOutlined /> Recibida el {receivedLabel(submission.createdAt)}
                    </Text>
                    <Space wrap size={6} style={{ marginTop: 9 }}>
                      <Button type="primary" size="small" onClick={() => openStudent(submission, student)}>
                        Revisar ficha
                      </Button>
                      <Popconfirm
                        title={`¿Marcar a ${student.name} como revisado?`}
                        description="El aviso desaparecerá aunque la matrícula siga como preinscrita."
                        okText="Marcar revisado"
                        cancelText="Cancelar"
                        onConfirm={() => markReviewed(submission.id, student.id, student.name)}
                      >
                        <Button
                          size="small"
                          icon={<CheckOutlined />}
                          loading={reviewingKey === key}
                        >
                          Ya revisado
                        </Button>
                      </Popconfirm>
                    </Space>
                  </div>
                </List.Item>
              );
            }}
          />
        )}
      </div>

      {rows.length > 0 && (
        <div style={{ padding: '9px 16px', borderTop: '1px solid #eee' }}>
          <Text type="secondary" style={{ fontSize: 10 }}>
            El aviso se mantiene hasta guardar la revisión o marcar al alumno como revisado.
          </Text>
        </div>
      )}
    </div>
  );

  const trigger = (
    <Tooltip title="Inscripciones web pendientes">
      <Badge count={data.count} overflowCount={99} size="small" offset={[-2, 2]}>
        <Button
          shape="circle"
          aria-label={`Inscripciones web pendientes: ${data.count}`}
          icon={<UserAddOutlined />}
          onClick={isMobile ? () => { setOpen(true); void load(); } : undefined}
        />
      </Badge>
    </Tooltip>
  );

  return (
    <>
      {isMobile ? (
        <>
          {trigger}
          <Drawer
            title="Inscripciones web"
            placement="bottom"
            height="78vh"
            open={open}
            onClose={() => setOpen(false)}
            styles={{ body: { padding: 0, overflow: 'hidden' } }}
          >
            {panelContent}
          </Drawer>
        </>
      ) : (
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          open={open}
          onOpenChange={(nextOpen) => {
            setOpen(nextOpen);
            if (nextOpen) void load();
          }}
          dropdownRender={() => (
            <div style={{
              width: 470,
              maxWidth: 'calc(100vw - 24px)',
              background: '#fff',
              borderRadius: 12,
              boxShadow: '0 18px 48px rgba(30,30,48,.16)',
              overflow: 'hidden',
              border: '1px solid #e9e4e1',
            }}>
              {panelContent}
            </div>
          )}
        >
          {trigger}
        </Dropdown>
      )}

      <InscripcionDrawer
        open={!!selected}
        editingStudentId={selected?.studentId || null}
        onClose={() => setSelected(null)}
        onSaved={() => {
          if (selected) {
            void markReviewed(selected.submissionId, selected.studentId, selected.studentName, false);
          }
        }}
      />
    </>
  );
}
