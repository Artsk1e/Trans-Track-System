import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppShell } from '@/layouts/app-shell'
import { useAuth, getFrontendRole } from '@/contexts/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

// Wraps a page in AppShell and connects it to the logged-in user:
// real navigation, logout, user name, role, notifications and profile.
export function AppPage({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [noticesOpen, setNoticesOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)

  if (!user) return null

  const role = getFrontendRole(user.role)
  const fullName = `${user.first_name} ${user.last_name}`.trim() || user.username

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      <AppShell
        role={role}
        activeRoute={pathname}
        userName={user.username}
        onNavigate={(route) => navigate(route)}
        onLogout={handleLogout}
        onNotificationClick={() => setNoticesOpen(true)}
        onProfileClick={() => setProfileOpen(true)}
      >
        {children}
      </AppShell>

      <Dialog open={noticesOpen} onOpenChange={setNoticesOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Notifications</DialogTitle>
            <DialogDescription>No notifications are available yet.</DialogDescription>
          </DialogHeader>
          <p className="rounded-lg bg-page p-4 text-sm text-slate" role="status">No notifications yet. Operational alerts will appear here when available.</p>
        </DialogContent>
      </Dialog>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Profile</DialogTitle>
            <DialogDescription>Your account details.</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[120px_1fr] gap-y-3 text-sm">
            <dt className="text-textMuted">Name</dt>
            <dd className="font-medium text-heading">{fullName}</dd>
            <dt className="text-textMuted">Username</dt>
            <dd className="font-medium text-heading">{user.username}</dd>
            <dt className="text-textMuted">Role</dt>
            <dd className="font-medium text-heading">{user.role}</dd>
          </dl>
          <DialogFooter>
            <Button variant="secondary" onClick={handleLogout}>Logout</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
