import { AuthShell } from '@/layouts/auth-shell'
import { PublicNav } from '@/components/molecules/public-nav'
import { VesselScheduleTable } from '@/components/organisms/vessel-schedule-table'
import { Button } from '@/components/ui/button'
import { useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/auth-context'
import { fetchVoyages, toSchedules, type VoyageRow } from '@/lib/voyages'

export function SchedulePage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const [voyages, setVoyages] = useState<VoyageRow[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  // "Home" goes to the public tracking page, not to the staff login.
  const handleTabChange = (tab: 'home' | 'schedule') => {
    if (tab === 'home') {
      navigate('/track')
    }
  }

  // The voyages endpoint requires staff auth; signed-out visitors get a sign-in prompt.
  useEffect(() => {
    if (!token) {
      setVoyages([])
      setLoadError('')
      return
    }
    const controller = new AbortController()
    const load = async () => {
      setLoading(true)
      setLoadError('')
      try {
        setVoyages(await fetchVoyages(token, controller.signal))
      } catch (error) {
        if (controller.signal.aborted) return
        setVoyages([])
        setLoadError(error instanceof Error ? error.message : 'Could not load the schedule.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [token, reloadKey])

  return (
    <AuthShell backHref="/login" backLabel="Staff sign in">
      <div className="w-full max-w-[719px] space-y-5">
        <PublicNav
          activeTab="schedule"
          onTabChange={handleTabChange}
        />

        {loadError && (
          <div className="rounded-lg border border-error/30 bg-error/5 p-4" role="alert">
            <p className="text-sm text-textPrimary">{loadError}</p>
            <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => setReloadKey((key) => key + 1)}>
              Retry
            </Button>
          </div>
        )}

        {!token && !loadError && (
          <p className="rounded-lg bg-page p-4 text-sm text-slate" role="note">
            Sign in as staff to view the live vessel schedule.
          </p>
        )}

        <VesselScheduleTable
          schedules={toSchedules(voyages)}
          loading={loading}
          title="Vessel Schedules"
          subtitle="All upcoming departures from Iligan"
          emptyMessage={token ? 'No scheduled voyages yet.' : 'Sign in to view schedules.'}
        />
      </div>
    </AuthShell>
  )
}
