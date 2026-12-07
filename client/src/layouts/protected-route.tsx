import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/auth-context'
import type { BackendRole } from '@/types/auth'

// Where each role starts, and where they go if they open a page that is not theirs.
export const HOME_BY_ROLE: Record<BackendRole, string> = {
  ADMIN: '/dashboard',
  EXECUTIVE: '/dashboard',
  GATE_CLERK: '/waybills',
}

interface ProtectedRouteProps {
  allowedRoles?: BackendRole[]
}

// Logged-out visitors go to /login. This only hides pages in the browser;
// the backend must still check the token on every API request.
export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return null

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={HOME_BY_ROLE[user.role]} replace />
  }

  return <Outlet />
}
