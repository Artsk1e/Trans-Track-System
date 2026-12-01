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

interface Notice {
  id: number
  text: string
  time: string
  read: boolean
}

// TODO(backend): load real notifications from the API.
const initialNotices: Notice[] = [
  { id: 1, text: 'WB-2026-002 is delayed. Departure moved to 12/08/2026 18:00.', time: '10 min ago', read: false },
  { id: 2, text: 'WB-2026-006 is waiting for deck space on MV Trans Asia 2.', time: '1 hour ago', read: false },
  { id: 3, text: 'New waybill WB-2026-004 was created for MV Trans Asia 1.', time: 'Yesterday', read: true },
]

// Wraps a page in AppShell and connects it to the logged-in user:
// real navigation, logout, user name, role, notifications and profile.
export function AppPage({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [notices, setNotices] = useState<Notice[]>(initialNotices)
  const [noticesOpen, setNoticesOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)

  if (!user) return null

  const role = getFrontendRole(user.role)
  const fullName = `${user.first_name} ${user.last_name}`.trim() || user.username
  const unread = notices.filter((notice) => !notice.read).length

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      <AppShell
        role={role}
        activeRoute={pathname}
        userName={fullName}
        onNavigate={(route) => navigate(route)}
        onLogout={handleLogout}
        onNotificationClick={() => setNoticesOpen(true)}
        onProfileClick={() => setProfileOpen(true)}
        unreadNotifications={unread}
      >
        {children}
      </AppShell>

      <Dialog open={noticesOpen} onOpenChange={setNoticesOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Notifications</DialogTitle>
            <DialogDescription>
              {unread > 0 ? `${unread} unread` : 'You are all caught up.'}
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-3">
            {notices.map((notice) => (
              <li key={notice.id} className="border-b border-gold-line pb-3 last:border-0">
                <p className={notice.read ? 'text-sm text-textMuted' : 'text-sm font-semibold text-heading'}>
                  {notice.text}
                </p>
                <p className="text-xs text-textMuted">{notice.time}</p>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setNotices((list) => list.map((notice) => ({ ...notice, read: true })))}
              disabled={unread === 0}
            >
              Mark all as read
            </Button>
          </DialogFooter>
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
