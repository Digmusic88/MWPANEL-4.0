import apiClient from './apiClient'

export interface AdminLevelDistribution {
  infantil: number
  primaria: number
  secundaria: number
  other: number
}

export interface AdminStats {
  totalStudents: number
  totalTeachers: number
  totalClasses: number
  totalSubjects: number
  completedEvaluations: number
  pendingEvaluations: number
  averageGrade: number | null // escala canónica 0–100
  gradedStudents: number
  levelDistribution: AdminLevelDistribution
  academicYear: string | null
  lastUpdated: string
}

export interface AdminBackupInfo {
  filename: string
  size: string // formateado por el backend, ej. "12.3 MB"
  created: string
  type: string
  localPath: string
}

export interface AdminBackupStatus {
  isRunning: boolean
  lastBackup?: string
  totalBackups: number
  totalSize: string // formateado por el backend, ej. "1.2 GB"
  recentBackups: AdminBackupInfo[]
}

export interface AdminRecentActivityItem {
  type: string
  title: string
  description: string
  timestamp: string
  icon?: string
  color?: string
}

export interface CenterStats {
  overview: { students: number; teachers: number; families: number; groups: number; academicYear: string | null }
  attendance: { records: number; studentsCovered: number; attendanceRate: number; unjustifiedAbsences: number; justifiedAbsences: number; lateArrivals: number }
  grades: { records: number; studentsCovered: number; averageGrade: number | null; published: number; pending: number }
  activity: { resources: number; blogPosts: number; upcomingEvents: number; activeMeetings: number; openStaffTasks: number }
  levels: Array<{ name: string; students: number }>
  groups: Array<{ name: string; students: number }>
  generatedAt: string
}

export const adminDashboardService = {
  async getStats(): Promise<AdminStats> {
    const res = await apiClient.get('/dashboard/stats')
    return res.data
  },
  async getBackupStatus(): Promise<AdminBackupStatus> {
    const res = await apiClient.get('/settings/backup/status')
    return res.data
  },
  async getRecentActivity(): Promise<AdminRecentActivityItem[]> {
    const res = await apiClient.get('/students/admin/recent-activity')
    return res.data
  },
  async getCenterStats(): Promise<CenterStats> {
    const res = await apiClient.get('/dashboard/center-stats')
    return res.data
  },
}

export default adminDashboardService
