import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth, getFrontendRole } from '@/contexts/auth-context'
import type { FrontendRole } from '@/types/auth'

// Where each role starts, and where they go if they open a page that is not theirs.
export const HOME_BY_ROLE: Record<FrontendRole, string> = {
  STAFF: '/waybills',
  EXEC: '/dashboard',
}

interface ProtectedRouteProps {
  allowedRoles?: FrontendRole[]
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

  const role = getFrontendRole(user.role)
  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={HOME_BY_ROLE[role]} replace />
  }

  return <Outlet />
}
