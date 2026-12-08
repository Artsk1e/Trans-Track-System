import { AuthShell } from '@/layouts/auth-shell'
import { PublicNav } from '@/components/molecules/public-nav'
import { VesselScheduleTable } from '@/components/organisms/vessel-schedule-table'
import { useNavigate } from 'react-router-dom'
import { vesselSchedules } from '@/lib/mock-data'

export function SchedulePage() {
  const navigate = useNavigate()

  // "Home" goes to the public tracking page, not to the staff login.
  const handleTabChange = (tab: 'home' | 'schedule') => {
    if (tab === 'home') {
      navigate('/track')
    }
  }

  return (
    <AuthShell backHref="/login">
      <div className="w-full max-w-[719px]">
        <PublicNav
          activeTab="schedule"
          onTabChange={handleTabChange}
        />

        <div className="mt-6 card-base">
          {/* TODO(backend): load the full schedule from the API */}
          <VesselScheduleTable
            schedules={vesselSchedules}
            loading={false}
          />
        </div>
      </div>
    </AuthShell>
  )
}
