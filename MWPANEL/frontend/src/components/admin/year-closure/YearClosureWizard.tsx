import React, { useEffect, useRef, useState } from 'react'
import {
  Modal,
  Steps,
  Button,
  Alert,
  Checkbox,
  Select,
  Form,
  DatePicker,
  Input,
  Result,
  Space,
  Spin,
  Typography,
  Descriptions,
  Tag,
  Divider,
  List,
  message,
} from 'antd'
import {
  CheckCircleOutlined,
  FileTextOutlined,
  CopyOutlined,
  ThunderboltOutlined,
  LockOutlined,
  FlagOutlined,
} from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import { SectionCard } from '@/components/ui'
import { useAcademicYear } from '@/contexts/AcademicYearContext'
import yearClosureService, { HandoverYear, HandoverState, CreateYearDto, SecretariaYearStatus } from '@/services/yearClosureService'
import { SECRETARIA_PUBLIC_URL } from '@/config/external'

const { Text, Paragraph } = Typography
const { RangePicker } = DatePicker

export interface YearClosureWizardProps {
  open: boolean
  sourceYear: HandoverYear
  onClose: () => void
  onCompleted?: () => void
}

interface CloneResult {
  classGroups?: number
  subjectAssignments?: number
  teachingAssignments?: number
  students?: number
  memberships?: number
  scheduleSessions?: number
  status?: 'draft'
  capabilitiesEnabled?: boolean
  warnings?: string[]
}

interface CloseResult {
  archived: boolean
  expediente?: { students: number; records: number }
}

/** Deriva el nombre sugerido para el próximo año a partir del nombre del año origen (p.ej. "2025-2026" → "2026-2027"). */
function suggestNextYearName(name: string): string {
  const m = name.match(/(\d{4})\s*[-/]\s*(\d{2,4})/)
  if (m) {
    const y1 = parseInt(m[1], 10) + 1
    if (m[2].length === 4) {
      const y2 = parseInt(m[2], 10) + 1
      return `${y1}-${y2}`
    }
    const y2 = (y1 + 1) % 100
    return `${y1}-${String(y2).padStart(2, '0')}`
  }
  return `${name} (nuevo)`
}

/** Primer paso NO hecho a partir del estado derivado. Si no hay ningún año destino todavía
 * (traspaso completamente nuevo), arranca en el paso de Resumen (0) para dar contexto. */
function computeInitialStep(state: HandoverState): number {
  if (!state.target) return 0
  if (!state.step1Done) return 1
  if (!state.step2Done) return 2
  if (!state.step3Done) return 3
  if (!state.step4Done) return 4
  return 5
}

/** Tras completar una acción, siguiente paso natural del asistente. */
function computeNextStep(state: HandoverState): number {
  if (!state.step1Done) return 1
  if (!state.step2Done) return 2
  if (!state.step3Done) return 3
  if (!state.step4Done) return 4
  return 5
}

const errMsg = (err: any, fallback: string) => err?.response?.data?.message || fallback

export const YearClosureWizard: React.FC<YearClosureWizardProps> = ({ open, sourceYear, onClose, onCompleted }) => {
  const { refetchCurrent, refetchAll } = useAcademicYear()

  const [current, setCurrent] = useState(0)
  const [targetId, setTargetId] = useState<string | undefined>(undefined)
  const [state, setState] = useState<HandoverState | null>(null)
  const [secretariaStatus, setSecretariaStatus] = useState<SecretariaYearStatus | null>(null)
  const [loadingState, setLoadingState] = useState(false)

  // Paso 1 - crear/seleccionar
  const [years, setYears] = useState<HandoverYear[]>([])
  const [createMode, setCreateMode] = useState<'select' | 'create'>('create')
  const [selectedExistingId, setSelectedExistingId] = useState<string | undefined>(undefined)
  const [createForm] = Form.useForm()
  const [creating, setCreating] = useState(false)

  // Paso 2 - clonar
  const [cloning, setCloning] = useState(false)
  const [cloneResult, setCloneResult] = useState<CloneResult | null>(null)

  // Paso 3 - activar
  const [activating, setActivating] = useState(false)

  // Paso 4 - cerrar
  const [confirmClose, setConfirmClose] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeResult, setCloseResult] = useState<CloseResult | null>(null)

  const disabledLockdownRef = useRef(false)

  const resetWizardLocalState = () => {
    setCurrent(0)
    setTargetId(undefined)
    setState(null)
    setSecretariaStatus(null)
    setCreateMode('create')
    setSelectedExistingId(undefined)
    createForm.resetFields()
    setCloneResult(null)
    setConfirmClose(false)
    setCloseResult(null)
    disabledLockdownRef.current = false
  }

  useEffect(() => {
    if (!open || !targetId) {
      setSecretariaStatus(null)
      return
    }
    yearClosureService.getSecretariaStatus(targetId)
      .then(setSecretariaStatus)
      .catch(() => setSecretariaStatus({ available: false, linked: false, matchedByName: false, ambiguous: false, conflict: false, secretariaYear: null }))
  }, [open, targetId])

  const refreshState = async (nextTargetId?: string): Promise<HandoverState> => {
    setLoadingState(true)
    try {
      const effectiveTargetId = nextTargetId !== undefined ? nextTargetId : targetId
      const s = await yearClosureService.getHandoverState(sourceYear.id, effectiveTargetId)
      setState(s)
      if (s.target && !effectiveTargetId) {
        setTargetId(s.target.id)
      }
      return s
    } finally {
      setLoadingState(false)
    }
  }

  const loadYears = async () => {
    try {
      const all = await yearClosureService.getYears()
      setYears(all)
    } catch {
      // no bloquear el asistente si falla la carga de años existentes
    }
  }

  // Al abrir el asistente: reset + cargar estado y colocar en el primer paso no hecho.
  useEffect(() => {
    if (!open) return
    resetWizardLocalState()
    // Persistir el traspaso en curso: si el admin activa el año nuevo y recarga la página,
    // el asistente debe reanudar contra este año origen (ya no isCurrent), no contra el nuevo.
    yearClosureService.saveHandover(sourceYear.id)
    ;(async () => {
      await loadYears()
      const s = await refreshState(undefined)
      setCurrent(computeInitialStep(s))
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sourceYear.id])

  // Al llegar al paso Fin tras un cierre exitoso EN ESTA SESIÓN del asistente: desactivar
  // Modo Cierre una única vez. Se exige `closeResult` (solo lo fija un closeYear exitoso) además
  // de current === 5, para no auto-desactivar el Modo Cierre al reabrir el asistente sobre un
  // paso Fin "heredado" de un cierre anterior (resetWizardLocalState limpia closeResult y current
  // en cada apertura).
  useEffect(() => {
    if (!open) return
    if (current === 5 && closeResult && !disabledLockdownRef.current) {
      disabledLockdownRef.current = true
      yearClosureService.disableClosureLockdown().catch(() => {
        // El traspaso se completó pero la desactivación automática falló: avisar para que
        // el admin lo desactive manualmente y no deje bloqueados a profesores/alumnos/familias.
        message.warning(
          'El traspaso se completó, pero no se pudo desactivar el Modo Cierre automáticamente. Desactívalo manualmente desde Ajustes → Modo Cierre.',
        )
      })
    }
  }, [open, current, closeResult])

  const handleClose = () => {
    onClose()
  }

  // --- Paso 1: crear / seleccionar año destino ---
  const handleCreateYear = async () => {
    try {
      const values = await createForm.validateFields()
      const [startDate, endDate] = values.range as [Dayjs, Dayjs]
      const dto: CreateYearDto = {
        name: values.name,
        startDate: startDate.format('YYYY-MM-DD'),
        endDate: endDate.format('YYYY-MM-DD'),
      }
      setCreating(true)
      const created = await yearClosureService.createYear(dto)
      const s = await refreshState(created.id)
      setCurrent(computeNextStep(s))
    } catch (err: any) {
      if (err?.errorFields) return // fallo de validación del form, no de la API
      message.error(errMsg(err, 'No se pudo crear el próximo año académico'))
    } finally {
      setCreating(false)
    }
  }

  const handleSelectExisting = async () => {
    if (!selectedExistingId) return
    setCreating(true)
    try {
      const s = await refreshState(selectedExistingId)
      setCurrent(computeNextStep(s))
    } catch (err: any) {
      message.error(errMsg(err, 'No se pudo seleccionar el año destino'))
    } finally {
      setCreating(false)
    }
  }

  // --- Paso 2: clonar estructura ---
  const handleCloneStructure = async () => {
    if (!targetId) return
    setCloning(true)
    try {
      const result = await yearClosureService.cloneStructure(targetId, sourceYear.id)
      setCloneResult(result)
      const s = await refreshState(targetId)
      setCurrent(computeNextStep(s))
    } catch (err: any) {
      message.error(errMsg(err, 'No se pudo clonar la estructura del año'))
    } finally {
      setCloning(false)
    }
  }

  // --- Paso 3: activar ---
  const handleActivate = async () => {
    if (!targetId) return
    setActivating(true)
    try {
      await yearClosureService.activateYear(targetId)
      await Promise.all([refetchAll(), refetchCurrent()])
      const s = await refreshState(targetId)
      setCurrent(computeNextStep(s))
    } catch (err: any) {
      message.error(errMsg(err, 'No se pudo activar el nuevo año académico'))
    } finally {
      setActivating(false)
    }
  }

  // --- Paso 4: cerrar (irreversible) ---
  const handleCloseYear = async () => {
    setClosing(true)
    try {
      // Modo Cierre se activa justo antes de archivar, dentro del mismo handler.
      await yearClosureService.enableClosureLockdown()
      const result = await yearClosureService.closeYear(sourceYear.id)
      setCloseResult(result)
      // El año antiguo ya está archivado: el traspaso persistido deja de ser necesario.
      yearClosureService.clearHandover()
      const s = await refreshState(targetId)
      setCurrent(computeNextStep(s))
    } catch (err: any) {
      // El cierre falló tras haber activado Modo Cierre: revertirlo en la medida de lo posible
      // para no dejar a profesores/alumnos/familias bloqueados sin indicación.
      try {
        await yearClosureService.disableClosureLockdown()
        message.error('No se pudo cerrar y archivar el año. Se ha revertido el Modo Cierre; inténtalo de nuevo.')
      } catch {
        message.error(
          errMsg(err, 'No se pudo cerrar y archivar el año anterior') +
            '. Además, no se pudo revertir el Modo Cierre automáticamente: puede seguir activo y debe desactivarlo manualmente desde Ajustes.',
        )
      }
    } finally {
      setClosing(false)
    }
  }

  const handleFinish = () => {
    yearClosureService.clearHandover()
    onCompleted?.()
    onClose()
  }

  const handleGoToEnrollment = () => {
    yearClosureService.clearHandover()
    onCompleted?.()
    onClose()
    window.open(SECRETARIA_PUBLIC_URL, '_blank', 'noopener,noreferrer')
  }

  const stepItems = [
    { title: 'Resumen', icon: <FileTextOutlined /> },
    { title: 'Crear', icon: <CopyOutlined /> },
    { title: 'Clonar', icon: <CopyOutlined /> },
    { title: 'Activar', icon: <ThunderboltOutlined /> },
    { title: 'Cerrar', icon: <LockOutlined /> },
    { title: 'Fin', icon: <FlagOutlined /> },
  ]

  const target = state?.target ?? null
  const selectableYears = years.filter((y) => y.id !== sourceYear.id && !y.isArchived)

  const nextDisabled = (() => {
    if (current === 0) return false
    if (current === 1) return !state?.step1Done
    if (current === 2) return !state?.step2Done
    if (current === 3) return !state?.step3Done
    if (current === 4) return !state?.step4Done
    return true
  })()

  const renderStepBody = () => {
    if (loadingState && current !== 0) {
      return (
        <div style={{ padding: '48px 0', textAlign: 'center' }}>
          <Spin />
        </div>
      )
    }

    switch (current) {
      case 0:
        return (
          <SectionCard title="Traspaso de año académico" bordered={false}>
            <Paragraph>
              Este asistente guía el traspaso completo de curso: crear el próximo año, clonar su
              estructura (grupos, asignaturas y tutorías, <Text strong>sin alumnos</Text> — se
              matriculan después), activarlo como año actual y, por último, cerrar y archivar el año
              anterior de forma definitiva.
            </Paragraph>
            <Descriptions column={1} size="small" bordered style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Año a cerrar">
                {sourceYear.name} <Tag color="green">Actual</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Año destino">
                {target ? (
                  <>
                    {target.name} {target.isCurrent && <Tag color="green">Actual</Tag>}
                  </>
                ) : (
                  <Text type="secondary">Aún no creado</Text>
                )}
              </Descriptions.Item>
            </Descriptions>
            <Alert
              type="info"
              message="La estructura se clona sin alumnos"
              description="Los grupos, asignaturas y tutorías se copian al año nuevo, pero la matriculación de alumnos se hace después, como paso independiente."
              showIcon
            />
          </SectionCard>
        )

      case 1:
        if (state?.step1Done && target) {
          return (
            <SectionCard title="Crear el próximo año" bordered={false}>
              <Alert type="success" showIcon message={`Ya existe: ${target.name}`} />
            </SectionCard>
          )
        }
        return (
          <SectionCard title="Crear el próximo año" bordered={false}>
            <Space direction="vertical" style={{ width: '100%' }} size="middle">
              {selectableYears.length > 0 && (
                <Alert
                  type="info"
                  showIcon
                  message="Ya hay años creados que podrían ser el destino"
                  description={
                    <Space direction="vertical" style={{ width: '100%' }}>
                      <Select
                        style={{ width: '100%' }}
                        placeholder="Selecciona un año existente"
                        value={selectedExistingId}
                        onChange={(v) => {
                          setSelectedExistingId(v)
                          setCreateMode('select')
                        }}
                        options={selectableYears.map((y) => ({ value: y.id, label: y.name }))}
                        allowClear
                      />
                      <Button
                        type="default"
                        disabled={!selectedExistingId}
                        loading={creating && createMode === 'select'}
                        onClick={handleSelectExisting}
                      >
                        Usar este año como destino
                      </Button>
                    </Space>
                  }
                />
              )}
              <Divider style={{ margin: '4px 0' }}>o crear uno nuevo</Divider>
              <Form
                form={createForm}
                layout="vertical"
                initialValues={{ name: suggestNextYearName(sourceYear.name) }}
                onFinish={handleCreateYear}
              >
                <Form.Item name="name" label="Nombre del año" rules={[{ required: true, message: 'Indica un nombre' }]}>
                  <Input placeholder="p.ej. 2026-2027" />
                </Form.Item>
                <Form.Item
                  name="range"
                  label="Fechas del curso"
                  rules={[{ required: true, message: 'Indica el rango de fechas' }]}
                  initialValue={[
                    dayjs(sourceYear.endDate).add(1, 'day'),
                    dayjs(sourceYear.endDate).add(1, 'year'),
                  ]}
                >
                  <RangePicker style={{ width: '100%' }} />
                </Form.Item>
                <Button type="primary" htmlType="submit" loading={creating && createMode === 'create'}>
                  Crear próximo año
                </Button>
              </Form>
            </Space>
          </SectionCard>
        )

      case 2:
        if (state?.step2Done) {
          return (
            <SectionCard title="Clonar estructura" bordered={false}>
              <Alert type="success" showIcon message="Estructura ya clonada" />
              {state.readiness && (
                <Descriptions size="small" column={2} style={{ marginTop: 16 }}>
                  <Descriptions.Item label="Grupos">{state.readiness.classGroups}</Descriptions.Item>
                  <Descriptions.Item label="Asignaciones">{state.readiness.subjectAssignments}</Descriptions.Item>
                  <Descriptions.Item label="Autorizaciones docentes">{state.readiness.teachingAssignments}</Descriptions.Item>
                  <Descriptions.Item label="Enlazadas">{state.readiness.linkedSubjectAssignments}</Descriptions.Item>
                  <Descriptions.Item label="Periodos">{state.readiness.evaluationPeriods}</Descriptions.Item>
                  <Descriptions.Item label="Tutorías">{state.readiness.tutoringGroups}</Descriptions.Item>
                  <Descriptions.Item label="Estado de preparación">
                    <Tag color={state.readiness.safeDraft ? 'gold' : 'red'}>
                      {state.readiness.safeDraft ? 'Borrador seguro' : 'Revisar enlaces'}
                    </Tag>
                  </Descriptions.Item>
                </Descriptions>
              )}
              {cloneResult && (
                <Alert
                  style={{ marginTop: 12 }}
                  type="info"
                  showIcon
                  message="Estructura preparada sin actividad"
                  description={`${cloneResult.teachingAssignments ?? 0} autorizaciones en borrador, sin alumnos, membresías ni sesiones. Las capacidades docentes permanecen desactivadas hasta su validación.`}
                />
              )}
            </SectionCard>
          )
        }
        return (
          <SectionCard title="Clonar estructura" bordered={false}>
            {state?.readiness && (
              <Alert
                type="warning"
                showIcon
                message="El año destino todavía no se puede activar"
                description={`Estructura actual: ${state.readiness.classGroups} grupos, ${state.readiness.subjectAssignments} asignaciones y ${state.readiness.evaluationPeriods} periodos. Se requiere al menos uno de cada.`}
                style={{ marginBottom: 16 }}
              />
            )}
            <Paragraph>
              Se copiarán al año destino los grupos, asignaturas y tutorías del año actual, remapeando
              los identificadores. Las autorizaciones docentes quedarán enlazadas en borrador y sin
              capacidades. No se clonan alumnos, membresías, sesiones ni calificaciones.
            </Paragraph>
            <Button type="primary" loading={cloning} onClick={handleCloneStructure} disabled={!targetId}>
              Clonar estructura
            </Button>
            {cloneResult && (
              <div style={{ marginTop: 16 }}>
                {Array.isArray(cloneResult.warnings) && cloneResult.warnings.length > 0 && (
                  <Alert
                    type="warning"
                    showIcon
                    message="Avisos del clonado"
                    description={
                      <List size="small" dataSource={cloneResult.warnings} renderItem={(w) => <List.Item>{String(w)}</List.Item>} />
                    }
                  />
                )}
              </div>
            )}
          </SectionCard>
        )

      case 3:
        if (state?.step3Done) {
          return (
            <SectionCard title="Activar el próximo año" bordered={false}>
              <Alert type="success" showIcon message="Año nuevo ya activo" />
            </SectionCard>
          )
        }
        return (
          <SectionCard title="Activar el próximo año" bordered={false}>
            {state?.readiness && !state.readiness.ready && (
              <Alert
                type="error"
                showIcon
                message="Activación bloqueada: estructura incompleta"
                description={`Hay ${state.readiness.classGroups} grupos, ${state.readiness.subjectAssignments} asignaciones (${state.readiness.unlinkedSubjectAssignments} sin autorización docente) y ${state.readiness.evaluationPeriods} periodos. Completa o clona la estructura antes de activar el curso.`}
                style={{ marginBottom: 16 }}
              />
            )}
            {state?.readiness?.ready && state.readiness.safeDraft && (
              <Alert
                type="info"
                showIcon
                message="La estructura se activará como borrador seguro"
                description="No contiene alumnos ni sesiones clonadas. Las capacidades de crear grupos, gestionar membresías y gestionar horarios seguirán desactivadas hasta que Administración valide cada autorización docente."
                style={{ marginBottom: 16 }}
              />
            )}
            {secretariaStatus?.available && !secretariaStatus.linked && (
              <Alert
                type={secretariaStatus.ambiguous || secretariaStatus.conflict ? 'error' : 'warning'}
                showIcon
                message={secretariaStatus.ambiguous || secretariaStatus.conflict
                  ? 'El enlace con Secretaría necesita revisión administrativa'
                  : 'El año todavía no está enlazado con Secretaría'}
                description={secretariaStatus.ambiguous
                  ? 'Hay más de una coincidencia exacta. Secretaría rechazará el enlace hasta resolver la ambigüedad.'
                  : secretariaStatus.conflict
                    ? 'Existe un enlace previo incompatible con el nombre o las fechas del curso. Secretaría no lo sobrescribirá.'
                    : secretariaStatus.matchedByName
                      ? `Secretaría contiene “${secretariaStatus.secretariaYear?.label}” con las mismas fechas, pero falta enlazar su identificador de MW Panel. Usa “Enlazar exacto” en Secretaría.`
                      : 'No se ha encontrado un año con el mismo nombre y las mismas fechas en Secretaría. Créalo antes de enlazar.'}
                style={{ marginBottom: 16 }}
              />
            )}
            {secretariaStatus && !secretariaStatus.available && (
              <Alert
                type="info"
                showIcon
                message="No se pudo comprobar Secretaría"
                description="La comprobación es informativa y no bloquea la activación. Verifica el enlace antes de usar funciones compartidas."
                style={{ marginBottom: 16 }}
              />
            )}
            <Alert
              type="warning"
              showIcon
              message={`El año "${target?.name ?? ''}" pasará a ser el año actual`}
              description="El año que hoy es actual dejará de serlo. Esto es necesario antes de poder cerrarlo y archivarlo en el siguiente paso."
              style={{ marginBottom: 16 }}
            />
            <Button type="primary" loading={activating} onClick={handleActivate} disabled={!targetId || !state?.readiness?.ready}>
              Activar {target?.name ?? ''}
            </Button>
          </SectionCard>
        )

      case 4:
        if (state?.step4Done) {
          return (
            <SectionCard title="Cerrar el año anterior" bordered={false}>
              <Alert type="success" showIcon message="Año anterior ya archivado" />
              {closeResult?.expediente && (
                <Paragraph style={{ marginTop: 12 }}>
                  Expedientes generados: {closeResult.expediente.students} alumnos, {closeResult.expediente.records} registros.
                </Paragraph>
              )}
            </SectionCard>
          )
        }
        return (
          <SectionCard title="Cerrar el año anterior (irreversible)" bordered={false}>
            <Alert
              type="error"
              showIcon
              message="Esta acción es definitiva"
              description={`Se generará el expediente inmutable de "${sourceYear.name}" y quedará archivado. No podrá deshacerse desde el asistente. Mientras se cierra, se activará el Modo Cierre para bloquear temporalmente el resto de secciones a profesores, alumnos y familias.`}
              style={{ marginBottom: 16 }}
            />
            {!state?.step3Done && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 16 }}
                message="Falta activar el año nuevo"
                description="No se puede archivar el año actual hasta que el año destino esté activado (paso anterior)."
              />
            )}
            <Checkbox checked={confirmClose} onChange={(e) => setConfirmClose(e.target.checked)} style={{ marginBottom: 16 }}>
              Entiendo que cerrar y archivar <Text strong>{sourceYear.name}</Text> es definitivo
            </Checkbox>
            <br />
            <Button danger type="primary" loading={closing} disabled={!confirmClose || !state?.step3Done} onClick={handleCloseYear}>
              Cerrar y archivar
            </Button>
          </SectionCard>
        )

      case 5:
        return (
          <Result
            status="success"
            icon={<CheckCircleOutlined />}
            title="Traspaso de año completado"
            subTitle={
              <>
                {target?.name ?? 'El nuevo año'} ya es el año actual y {sourceYear.name} ha quedado
                archivado.
                {closeResult?.expediente && (
                  <>
                    {' '}
                    Expedientes generados: {closeResult.expediente.students} alumnos, {closeResult.expediente.records} registros.
                  </>
                )}
              </>
            }
            extra={[
              <Button type="primary" key="enrollment" onClick={handleGoToEnrollment}>
                Abrir matriculación en Secretaría
              </Button>,
              <Button key="close" onClick={handleFinish}>
                Cerrar
              </Button>,
            ]}
          />
        )

      default:
        return null
    }
  }

  return (
    <Modal
      open={open}
      onCancel={handleClose}
      title="Cerrar curso / Traspaso de año"
      width={760}
      footer={null}
      destroyOnClose
      maskClosable={false}
      closable={!closing}
      keyboard={!closing}
    >
      <Steps current={current} items={stepItems} size="small" style={{ marginBottom: 24 }} />

      {renderStepBody()}

      {current < 5 && (
        <div style={{ marginTop: 24, display: 'flex', justifyContent: 'space-between' }}>
          <Button disabled={current === 0} onClick={() => setCurrent((c) => Math.max(0, c - 1))}>
            Atrás
          </Button>
          <Button type="primary" disabled={nextDisabled} onClick={() => setCurrent((c) => Math.min(5, c + 1))}>
            Siguiente
          </Button>
        </div>
      )}
    </Modal>
  )
}

export default YearClosureWizard
