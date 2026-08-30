import React, { useState, useEffect, useCallback } from 'react'
import { Card, Select, Typography, Space, Spin, Tag, Empty, Row, Col, DatePicker, Button, List } from 'antd'
import { BookOutlined, ArrowLeftOutlined, ReloadOutlined } from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import apiClient from '@services/apiClient'
import { subjectTasksFamilyService, FamilySubject, FamilyHistoryRecord } from '@services/subjectTasksService'
import { Page, PageHeader } from '@/components/ui'

const { Text } = Typography
const { Option } = Select
const { RangePicker } = DatePicker

const LEVEL_CFG = {
  verde: { label: 'Bien', color: '#52c41a' },
  naranja: { label: 'A medias', color: '#faad14' },
  roja: { label: 'Sin realizar', color: '#ff4d4f' },
} as const

interface FamilyChild { id: string; name: string }

export default function FamilySubjectTasksPage({ embedded = false }: { embedded?: boolean }) {
  const [children, setChildren] = useState<FamilyChild[]>([])
  const [selectedChild, setSelectedChild] = useState<string | null>(null)
  const [subjects, setSubjects] = useState<FamilySubject[]>([])
  const [activeSubject, setActiveSubject] = useState<FamilySubject | null>(null)
  const [records, setRecords] = useState<FamilyHistoryRecord[]>([])
  const [loadingChildren, setLoadingChildren] = useState(true)
  const [loadingSubjects, setLoadingSubjects] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>([
    dayjs().startOf('isoWeek'), dayjs().endOf('isoWeek'),
  ])

  useEffect(() => {
    const loadChildren = async () => {
      setLoadingChildren(true)
      try {
        const res = await apiClient.get('/families/my-children')
        const kids: FamilyChild[] = res.data.map((s: any) => ({
          id: s.id,
          name: s.user?.profile ? `${s.user.profile.firstName} ${s.user.profile.lastName}` : 'Alumno',
        }))
        setChildren(kids)
        if (kids.length === 1) setSelectedChild(kids[0].id)
      } catch {
        try {
          const res2 = await apiClient.get('/students/my-children')
          const kids2: FamilyChild[] = res2.data.map((s: any) => ({
            id: s.id,
            name: s.user?.profile ? `${s.user.profile.firstName} ${s.user.profile.lastName}` : 'Alumno',
          }))
          setChildren(kids2)
          if (kids2.length === 1) setSelectedChild(kids2[0].id)
        } catch {}
      } finally { setLoadingChildren(false) }
    }
    loadChildren()
  }, [])

  useEffect(() => {
    if (!selectedChild) return
    const loadSubjects = async () => {
      setLoadingSubjects(true)
      setActiveSubject(null)
      setRecords([])
      try {
        setSubjects(await subjectTasksFamilyService.getSubjects(selectedChild))
      } catch { setSubjects([]) }
      finally { setLoadingSubjects(false) }
    }
    loadSubjects()
  }, [selectedChild])

  const loadHistory = useCallback(async (subject: FamilySubject, range: [Dayjs, Dayjs], studentId: string) => {
    setLoadingHistory(true)
    try {
      const res = await subjectTasksFamilyService.getHistory(
        studentId, subject.id, range[0].format('YYYY-MM-DD'), range[1].format('YYYY-MM-DD'),
      )
      setRecords(res.records)
    } catch { setRecords([]) }
    finally { setLoadingHistory(false) }
  }, [])

  const openSubject = (s: FamilySubject) => {
    setActiveSubject(s)
    if (selectedChild) loadHistory(s, dateRange, selectedChild)
  }

  const goBack = () => { setActiveSubject(null); setRecords([]) }

  const childSelector = children.length > 1 && (
    <Select style={{ minWidth: 180 }} value={selectedChild} onChange={setSelectedChild} placeholder="Selecciona alumno">
      {children.map((c) => <Option key={c.id} value={c.id}>{c.name}</Option>)}
    </Select>
  )

  if (!activeSubject) {
    const listInner = (
      <>
        {!embedded ? (
          <PageHeader
            title="Tareas por Asignatura"
            subtitle="Seguimiento del semáforo de tareas por asignatura"
            icon={<BookOutlined />}
            actions={childSelector}
          />
        ) : (
          <div style={{ marginBottom: 12 }}>{childSelector}</div>
        )}

        {loadingChildren || loadingSubjects ? (
          <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>
        ) : !selectedChild ? (
          <Empty description="Selecciona un alumno para ver sus asignaturas" />
        ) : subjects.length === 0 ? (
          <Empty description="No hay asignaturas registradas para este alumno" />
        ) : (
          <Row gutter={[16, 16]}>
            {subjects.map((s) => (
              <Col key={s.id} xs={24} sm={12} md={8}>
                <Card hoverable style={{ borderRadius: 12, cursor: 'pointer' }} bodyStyle={{ padding: '16px' }} onClick={() => openSubject(s)}>
                  <Tag color="blue" style={{ marginBottom: 8, fontSize: 13, padding: '2px 10px', fontWeight: 600 }}>{s.name}</Tag>
                  <div style={{ fontSize: 12, color: '#8c8c8c', marginTop: 6 }}>Prof. {s.teacherName}</div>
                </Card>
              </Col>
            ))}
          </Row>
        )}
      </>
    )
    return embedded ? listInner : <Page maxWidth={900}>{listInner}</Page>
  }

  return (
    <div style={{ padding: '16px 20px', maxWidth: 700, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <Button icon={<ArrowLeftOutlined />} onClick={goBack}>Asignaturas</Button>
        <Tag color="blue" style={{ fontSize: 15, padding: '4px 14px', fontWeight: 700 }}>{activeSubject.name}</Tag>
        {childSelector}
      </div>

      <Card bodyStyle={{ padding: '10px 16px' }} style={{ marginBottom: 12, borderRadius: 8 }}>
        <Row gutter={[12, 8]} align="middle">
          <Col xs={24} sm={14} md={10}>
            <Space direction="vertical" style={{ width: '100%' }} size={2}>
              <Text style={{ fontSize: 12, color: '#8c8c8c' }}>Rango de fechas</Text>
              <RangePicker
                style={{ width: '100%' }}
                value={dateRange}
                onChange={(dates) => {
                  if (dates && dates[0] && dates[1] && selectedChild) {
                    const r: [Dayjs, Dayjs] = [dates[0], dates[1]]
                    setDateRange(r)
                    loadHistory(activeSubject, r, selectedChild)
                  }
                }}
                format="DD/MM/YYYY"
                allowClear={false}
                presets={[
                  { label: 'Esta semana', value: [dayjs().startOf('isoWeek'), dayjs().endOf('isoWeek')] },
                  { label: 'Semana pasada', value: [dayjs().subtract(1, 'week').startOf('isoWeek'), dayjs().subtract(1, 'week').endOf('isoWeek')] },
                  { label: 'Este mes', value: [dayjs().startOf('month'), dayjs().endOf('month')] },
                ]}
              />
            </Space>
          </Col>
          <Col>
            <Button icon={<ReloadOutlined />} style={{ marginTop: 18 }} loading={loadingHistory}
              onClick={() => selectedChild && loadHistory(activeSubject, dateRange, selectedChild)} />
          </Col>
        </Row>
      </Card>

      <Card bodyStyle={{ padding: 0 }} style={{ borderRadius: 8, overflow: 'hidden' }}>
        {loadingHistory ? (
          <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>
        ) : records.length === 0 ? (
          <Empty style={{ padding: 48 }} description="No hay registros en este período" />
        ) : (
          <List
            dataSource={records}
            renderItem={(r) => {
              const cfg = LEVEL_CFG[r.level]
              return (
                <List.Item style={{ padding: '12px 20px' }}>
                  <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                    <Text strong>{dayjs(r.date).format('dddd, DD/MM/YYYY')}</Text>
                    <Space>
                      <Tag color={cfg.color}>{cfg.label}</Tag>
                      {r.notes && <Text type="secondary" style={{ fontSize: 12 }}>{r.notes}</Text>}
                    </Space>
                  </Space>
                </List.Item>
              )
            }}
          />
        )}
      </Card>
    </div>
  )
}
