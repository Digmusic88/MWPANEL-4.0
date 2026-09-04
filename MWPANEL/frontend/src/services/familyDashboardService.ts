import apiClient from './apiClient'
import type { StudentGrades } from '../hooks/useGrades'
import dayjs from 'dayjs'
import { scheduleDisplayTime, scheduleSessionEnd, scheduleSessionStart } from '@/utils/scheduleTime'

// Nota media / tareas pendientes CANÓNICAS vienen de StudentGrades (mismo origen que la página de Calificaciones).
export type FamilyChildGrades = StudentGrades

export interface FamilyChildStats {
  totalEvaluations: number
  completedEvaluations: number
  pendingEvaluations: number
  averageGrade: number
  attendance: number | null
}

export interface FamilyChild {
  id: string
  enrollmentNumber: string
  relationship: string
  user: { profile: { firstName: string; lastName: string } }
  stats: FamilyChildStats
}

export interface FamilyDashboardData {
  family: {
    id: string
    primaryContact: { id: string; profile: { firstName: string; lastName: string } }
    secondaryContact?: { id: string; profile: { firstName: string; lastName: string } } | null
  }
  students: FamilyChild[]
}

export interface FamilyAlert {
  id: string
  alertType: string
  priority: string // 'low' | 'medium' | 'high' | 'critical'
  title: string
  description: string
  isViewed?: boolean
  student?: { id: string; firstName?: string; lastName?: string }
}

export interface FamilyAlertsResponse {
  totalAlerts: number
  unviewedAlerts: number
  criticalAlerts: number
  alerts: FamilyAlert[]
}

export interface FamilyMeetingBooking {
  id: string
  status: string
  slot?: {
    startDatetime: string
    teacher?: { user?: { profile?: { firstName?: string; lastName?: string } } }
  }
  student?: { id: string }
}

export interface FamilyBadges {
  messages: number
  notifications: number
}

export interface FamilyTodayClass {
  id: string
  startTime: string
  endTime: string
  subjectName: string
  teacherName: string
  room: string
}

export const familyDashboardService = {
  async getMyFamily(): Promise<FamilyDashboardData> {
    const res = await apiClient.get('/families/dashboard/my-family')
    return res.data
  },
  async getChildrenGrades(): Promise<FamilyChildGrades[]> {
    const res = await apiClient.get('/grades/family/children')
    return res.data
  },
  async getAlerts(): Promise<FamilyAlertsResponse> {
    const res = await apiClient.get('/families/alerts')
    return res.data
  },
  async getBookings(): Promise<FamilyMeetingBooking[]> {
    const res = await apiClient.get('/family/meetings/bookings')
    return res.data?.bookings ?? []
  },
  async getBadges(): Promise<FamilyBadges> {
    const res = await apiClient.get('/communications/badges')
    return res.data
  },
  async getTodayClasses(studentId: string): Promise<FamilyTodayClass[]> {
    const res = await apiClient.get(`/schedules/family/child/${studentId}`)
    const sessions = Array.isArray(res.data) ? res.data : []
    const today = dayjs().day()
    return sessions
      .filter((session: any) => session.dayOfWeek === today)
      .map((session: any) => {
        const profile = session.subjectAssignment?.teacher?.user?.profile
        return {
          id: session.id,
          startTime: scheduleDisplayTime(scheduleSessionStart(session)),
          endTime: scheduleDisplayTime(scheduleSessionEnd(session)),
          subjectName: session.subjectAssignment?.subject?.name || 'Clase',
          teacherName: [profile?.firstName, profile?.lastName].filter(Boolean).join(' ').trim(),
          room: session.classroom?.name || '',
        }
      })
      .sort((left: FamilyTodayClass, right: FamilyTodayClass) => left.startTime.localeCompare(right.startTime))
  },
}

export default familyDashboardService
