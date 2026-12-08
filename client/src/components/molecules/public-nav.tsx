import type { HTMLAttributes } from 'react'
import { forwardRef } from 'react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'

export interface PublicNavProps extends HTMLAttributes<HTMLElement> {
  brandText?: string
  activeTab?: 'home' | 'schedule'
  onTabChange?: (tab: 'home' | 'schedule') => void
}

const TABS: Array<{ id: 'home' | 'schedule'; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'schedule', label: 'Schedule' },
]

export const PublicNav = forwardRef<HTMLElement, PublicNavProps>(
  ({ className, brandText = 'Trans-Track', activeTab = 'home', onTabChange, ...props }, ref) => {
    return (
      <nav
        ref={ref}
        className={cn(
          'flex items-center justify-between gap-3 rounded-[var(--radius-card)]',
          'border border-white/60 bg-white/95 px-4 py-3 sm:px-6',
          'shadow-[0_18px_45px_-25px_rgba(8,23,42,0.7)] backdrop-blur-xl',
          className
        )}
        {...props}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brandYellow text-navy shadow-sm">
            <Icon name="Ship" size="md" aria-hidden="true" />
          </span>
          <div className="min-w-0 leading-tight">
            <span className="block truncate text-[17px] font-bold tracking-tight text-navy">
              {brandText}
            </span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.2em] text-textMuted sm:block">
              Shipment Portal
            </span>
          </div>
        </div>

        <div
          className="flex items-center gap-1 rounded-full bg-page/80 p-1"
          role="tablist"
          aria-label="Public navigation"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onTabChange?.(tab.id)}
                className={cn(
                  'rounded-full px-4 py-2 text-sm font-semibold transition-all duration-200',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandYellow focus-visible:ring-offset-2',
                  isActive
                    ? 'bg-navy text-white shadow-sm'
                    : 'text-slate hover:bg-white hover:text-navy'
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </nav>
    )
  }
)

PublicNav.displayName = 'PublicNav'
