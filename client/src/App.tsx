import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { ProtectedRoute } from '@/layouts/protected-route'

const LoginPage = lazy(() => import('@/pages/login-page').then((m) => ({ default: m.LoginPage })))
const WaybillsPage = lazy(() => import('@/pages/waybills-page').then((m) => ({ default: m.WaybillsPage })))
const DashboardPage = lazy(() => import('@/pages/dashboard-page').then((m) => ({ default: m.DashboardPage })))
const DeckAllocationPage = lazy(() => import('@/pages/deck-allocation-page').then((m) => ({ default: m.DeckAllocationPage })))
const TrackPage = lazy(() => import('@/pages/track-page').then((m) => ({ default: m.TrackPage })))
const SchedulePage = lazy(() => import('@/pages/schedule-page').then((m) => ({ default: m.SchedulePage })))
const FleetPage = lazy(() => import('@/pages/fleet-page').then((m) => ({ default: m.FleetPage })))
const UsersPage = lazy(() => import('@/pages/users-page').then((m) => ({ default: m.UsersPage })))
const AuditPage = lazy(() => import('@/pages/audit-page').then((m) => ({ default: m.AuditPage })))

function PageFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-page p-6" role="status" aria-label="Loading page">
      <div className="flex items-center gap-3 rounded-xl bg-white px-5 py-3 shadow-sm text-sm font-medium text-slate">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brandYellow border-t-navy" aria-hidden="true" />
        Loading…
      </div>
    </div>
  )
}

function App() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Public pages */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/track" element={<TrackPage />} />
        <Route path="/track/:token" element={<Navigate to="/track" replace />} />
        <Route path="/schedule" element={<SchedulePage />} />

        {/* Operations: admins (legacy GATE_CLERK accounts alias to admin) */}
        <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
          <Route path="/waybills" element={<WaybillsPage />} />
        </Route>

        {/* Analytics: executives and admins */}
        <Route element={<ProtectedRoute allowedRoles={['EXECUTIVE', 'ADMIN']} />}>
          <Route path="/dashboard" element={<DashboardPage />} />
        </Route>

        {/* Admin management */}
        <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
          <Route path="/deck-allocation" element={<DeckAllocationPage />} />
          <Route path="/fleet" element={<FleetPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/audit" element={<AuditPage />} />
        </Route>

        {/* Public client landing page */}
        <Route path="/" element={<Navigate to="/track" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default App
