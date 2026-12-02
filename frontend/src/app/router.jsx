import { lazy, Suspense } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import AppLayout from '../components/layout/AppLayout'
import { AccessDenied, LoadingState } from '../components/common/AppStates'
import LoginPage from '../pages/auth/LoginPage'
import DashboardPage from '../pages/dashboard/DashboardPage'
import PatientsPage from '../pages/patients/PatientsPage'
import AddPatientPage from '../pages/patients/AddPatientPage'
import DevicesPage from '../pages/devices/DevicesPage'
import DeviceRegistrationPage from '../pages/devices/DeviceRegistrationPage'
import DeviceDetailsPage from '../pages/devices/DeviceDetailsPage'
import SessionsPage from '../pages/sessions/SessionsPage'

const PatientDetailsPage = lazy(() => import('../pages/patients/PatientDetailsPage'))
const PatientProfilePage = lazy(() => import('../pages/patients/PatientProfilePage'))
const SessionDetailsPage = lazy(() => import('../pages/sessions/SessionDetailsPage'))
const StaffManagementPage = lazy(() => import('../pages/staff/StaffManagementPage'))
const AccountPage = lazy(() => import('../pages/account/AccountPage'))
const EventReviewPage = lazy(() => import('../pages/reviews/EventReviewPage'))
const SessionReportPage = lazy(() => import('../pages/sessions/SessionReportPage'))

function AuthLoadingFallback() {
  return (
    <main className="page-stack p-6 sm:px-8 sm:py-12">
      <LoadingState label="Verifying staff session..." />
    </main>
  )
}

export function ProtectedRoute({ allowedRoles }) {
  const { user, isAuthenticated, initialized } = useAuth()
  const location = useLocation()
  if (!initialized) {
    return <AuthLoadingFallback />
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    return <AccessDenied />
  }
  return <Outlet />
}

export default function AppRouter() {
  const { isAuthenticated, initialized } = useAuth()
  return (
    <Routes>
      <Route
        path="/login"
        element={
          !initialized
            ? <AuthLoadingFallback />
            : isAuthenticated
              ? <Navigate to="/dashboard" replace />
              : <LoginPage />
        }
      />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/patients/new" element={<AddPatientPage />} />
          <Route
            path="/patients/:patientId"
            element={(
              <Suspense fallback={<div className="panel loading-panel"><span className="spinner" /><span>Loading patient profile...</span></div>}>
                <PatientProfilePage />
              </Suspense>
            )}
          />
          <Route
            path="/patients/:patientId/monitoring"
            element={(
              <Suspense fallback={<div className="panel loading-panel"><span className="spinner" /><span>Loading patient monitoring...</span></div>}>
                <PatientDetailsPage />
              </Suspense>
            )}
          />
          <Route path="/devices" element={<DevicesPage />} />
          <Route path="/devices/new" element={<DeviceRegistrationPage />} />
          <Route path="/devices/:deviceId" element={<DeviceDetailsPage />} />
          <Route path="/sessions" element={<SessionsPage />} />
          <Route
            path="/sessions/:sessionId"
            element={(
              <Suspense fallback={<div className="panel loading-panel"><span className="spinner" /><span>Loading session details...</span></div>}>
                <SessionDetailsPage />
              </Suspense>
            )}
          />
          <Route
            path="/sessions/:sessionId/report"
            element={(
              <Suspense fallback={<div className="panel loading-panel"><span className="spinner" /><span>Loading session report...</span></div>}>
                <SessionReportPage />
              </Suspense>
            )}
          />
          <Route
            path="/alerts"
            element={(
              <Suspense fallback={<div className="panel loading-panel"><span className="spinner" /><span>Loading event review...</span></div>}>
                <EventReviewPage />
              </Suspense>
            )}
          />
          <Route
            path="/account"
            element={(
              <Suspense fallback={<div className="panel loading-panel"><span className="spinner" /><span>Loading account...</span></div>}>
                <AccountPage />
              </Suspense>
            )}
          />
          <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
            <Route
              path="/staff"
              element={(
                <Suspense fallback={<div className="panel loading-panel"><span className="spinner" /><span>Loading staff accounts...</span></div>}>
                  <StaffManagementPage />
                </Suspense>
              )}
            />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to={isAuthenticated ? '/dashboard' : '/login'} replace />} />
    </Routes>
  )
}
