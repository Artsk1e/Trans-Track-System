import { forwardRef } from 'react'
import { cn } from '@/lib/utils'
import { StatusBadge } from '@/components/ui/status-badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

export interface VesselSchedule {
  vessel: string
  origin?: string
  destination?: string
  departure: string
  status: 'On schedule' | 'Delayed' | 'In transit'
}

export interface VesselScheduleTableProps {
  schedules?: VesselSchedule[]
  loading?: boolean
  emptyMessage?: string
  onViewAll?: () => void
  title?: string
  subtitle?: string
  public?: boolean
  className?: string
}

const statusVariantMap: Record<VesselSchedule['status'], 'success' | 'warning' | 'info'> = {
  'On schedule': 'success',
  'Delayed': 'warning',
  'In transit': 'info',
}

function scheduleRoute(schedule: VesselSchedule): string {
  if (!schedule.origin || !schedule.destination) return '—'
  return `${schedule.origin} → ${schedule.destination}`
}

export const VesselScheduleTable = forwardRef<HTMLDivElement, VesselScheduleTableProps>(
  (
    {
      className,
      schedules = [],
      loading = false,
      emptyMessage = 'No vessel schedules found.',
      onViewAll,
      title,
      subtitle,
      public: isPublic = false,
      ...props
    },
    ref
  ) => {
    // For public view, show 5 rows with blank content (vessel/departure empty, status badges visible)
    const publicScheduleRows: VesselSchedule[] = [
      { vessel: '', departure: '', status: 'On schedule' },
      { vessel: '', departure: '', status: 'On schedule' },
      { vessel: '', departure: '', status: 'Delayed' },
      { vessel: '', departure: '', status: 'In transit' },
      { vessel: '', departure: '', status: 'On schedule' },
    ]

    const displaySchedules = isPublic ? publicScheduleRows : schedules
    const hasHeader = Boolean(title || subtitle)

    return (
      <div
        ref={ref}
        className={cn(
          'overflow-hidden rounded-[var(--radius-card)] border border-white/60 bg-white',
          'shadow-[0_28px_70px_-34px_rgba(8,23,42,0.75)]',
          className
        )}
        {...props}
      >
        {hasHeader && (
          <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brandYellow text-navy">
                <Icon name="Ship" size="md" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                {title && <h3 className="truncate text-h2 leading-tight">{title}</h3>}
                {subtitle && <p className="truncate text-xs text-textMuted">{subtitle}</p>}
              </div>
            </div>
            {onViewAll && (
              <Button
                variant="link"
                size="sm"
                onClick={onViewAll}
                className="shrink-0 text-sm font-semibold"
              >
                View all
                <Icon name="ChevronRight" size="sm" className="ml-1" aria-hidden="true" />
              </Button>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-page">
                <th className="table-header text-left">Vessel</th>
                <th className="table-header text-left">Route</th>
                <th className="table-header text-center">Departure</th>
                <th className="table-header text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-textMuted">
                    <div className="flex items-center justify-center gap-2">
                      <svg className="h-5 w-5 animate-spin text-brandYellow" viewBox="0 0 24 24" aria-hidden="true">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      Loading schedules...
                    </div>
                  </td>
                </tr>
              ) : displaySchedules.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-textMuted">{emptyMessage}</td>
                </tr>
              ) : (
                displaySchedules.map((schedule, index) => (
                  <tr key={`${schedule.vessel}-${index}`} className="table-row-hover">
                    <td className="table-cell font-medium">{schedule.vessel}</td>
                    <td className="table-cell text-textMuted">{scheduleRoute(schedule)}</td>
                    <td className="table-cell text-center text-textMuted">{schedule.departure}</td>
                    <td className="table-cell text-center">
                      <StatusBadge variant={statusVariantMap[schedule.status]}>
                        {schedule.status}
                      </StatusBadge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {onViewAll && !hasHeader && (
          <div className="p-4 pt-0 text-right">
            <Button variant="link" size="sm" onClick={onViewAll}>
              View all schedules
              <Icon name="ChevronRight" size="sm" className="ml-1" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    )
  }
)

VesselScheduleTable.displayName = 'VesselScheduleTable'
