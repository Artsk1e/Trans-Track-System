import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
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

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

interface OperationalAlert {
  id: string
  severity: 'warning' | 'info'
  title: string
  detail: string
  route: string
}

// Wraps a page in AppShell and connects it to the logged-in user:
// real navigation, logout, user name, role, notifications and profile.
export function AppPage({ children }: { children: ReactNode }) {
  const { user, token, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [noticesOpen, setNoticesOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [alerts, setAlerts] = useState<OperationalAlert[]>([])
  const [alertsLoading, setAlertsLoading] = useState(false)

  const role = user ? getFrontendRole(user.role) : null

  useEffect(() => {
    if (!noticesOpen || !token || !role) return
    const controller = new AbortController()
    const loadAlerts = async () => {
      setAlertsLoading(true)
      const next: OperationalAlert[] = []
      const config = { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
      try {
        if (role === 'ADMIN') {
          const [voyagesRes, vesselsRes, waybillsRes] = await Promise.all([
            axios.get<{ data?: Array<{ voyage_id: number; voyage_number: string; vessel_name: string; voyage_status: string; remaining_sqft: number | string }> }>(`${API_BASE_URL}/master/voyages`, config),
            axios.get<{ data?: Array<{ vessel_name: string; total_deck_sqft: number | string }> }>(`${API_BASE_URL}/master/vessels`, config),
            axios.get<{ data?: Array<{ waybill_id: string; payment_mode: string; payment_status_code: string; current_status: string }> }>(`${API_BASE_URL}/gate/waybills`, config),
          ])
          const vesselArea = new Map(
            (vesselsRes.data?.data ?? []).map((v) => [v.vessel_name, Number(v.total_deck_sqft) || 0])
          )
          for (const v of voyagesRes.data?.data ?? []) {
            if (!['SCHEDULED', 'BOARDING'].includes(v.voyage_status)) continue
            const total = vesselArea.get(v.vessel_name) ?? 0
            const remaining = Number(v.remaining_sqft) || 0
            const usedPct = total > 0 ? Math.round(((total - remaining) / total) * 100) : 0
            if (usedPct >= 90) {
              next.push({
                id: `cap-${v.voyage_id}`,
                severity: 'warning',
                title: `${v.voyage_number} capacity critical (${usedPct}% full)`,
                detail: `${v.vessel_name} has ${remaining.toLocaleString('en-PH')} sq.ft remaining.`,
                route: '/deck-allocation',
              })
            }
          }
          const unpaidPrepaid = (waybillsRes.data?.data ?? []).filter(
            (w) =>
              w.payment_mode === 'PREPAID' &&
              w.payment_status_code !== 'PAID' &&
              ['Gate Checked In', 'Staged'].includes(w.current_status)
          )
          if (unpaidPrepaid.length > 0) {
            next.push({
              id: 'prepaid-hold',
              severity: 'warning',
              title: `${unpaidPrepaid.length} prepaid ${unpaidPrepaid.length === 1 ? 'waybill' : 'waybills'} awaiting payment`,
              detail: 'Prepaid cargo at the gate or yard must be marked Paid before loading.',
              route: '/waybills',
            })
          }
        } else {
          const summaryRes = await axios.get<{ data?: Array<{ voyage_id: number; voyage_number: string; unpaid_waybills: number | string }> }>(`${API_BASE_URL}/executive/summary`, config)
          const unpaidTotal = (summaryRes.data?.data ?? []).reduce((sum, row) => sum + (Number(row.unpaid_waybills) || 0), 0)
          if (unpaidTotal > 0) {
            next.push({
              id: 'exec-unpaid',
              severity: 'info',
              title: `${unpaidTotal} unpaid ${unpaidTotal === 1 ? 'waybill' : 'waybills'} across voyages`,
              detail: 'Review payment status breakdown in the Executive Dashboard.',
              route: '/dashboard',
            })
          }
        }
        if (!controller.signal.aborted) setAlerts(next)
      } catch {
        if (!controller.signal.aborted) setAlerts([])
      } finally {
        if (!controller.signal.aborted) setAlertsLoading(false)
      }
    }
    void loadAlerts()
    return () => controller.abort()
  }, [noticesOpen, role, token])

  if (!user || !role) return null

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
            <DialogTitle>Operational Alerts</DialogTitle>
            <DialogDescription>Live capacity and payment alerts requiring attention.</DialogDescription>
          </DialogHeader>
          {alertsLoading ? (
            <div className="h-24 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading alerts" />
          ) : alerts.length === 0 ? (
            <p className="rounded-lg bg-page p-4 text-sm text-slate" role="status">
              All clear — no capacity warnings or unpaid prepaid holds right now.
            </p>
          ) : (
            <ul className="space-y-3" role="list">
              {alerts.map((alert) => (
                <li key={alert.id} className={`rounded-xl border p-3.5 text-sm ${alert.severity === 'warning' ? 'border-warning/40 bg-warning/10' : 'border-info/30 bg-info/5'}`}>
                  <p className="font-semibold text-heading">{alert.title}</p>
                  <p className="mt-1 text-textMuted">{alert.detail}</p>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="mt-2 h-auto p-0 text-xs font-semibold"
                    onClick={() => {
                      setNoticesOpen(false)
                      navigate(alert.route)
                    }}
                  >
                    Open view →
                  </Button>
                </li>
              ))}
            </ul>
          )}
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
            <dd className="font-medium text-heading">{role === 'EXECUTIVE' ? 'Executive (Read-only)' : 'Admin'}</dd>
          </dl>
          <DialogFooter>
            <Button variant="secondary" onClick={handleLogout}>Logout</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
