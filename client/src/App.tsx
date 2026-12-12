import { Routes, Route, Navigate } from 'react-router-dom'
import { ProtectedRoute } from '@/layouts/protected-route'
import { LoginPage } from '@/pages/login-page'
import { WaybillsPage } from '@/pages/waybills-page'
import { DashboardPage } from '@/pages/dashboard-page'
import { DeckAllocationPage } from '@/pages/deck-allocation-page'
import { TrackPage } from '@/pages/track-page'
import { SchedulePage } from '@/pages/schedule-page'
import { FleetPage } from '@/pages/fleet-page'
import { UsersPage } from '@/pages/users-page'
import { AuditPage } from '@/pages/audit-page'

function App() {
  return (
    <Routes>
      {/* Public pages */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/track" element={<TrackPage />} />
      <Route path="/track/:token" element={<Navigate to="/track" replace />} />
      <Route path="/schedule" element={<SchedulePage />} />

      {/* Operations: admin (GATE_CLERK kept as legacy alias) */}
      <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'GATE_CLERK']} />}>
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
  )
}

export default App
