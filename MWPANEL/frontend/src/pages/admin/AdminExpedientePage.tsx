import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Typography,
  Spin,
  message,
  Switch,
  Space,
  Segmented,
  Select,
  Divider,
  Tag,
  Row,
  Col,
} from 'antd'
import { FileTextOutlined, EyeOutlined } from '@ant-design/icons'
import apiClient from '@services/apiClient'
import AcademicRecordsHub from '@/components/academic-records/AcademicRecordsHub'
import useCourses from '@/hooks/useCourses'
import { Page, PageHeader, SectionCard } from '@/components/ui'

const { Title, Text } = Typography

interface StudentLite {
  id: string
  user?: { profile?: { firstName?: string; lastName?: string } }
}

interface FamilyReportVisibilityConfig {
  global: boolean
  byCourse: Record<string, boolean>
  byStudent: Record<string, boolean>
}

type TriState = 'inherit' | 'on' | 'off'

const toTriState = (v: boolean | undefined): TriState => (v === true ? 'on' : v === false ? 'off' : 'inherit')
const triStateToEnabled = (t: TriState): boolean | null => (t === 'on' ? true : t === 'off' ? false : null)

const studentName = (s: StudentLite): string => {
  const first = s.user?.profile?.firstName || ''
  const last = s.user?.profile?.lastName || ''
  return `${first} ${last}`.trim() || 'Alumno'
}

const TRI_OPTIONS = [
  { label: 'Heredar', value: 'inherit' },
  { label: 'Activado', value: 'on' },
  { label: 'Desactivado', value: 'off' },
]

/**
 * Panel admin: visibilidad del boletín (PDF) para las familias (SP-7).
 * Jerarquía de resolución (la más específica gana): por alumno > por curso/grupo > global (por defecto desactivado).
 * Backend: /academic-records/family-report-visibility (ya desplegado).
 */
const FamilyReportVisibilityPanel: React.FC<{ students: StudentLite[] }> = ({ students }) => {
  const { courses, loading: coursesLoading } = useCourses()
  const [config, setConfig] = useState<FamilyReportVisibilityConfig>({ global: false, byCourse: {}, byStudent: {} })
  const [loadingConfig, setLoadingConfig] = useState(true)
  const [savingGlobal, setSavingGlobal] = useState(false)
  const [savingCourseId, setSavingCourseId] = useState<string | null>(null)
  const [selectedStudentId, setSelectedStudentId] = useState<string | undefined>(undefined)
  const [savingStudent, setSavingStudent] = useState(false)
  const [resolvedForStudent, setResolvedForStudent] = useState<boolean | null>(null)
  const [resolvingStudent, setResolvingStudent] = useState(false)

  const fetchConfig = useCallback(async () => {
    setLoadingConfig(true)
    try {
      const res = await apiClient.get('/academic-records/family-report-visibility')
      setConfig({
        global: !!res.data?.global,
        byCourse: res.data?.byCourse || {},
        byStudent: res.data?.byStudent || {},
      })
    } catch {
      message.error('No se pudo cargar la configuración de visibilidad del boletín')
    } finally {
      setLoadingConfig(false)
    }
  }, [])

  useEffect(() => {
    fetchConfig()
  }, [fetchConfig])

  const fetchResolvedForStudent = useCallback(async (studentId: string) => {
    setResolvingStudent(true)
    try {
      const res = await apiClient.get(`/academic-records/family-report-visibility/resolve/${studentId}`)
      setResolvedForStudent(res.data?.enabled === true)
    } catch {
      setResolvedForStudent(null)
    } finally {
      setResolvingStudent(false)
    }
  }, [])

  useEffect(() => {
    if (selectedStudentId) fetchResolvedForStudent(selectedStudentId)
    else setResolvedForStudent(null)
  }, [selectedStudentId, fetchResolvedForStudent])

  const handleGlobalChange = async (checked: boolean) => {
    setSavingGlobal(true)
    const prev = config.global
    setConfig((c) => ({ ...c, global: checked }))
    try {
      await apiClient.put('/academic-records/family-report-visibility/global', { enabled: checked })
      message.success('Visibilidad global del boletín actualizada')
      if (selectedStudentId) fetchResolvedForStudent(selectedStudentId)
    } catch {
      setConfig((c) => ({ ...c, global: prev }))
      message.error('No se pudo actualizar la visibilidad global')
    } finally {
      setSavingGlobal(false)
    }
  }

  const handleCourseChange = async (courseId: string, tri: TriState) => {
    const enabled = triStateToEnabled(tri)
    setSavingCourseId(courseId)
    const prevByCourse = config.byCourse
    setConfig((c) => {
      const byCourse = { ...c.byCourse }
      if (enabled === null) delete byCourse[courseId]
      else byCourse[courseId] = enabled
      return { ...c, byCourse }
    })
    try {
      await apiClient.put(`/academic-records/family-report-visibility/course/${courseId}`, { enabled })
      message.success('Visibilidad del curso actualizada')
      if (selectedStudentId) fetchResolvedForStudent(selectedStudentId)
    } catch {
      setConfig((c) => ({ ...c, byCourse: prevByCourse }))
      message.error('No se pudo actualizar la visibilidad del curso')
    } finally {
      setSavingCourseId(null)
    }
  }

  const handleStudentChange = async (tri: TriState) => {
    if (!selectedStudentId) return
    const enabled = triStateToEnabled(tri)
    setSavingStudent(true)
    const prevByStudent = config.byStudent
    setConfig((c) => {
      const byStudent = { ...c.byStudent }
      if (enabled === null) delete byStudent[selectedStudentId]
      else byStudent[selectedStudentId] = enabled
      return { ...c, byStudent }
    })
    try {
      await apiClient.put(`/academic-records/family-report-visibility/student/${selectedStudentId}`, { enabled })
      message.success('Visibilidad del alumno actualizada')
      fetchResolvedForStudent(selectedStudentId)
    } catch {
      setConfig((c) => ({ ...c, byStudent: prevByStudent }))
      message.error('No se pudo actualizar la visibilidad del alumno')
    } finally {
      setSavingStudent(false)
    }
  }

  const sortedCourses = useMemo(
    () =>
      [...courses].sort((a, b) => {
        const la = a.cycle?.educationalLevel?.name || ''
        const lb = b.cycle?.educationalLevel?.name || ''
        if (la !== lb) return la.localeCompare(lb, 'es')
        const ca = a.cycle?.order ?? 0
        const cb = b.cycle?.order ?? 0
        if (ca !== cb) return ca - cb
        return (a.order ?? 0) - (b.order ?? 0)
      }),
    [courses],
  )

  return (
    <SectionCard title="Visibilidad del boletín para las familias" style={{ marginBottom: 16 }}>
      {loadingConfig ? (
        <Spin />
      ) : (
        <>
          <Space align="center" style={{ marginBottom: 16 }}>
            <Switch checked={config.global} loading={savingGlobal} onChange={handleGlobalChange} />
            <Text>Permitir a las familias descargar el boletín (por defecto)</Text>
          </Space>

          <Divider style={{ margin: '12px 0' }} />

          <Title level={5}>Por curso/grupo</Title>
          {coursesLoading ? (
            <Spin size="small" />
          ) : (
            <Space direction="vertical" style={{ width: '100%' }} size={8}>
              {sortedCourses.map((course) => (
                <Row key={course.id} align="middle" gutter={12}>
                  <Col flex="240px">
                    <Text>{course.name}</Text>
                    {course.cycle?.educationalLevel?.name && (
                      <Text type="secondary" style={{ marginLeft: 6, fontSize: 12 }}>
                        ({course.cycle.educationalLevel.name})
                      </Text>
                    )}
                  </Col>
                  <Col>
                    <Segmented
                      disabled={savingCourseId === course.id}
                      value={toTriState(config.byCourse[course.id])}
                      onChange={(v) => handleCourseChange(course.id, v as TriState)}
                      options={TRI_OPTIONS}
                    />
                  </Col>
                </Row>
              ))}
            </Space>
          )}

          <Divider style={{ margin: '12px 0' }} />

          <Title level={5}>Por alumno</Title>
          <Space wrap style={{ marginBottom: 12 }}>
            <span>Alumno:</span>
            <Select
              style={{ width: 280 }}
              placeholder="Selecciona un alumno"
              showSearch
              optionFilterProp="label"
              value={selectedStudentId}
              onChange={setSelectedStudentId}
              options={students.map((s) => ({ value: s.id, label: studentName(s) }))}
              allowClear
            />
          </Space>
          {selectedStudentId && (
            <Space direction="vertical">
              <Segmented
                disabled={savingStudent}
                value={toTriState(config.byStudent[selectedStudentId])}
                onChange={(v) => handleStudentChange(v as TriState)}
                options={TRI_OPTIONS}
              />
              <Space>
                <Text type="secondary">Estado efectivo para la familia:</Text>
                {resolvingStudent ? (
                  <Spin size="small" />
                ) : (
                  <Tag color={resolvedForStudent ? 'green' : 'red'} icon={<EyeOutlined />}>
                    {resolvedForStudent ? 'Puede descargar el boletín' : 'No puede descargar el boletín'}
                  </Tag>
                )}
              </Space>
            </Space>
          )}
        </>
      )}
    </SectionCard>
  )
}

/**
 * Sección dedicada del Expediente académico (SP-3).
 * Selector de alumno → expediente completo (calificaciones por trimestre,
 * conversión LOMLOE, asistencia y descarga de boletín) vía ExpedienteViewer.
 * Incluye además el panel de control de visibilidad del boletín para familias (SP-7).
 */
const AdminExpedientePage: React.FC = () => {
  const [students, setStudents] = useState<StudentLite[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await apiClient.get('/students')
        if (!cancelled) setStudents(res.data || [])
      } catch {
        if (!cancelled) message.error('No se pudieron cargar los alumnos')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <Page>
      <PageHeader
        icon={<FileTextOutlined />}
        title="Expediente académico"
        subtitle="Consulta el expediente académico de cualquier alumno: calificaciones por trimestre, conversión al sistema LOMLOE, asistencia y descarga del boletín."
      />
      {loading ? (
        <Spin />
      ) : (
        <>
          <AcademicRecordsHub />
          <FamilyReportVisibilityPanel students={students} />
        </>
      )}
    </Page>
  )
}

export default AdminExpedientePage
