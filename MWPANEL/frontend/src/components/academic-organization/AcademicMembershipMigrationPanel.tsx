import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  List,
  Modal,
  Segmented,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import {
  MembershipMigrationIssue,
  MembershipMigrationIssueStatus,
  MembershipMigrationResolutionAction,
  MembershipMigrationResolutionPayload,
  MembershipMigrationResolutionPreview,
  academicOrganizationService,
} from '@/services/academicOrganizationService';

const { Paragraph, Text, Title } = Typography;

interface Props {
  academicYearId?: string;
  onResolved?: () => void | Promise<void>;
}

interface ResolutionFormValues {
  action: MembershipMigrationResolutionAction;
  targetSubjectAssignmentId?: string;
  effectiveFrom?: Dayjs;
  reason: string;
}

const statusLabel: Record<MembershipMigrationIssueStatus, string> = {
  open: 'Pendientes',
  resolved: 'Resueltas',
  ignored_with_reason: 'Descartadas con motivo',
};

const issueReason = (reason: string) =>
  ({
    no_matching_subject_assignment:
      'No existe un grupo docente que reproduzca la asignación legacy',
    multiple_matching_subject_assignments:
      'Hay varios grupos posibles y debe elegirse el correcto',
  })[reason] || reason;

const errorText = (error: any, fallback: string) => {
  const responseMessage = error?.response?.data?.message;
  return Array.isArray(responseMessage)
    ? responseMessage.join('. ')
    : responseMessage || fallback;
};

const newIdempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() ||
  `membership-migration-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const canonicalTupleKey = (issue: MembershipMigrationIssue) =>
  [
    issue.academicYear.id,
    issue.subject.id,
    issue.teacher.id,
    issue.baseClassGroup.id,
  ].join(':');

const AcademicMembershipMigrationPanel: React.FC<Props> = ({
  academicYearId,
  onResolved,
}) => {
  const [form] = Form.useForm<ResolutionFormValues>();
  const [status, setStatus] = useState<MembershipMigrationIssueStatus>('open');
  const [items, setItems] = useState<MembershipMigrationIssue[]>([]);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<MembershipMigrationIssue>();
  const [preview, setPreview] =
    useState<MembershipMigrationResolutionPreview>();

  const load = useCallback(async () => {
    if (!academicYearId) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError(undefined);
    try {
      setItems(
        await academicOrganizationService.membershipMigrationIssues(
          academicYearId,
          status
        )
      );
    } catch (loadError) {
      setError(
        errorText(
          loadError,
          'No se pudieron cargar las incidencias de este curso.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [academicYearId, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const displayedItems = useMemo(() => {
    if (status !== 'open') return items;
    const byTuple = new Map<string, MembershipMigrationIssue>();
    items.forEach(item => {
      const key = canonicalTupleKey(item);
      if (!byTuple.has(key)) byTuple.set(key, item);
    });
    return [...byTuple.values()];
  }, [items, status]);

  const openIssue = async (issue: MembershipMigrationIssue) => {
    setSelected(issue);
    setPreview(undefined);
    setDetailLoading(true);
    try {
      const detail = await academicOrganizationService.membershipMigrationIssue(
        issue.id
      );
      setSelected(detail);
      const compatible = detail.compatibleGroups || [];
      form.setFieldsValue({
        action: compatible.length
          ? 'assign_existing_group'
          : 'reconstruct_missing_group',
        targetSubjectAssignmentId:
          compatible.length === 1 ? compatible[0].id : undefined,
        effectiveFrom: dayjs(detail.academicYear.startDate),
        reason: `Regularización administrativa de pertenencias legacy del curso ${detail.academicYear.name}`,
      });
    } catch (loadError) {
      message.error(
        errorText(loadError, 'No se pudo abrir la incidencia seleccionada.')
      );
      setSelected(undefined);
    } finally {
      setDetailLoading(false);
    }
  };

  const payloadFrom = (
    values: ResolutionFormValues
  ): MembershipMigrationResolutionPayload => ({
    action: values.action,
    ...(values.action === 'assign_existing_group'
      ? { targetSubjectAssignmentId: values.targetSubjectAssignmentId }
      : {}),
    ...(values.action === 'ignore_with_reason'
      ? {}
      : { effectiveFrom: values.effectiveFrom?.format('YYYY-MM-DD') }),
    reason: values.reason.trim(),
  });

  const calculateImpact = async () => {
    if (!selected) return;
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      setPreview(
        await academicOrganizationService.previewMembershipMigrationResolution(
          selected.id,
          payloadFrom(values)
        )
      );
    } catch (previewError) {
      message.error(
        errorText(
          previewError,
          'No se pudo comprobar el impacto de la resolución.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const applyResolution = async () => {
    if (!selected || !preview) return;
    const values = await form.validateFields();
    const payload = payloadFrom(values);
    Modal.confirm({
      title:
        payload.action === 'ignore_with_reason'
          ? '¿Descartar esta incidencia con motivo?'
          : '¿Aplicar la reparación académica?',
      icon: <ExclamationCircleOutlined />,
      width: 'min(620px, calc(100vw - 32px))',
      content:
        payload.action === 'ignore_with_reason' ? (
          <Paragraph>
            No se creará ninguna pertenencia. El registro original y el motivo
            de esta decisión quedarán conservados en auditoría.
          </Paragraph>
        ) : (
          <Paragraph>
            Se resolverán <strong>{preview.affected.issues}</strong> incidencias
            equivalentes y se crearán{' '}
            <strong>{preview.affected.membershipsToCreate}</strong> registros de
            historial en una única operación. Si una parte falla, no se aplicará
            ninguna.
          </Paragraph>
        ),
      okText: 'Confirmar resolución',
      cancelText: 'Volver a revisar',
      okButtonProps: {
        danger: payload.action === 'ignore_with_reason',
      },
      onOk: async () => {
        setSubmitting(true);
        try {
          const result =
            await academicOrganizationService.resolveMembershipMigrationIssue(
              selected.id,
              { ...payload, previewHash: preview.previewHash },
              newIdempotencyKey()
            );
          message.success(
            result.status === 'ignored_with_reason'
              ? 'Incidencia cerrada con su motivo y auditoría.'
              : `${result.issueIds.length} incidencia(s) resueltas conservando el historial.`
          );
          setSelected(undefined);
          setPreview(undefined);
          form.resetFields();
          await load();
          await onResolved?.();
        } catch (resolveError) {
          const stalePreview = resolveError?.response?.data?.preview;
          if (stalePreview) setPreview(stalePreview);
          message.error(
            errorText(
              resolveError,
              'No se pudo resolver la incidencia. No se ha aplicado ningún cambio parcial.'
            )
          );
          throw resolveError;
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  if (!academicYearId) {
    return <Empty description='Selecciona un curso académico' />;
  }

  return (
    <Space direction='vertical' size='middle' style={{ width: '100%' }}>
      <Card>
        <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              Resolución de pertenencias legacy
            </Title>
            <Text type='secondary'>
              Repara la fuente académica canónica sin borrar el registro
              original ni reactivar cuentas inactivas.
            </Text>
          </div>
          <Space wrap>
            <Segmented
              aria-label='Estado de las incidencias'
              value={status}
              onChange={value =>
                setStatus(value as MembershipMigrationIssueStatus)
              }
              options={(
                Object.keys(statusLabel) as MembershipMigrationIssueStatus[]
              ).map(value => ({ value, label: statusLabel[value] }))}
            />
            <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
              Actualizar
            </Button>
          </Space>
        </Space>
      </Card>

      {error && (
        <Alert
          type='error'
          showIcon
          message={error}
          action={
            <Button size='small' onClick={load}>
              Reintentar
            </Button>
          }
        />
      )}

      <Table
        rowKey='id'
        loading={loading}
        dataSource={displayedItems}
        pagination={{ pageSize: 10, showSizeChanger: true }}
        scroll={{ x: 980 }}
        locale={{
          emptyText: (
            <Empty
              description={
                status === 'open'
                  ? 'No hay incidencias pendientes en este curso'
                  : `No hay incidencias ${statusLabel[status].toLowerCase()}`
              }
            />
          ),
        }}
        columns={[
          {
            title: status === 'open' ? 'Alumnado afectado' : 'Alumno',
            key: 'student',
            width: 220,
            render: (_, issue) =>
              status === 'open' ? (
                <Space direction='vertical' size={2}>
                  <Text strong>
                    {issue.equivalentStudentCount ||
                      issue.equivalentOpenIssueCount ||
                      1}{' '}
                    alumno(s)
                  </Text>
                  <Text type='secondary'>
                    Abre la revisión para ver la lista
                  </Text>
                  {Boolean(issue.equivalentInactiveStudentCount) && (
                    <Tag color='orange'>
                      {issue.equivalentInactiveStudentCount} cuenta(s)
                      inactiva(s) · solo historial
                    </Tag>
                  )}
                </Space>
              ) : (
                <Space direction='vertical' size={2}>
                  <Text>{issue.student.name}</Text>
                  <Tag color={issue.student.accountActive ? 'green' : 'orange'}>
                    {issue.student.accountActive
                      ? 'Cuenta activa'
                      : 'Cuenta inactiva · solo historial'}
                  </Tag>
                </Space>
              ),
          },
          {
            title: 'Contexto original',
            key: 'context',
            render: (_, issue) => (
              <Space direction='vertical' size={2}>
                <Text strong>{issue.subject.name}</Text>
                <Text type='secondary'>
                  {issue.subject.courseName || 'Curso no disponible'} ·{' '}
                  {issue.baseClassGroup.name}
                </Text>
                <Text type='secondary'>{issue.teacher.name}</Text>
              </Space>
            ),
          },
          {
            title: 'Diagnóstico',
            key: 'diagnosis',
            render: (_, issue) => (
              <Space direction='vertical' size={4}>
                <Text>{issueReason(issue.reason)}</Text>
                {status === 'open' && (
                  <Tag color='gold'>
                    {issue.equivalentOpenIssueCount || 1} caso(s) equivalentes
                  </Tag>
                )}
                <Text type='secondary'>
                  {issue.compatibleGroups?.length || 0} grupo(s) exactos
                  disponibles
                </Text>
              </Space>
            ),
          },
          {
            title: 'Estado',
            key: 'status',
            width: 150,
            render: (_, issue) => (
              <Tag
                color={
                  issue.status === 'open'
                    ? 'gold'
                    : issue.status === 'resolved'
                      ? 'green'
                      : 'default'
                }
              >
                {issue.status === 'open'
                  ? 'Pendiente'
                  : issue.status === 'resolved'
                    ? 'Resuelta'
                    : 'Descartada con motivo'}
              </Tag>
            ),
          },
          {
            title: 'Acción',
            key: 'action',
            width: 150,
            fixed: 'right',
            render: (_, issue) => (
              <Button
                type={issue.status === 'open' ? 'primary' : 'default'}
                icon={<SafetyCertificateOutlined />}
                onClick={() => openIssue(issue)}
              >
                {issue.status === 'open' ? 'Revisar' : 'Ver detalle'}
              </Button>
            ),
          },
        ]}
      />

      <Drawer
        title='Resolver pertenencia legacy'
        open={Boolean(selected)}
        onClose={() => {
          if (submitting) return;
          setSelected(undefined);
          setPreview(undefined);
          form.resetFields();
        }}
        width='min(720px, 100vw)'
        destroyOnClose
      >
        {detailLoading || !selected ? (
          <div
            style={{ minHeight: 240, display: 'grid', placeItems: 'center' }}
          >
            <Spin size='large' />
          </div>
        ) : (
          <Space direction='vertical' size='large' style={{ width: '100%' }}>
            <Descriptions bordered size='small' column={1}>
              <Descriptions.Item label='Alumno'>
                <Space wrap>
                  {selected.student.name}
                  <Tag
                    color={selected.student.accountActive ? 'green' : 'orange'}
                  >
                    {selected.student.accountActive
                      ? 'Cuenta activa'
                      : 'Cuenta inactiva'}
                  </Tag>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label='Asignatura y curso'>
                {selected.subject.name} ·{' '}
                {selected.subject.courseName || 'curso no disponible'}
              </Descriptions.Item>
              <Descriptions.Item label='Grupo base'>
                {selected.baseClassGroup.name}
              </Descriptions.Item>
              <Descriptions.Item label='Profesor original'>
                {selected.teacher.name}
              </Descriptions.Item>
              <Descriptions.Item label='Carga semanal original'>
                {selected.weeklyHours} h
              </Descriptions.Item>
              <Descriptions.Item label='Curso académico'>
                {selected.academicYear.name} ·{' '}
                {dayjs(selected.academicYear.startDate).format('DD/MM/YYYY')}–
                {dayjs(selected.academicYear.endDate).format('DD/MM/YYYY')}
              </Descriptions.Item>
              <Descriptions.Item label='Origen'>
                {issueReason(selected.reason)}
              </Descriptions.Item>
            </Descriptions>

            {selected.status !== 'open' ? (
              <Alert
                type='success'
                showIcon
                message='Esta incidencia ya está cerrada'
                description='El registro original se conserva para trazabilidad. Consulta la pestaña Auditoría para ver la decisión completa.'
              />
            ) : (
              <>
                <Alert
                  type='info'
                  showIcon
                  message={`${selected.equivalentIssues?.length || 1} caso(s) comparten exactamente este contexto`}
                  description='Al reconstruir o asignar un grupo se resolverán juntos para evitar grupos y autorizaciones duplicados.'
                />
                <List
                  size='small'
                  header='Alumnado incluido en la reparación agrupada'
                  bordered
                  dataSource={selected.equivalentIssues || [selected]}
                  renderItem={issue => (
                    <List.Item>
                      <Space wrap>
                        <Text>{issue.student.name}</Text>
                        {!issue.student.accountActive && (
                          <Tag color='orange'>Inactiva · no se reactivará</Tag>
                        )}
                      </Space>
                    </List.Item>
                  )}
                />

                <Form
                  form={form}
                  layout='vertical'
                  onValuesChange={() => setPreview(undefined)}
                >
                  <Form.Item
                    name='action'
                    label='Resolución administrativa'
                    rules={[{ required: true }]}
                  >
                    <Select
                      options={[
                        {
                          value: 'assign_existing_group',
                          label: 'Asignar a un grupo canónico existente',
                          disabled: !(selected.compatibleGroups || []).length,
                        },
                        {
                          value: 'reconstruct_missing_group',
                          label:
                            'Reconstruir autorización y grupo histórico ausentes',
                          disabled: Boolean(
                            (selected.compatibleGroups || []).length
                          ),
                        },
                        {
                          value: 'ignore_with_reason',
                          label:
                            'Cerrar sin crear pertenencia (requiere justificación)',
                        },
                      ]}
                    />
                  </Form.Item>

                  <Form.Item noStyle shouldUpdate>
                    {({ getFieldValue }) => {
                      const action = getFieldValue(
                        'action'
                      ) as MembershipMigrationResolutionAction;
                      return (
                        <>
                          {action === 'assign_existing_group' && (
                            <Form.Item
                              name='targetSubjectAssignmentId'
                              label='Grupo docente canónico'
                              rules={[{ required: true }]}
                            >
                              <Select
                                showSearch
                                optionFilterProp='label'
                                options={(selected.compatibleGroups || []).map(
                                  group => ({
                                    value: group.id,
                                    label: `${group.subjectName} · ${group.courseName || 'curso no disponible'} · ${group.name} · ${group.teacherName}`,
                                  })
                                )}
                              />
                            </Form.Item>
                          )}
                          {action !== 'ignore_with_reason' && (
                            <Form.Item
                              name='effectiveFrom'
                              label='Fecha efectiva de entrada'
                              rules={[{ required: true }]}
                              extra='Debe pertenecer al curso académico original. En un curso terminado se cerrará el historial al día posterior a su fin.'
                            >
                              <DatePicker
                                format='DD/MM/YYYY'
                                style={{ width: '100%' }}
                                minDate={dayjs(selected.academicYear.startDate)}
                                maxDate={dayjs(selected.academicYear.endDate)}
                              />
                            </Form.Item>
                          )}
                        </>
                      );
                    }}
                  </Form.Item>

                  <Form.Item
                    name='reason'
                    label='Motivo administrativo'
                    rules={[
                      { required: true },
                      {
                        min: 10,
                        message: 'Escribe un motivo de al menos 10 caracteres.',
                      },
                    ]}
                    extra='Se conserva en la incidencia, en cada pertenencia creada y en la auditoría inmutable.'
                  >
                    <Input.TextArea rows={3} maxLength={1000} showCount />
                  </Form.Item>
                </Form>

                <Button
                  block
                  icon={<WarningOutlined />}
                  onClick={calculateImpact}
                  loading={submitting}
                >
                  Comprobar impacto y compatibilidad
                </Button>

                {preview && (
                  <Card
                    title='Comprobación previa'
                    extra={
                      preview.canConfirm ? (
                        <Tag color='green' icon={<CheckCircleOutlined />}>
                          Preparada
                        </Tag>
                      ) : (
                        <Tag color='red' icon={<WarningOutlined />}>
                          Bloqueada
                        </Tag>
                      )
                    }
                  >
                    <Descriptions size='small' column={1}>
                      <Descriptions.Item label='Incidencias'>
                        {preview.affected.issues}
                      </Descriptions.Item>
                      <Descriptions.Item label='Alumnos únicos'>
                        {preview.affected.students}
                      </Descriptions.Item>
                      <Descriptions.Item label='Historiales a crear'>
                        {preview.affected.membershipsToCreate}
                      </Descriptions.Item>
                      <Descriptions.Item label='Reconstrucción'>
                        {preview.affected.createsTeachingGroup
                          ? 'Creará una autorización y un grupo, sin sesiones horarias'
                          : 'Usará un grupo existente'}
                      </Descriptions.Item>
                    </Descriptions>
                    <Space
                      direction='vertical'
                      size='small'
                      style={{ width: '100%', marginTop: 12 }}
                    >
                      {preview.warnings.map((warning, index) => (
                        <Alert
                          key={`${index}-${warning}`}
                          type='warning'
                          showIcon
                          message={warning}
                        />
                      ))}
                      {preview.blockers.map((blocker, index) => (
                        <Alert
                          key={`${blocker.code}-${blocker.studentId || index}`}
                          type='error'
                          showIcon
                          message={blocker.message}
                          description={blocker.studentName}
                        />
                      ))}
                    </Space>
                  </Card>
                )}

                <Button
                  type='primary'
                  block
                  size='large'
                  disabled={!preview?.canConfirm}
                  loading={submitting}
                  onClick={applyResolution}
                >
                  Confirmar resolución comprobada
                </Button>
              </>
            )}
          </Space>
        )}
      </Drawer>
    </Space>
  );
};

export default AcademicMembershipMigrationPanel;
