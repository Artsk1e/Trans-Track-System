import { forwardRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { StatusDot } from '@/components/ui/status-dot'
import { Icon } from '@/components/ui/icon'

export interface DeckOverviewHeroProps {
  vesselName: string
  imageUrl: string
  status: 'on-schedule' | 'boarding' | 'delayed' | 'in-transit' | 'arrived'
  className?: string
}

const statusConfig = {
  'on-schedule': { variant: 'success' as const, label: 'On Schedule' },
  'boarding': { variant: 'warning' as const, label: 'Boarding' },
  'delayed': { variant: 'warning' as const, label: 'Delayed' },
  'in-transit': { variant: 'info' as const, label: 'In Transit' },
  'arrived': { variant: 'success' as const, label: 'Arrived' },
}

export const DeckOverviewHero = forwardRef<HTMLDivElement, DeckOverviewHeroProps>(
  ({ className, vesselName, imageUrl, status, ...props }, ref) => {
    const { variant, label } = statusConfig[status]
    // If the photo cannot load (offline, bad link), show a plain panel instead of a broken image.
    const [failedUrl, setFailedUrl] = useState<string | null>(null)
    const imageFailed = failedUrl === imageUrl

    return (
      <div
        ref={ref}
        className={cn(
          'relative overflow-hidden rounded-card border border-gray-100 bg-surface',
          className
        )}
        {...props}
      >
        {imageFailed ? (
          <div className="flex h-[220px] w-full items-center justify-center bg-gradient-to-br from-navy to-navy-dark text-white sm:h-[280px]">
            <Icon name="Ship" size="lg" aria-hidden="true" />
          </div>
        ) : (
          <img
            src={imageUrl}
            alt={`Deck overview of ${vesselName}`}
            onError={() => setFailedUrl(imageUrl)}
            className="h-[220px] w-full object-cover sm:h-[280px]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-navy/90 via-navy/10 to-transparent" aria-hidden="true" />
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-5 text-white sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/80">Vessel deck overview</p>
            <h3 className="mt-1 text-2xl font-bold leading-tight sm:text-3xl">{vesselName}</h3>
            <p className="mt-1 text-sm text-white/80">Capacity and assigned cargo summary</p>
          </div>
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-black/40 px-3 py-2 backdrop-blur-sm">
            <StatusDot variant={variant} size="md" label={label} />
            <span className="text-sm font-semibold">{label}</span>
          </div>
        </div>
      </div>
    )
  }
)

DeckOverviewHero.displayName = 'DeckOverviewHero'
