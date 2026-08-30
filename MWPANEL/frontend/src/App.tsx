import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from '@store/authStore'
import { AcademicYearProvider } from '@/contexts/AcademicYearContext'
import GlobalErrorBoundary from '@components/common/GlobalErrorBoundary'
import LoginPage from '@pages/auth/LoginPage'
import DashboardLayout from '@components/layout/DashboardLayout'
import AdminDashboard from '@pages/admin/AdminDashboard'
import TeacherDashboard from '@pages/teacher/TeacherDashboard'
import StudentDashboard from '@pages/student/StudentDashboard'
import FamilyDashboard from '@pages/family/FamilyDashboard'
import LoadingPage from '@components/common/LoadingPage'
import RedirectingMessage from '@components/common/RedirectingMessage'
import { UserRole } from '@/types/user'
// Blog pages - public access
import BlogListPage from '@pages/blog/BlogListPage'
import BlogDetailPage from '@pages/blog/BlogDetailPage'
import MediaGalleryPage from '@pages/blog/MediaGalleryPage'
import InstagramBlogPage from '@pages/blog/InstagramBlogPage'
const AppContent = () => {
  const { user, isLoading, isAuthenticated, checkAuth } = useAuthStore()

  // Initialize authentication on app start
  useEffect(() => {
    checkAuth().catch(error => {
      console.error('Auth initialization failed:', error)
    })
  }, [])

  // Show loading while checking authentication
  if (isLoading) {
    return <LoadingPage />
  }

  // Redirect to dashboard based on user role
  const getDashboardPath = (role: UserRole) => {
    switch (role) {
      case UserRole.ADMIN:
        return '/admin'
      case UserRole.TEACHER:
        return '/teacher'
      case UserRole.STUDENT:
        return '/student'
      case UserRole.FAMILY:
        return '/family'
      default:
        return '/login'
    }
  }


  return (
    <>
      <Routes>
          {/* Public routes */}
          <Route 
            path="/login" 
            element={
              isAuthenticated && user?.role ? 
                <Navigate to={getDashboardPath(user.role)} replace /> : 
                <LoginPage />
            } 
          />

          {/* Blog routes - public access */}
          <Route path="/blog" element={<InstagramBlogPage />} />
          <Route path="/blog/classic" element={<BlogListPage />} />
          <Route path="/blog/post/:slug" element={<BlogDetailPage />} />
          <Route path="/blog/category/:categorySlug" element={<BlogListPage />} />
          <Route path="/blog/galeria" element={<MediaGalleryPage />} />
          <Route path="/galeria-multimedia" element={<MediaGalleryPage />} />

          {/* Admin routes */}
          {isAuthenticated && user?.role === UserRole.ADMIN && (
            <Route path="/admin/*" element={
              <AcademicYearProvider>
                <DashboardLayout>
                  <AdminDashboard />
                </DashboardLayout>
              </AcademicYearProvider>
            } />
          )}

          {/* Teacher routes */}
          {isAuthenticated && user?.role === UserRole.TEACHER && (
            <Route path="/teacher/*" element={
              <AcademicYearProvider>
                <DashboardLayout>
                  <TeacherDashboard />
                </DashboardLayout>
              </AcademicYearProvider>
            } />
          )}

          {/* Student routes */}
          {isAuthenticated && user?.role === UserRole.STUDENT && (
            <Route path="/student/*" element={
              <AcademicYearProvider>
                <DashboardLayout>
                  <StudentDashboard />
                </DashboardLayout>
              </AcademicYearProvider>
            } />
          )}

          {/* Family routes - FIXED: Restored normal layout with corrected authStore */}
          {isAuthenticated && user?.role === UserRole.FAMILY && (
            <Route path="/family/*" element={
              <AcademicYearProvider>
                <DashboardLayout>
                  <FamilyDashboard />
                </DashboardLayout>
              </AcademicYearProvider>
            } />
          )}
          
          {/* Root redirect */}
          <Route path="/" element={
            isAuthenticated && user?.role ? 
              <Navigate to={getDashboardPath(user.role)} replace /> : 
              <Navigate to="/login" replace />
          } />

          {/* Fallback - Elegant redirecting message */}
          <Route path="*" element={
            isAuthenticated ? (
              <RedirectingMessage
                userRole={user?.role || 'usuario'}
                targetPath={(() => {
                  const role = user?.role || UserRole.STUDENT;
                  switch (role) {
                    case UserRole.ADMIN:
                      return 'panel de administración';
                    case UserRole.TEACHER:
                      return 'panel de profesor';
                    case UserRole.STUDENT:
                      return 'panel de estudiante';
                    case UserRole.FAMILY:
                      return 'panel de familia';
                    default:
                      return 'panel de usuario';
                  }
                })()}
                message="Redirigiendo al panel"
                onRedirect={() => {
                  const safeRole = user?.role || UserRole.STUDENT;
                  const dashboardPath = getDashboardPath(safeRole);
                  window.location.href = dashboardPath;
                }}
              />
            ) : (
              <Navigate to="/login" replace />
            )
          } />
      </Routes>
    </>
  )
}

function App() {
  return (
    <GlobalErrorBoundary>
      <AppContent />
    </GlobalErrorBoundary>
  )
}

export default App
