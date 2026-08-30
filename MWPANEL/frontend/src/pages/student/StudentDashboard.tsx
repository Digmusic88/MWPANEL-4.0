/**
 * @archivo: StudentDashboard.tsx
 * @función: Host del área de estudiante. El routing vive en StudentRoutes.tsx; el landing en
 *   components/student/dashboard/StudentDashboardHome.tsx.
 */
import React from 'react'
import StudentRoutes from './StudentRoutes'

const StudentDashboard: React.FC = () => <StudentRoutes />

export default StudentDashboard
