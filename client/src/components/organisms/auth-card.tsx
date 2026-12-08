import { forwardRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'

export interface AuthCardProps {
  title: string
  subtitle?: string
  titleIcon?: string
  children: React.ReactNode
  infoContent?: React.ReactNode
  className?: string
}

export const AuthCard = forwardRef<HTMLDivElement, AuthCardProps>(
  ({ className, title, subtitle, titleIcon, children, infoContent, ...props }, ref) => {
    const [infoOpen, setInfoOpen] = useState(false)

    return (
      <div
        ref={ref}
        className={cn(
          'relative w-full max-w-[719px] overflow-hidden rounded-[var(--radius-card)]',
          'border border-white/10 bg-authCard/95 text-white',
          'shadow-[0_30px_80px_-24px_rgba(4,12,24,0.85)] backdrop-blur-xl',
          className
        )}
        {...props}
      >
        {/* Brand accent line */}
        <div
          className="h-1.5 w-full bg-gradient-to-r from-brandYellow via-brandYellow/60 to-transparent"
          aria-hidden="true"
        />

        <div className="p-6 sm:p-8">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="mb-2 flex items-center gap-3">
                {titleIcon && (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brandYellow text-navy ring-1 ring-brandYellow/40">
                    <Icon name={titleIcon as any} size="lg" aria-hidden="true" />
                  </span>
                )}
                <h2 className="text-[30px] font-bold leading-tight text-white sm:text-[36px]">{title}</h2>
              </div>
              {subtitle && (
                <p className="text-[17px] font-normal text-white/75 sm:text-[19px]">{subtitle}</p>
              )}
            </div>

            {infoContent && (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setInfoOpen((open) => !open)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandYellow touch-target"
                  aria-label="Information"
                  aria-expanded={infoOpen}
                >
                  <Icon name="Info" size="sm" aria-hidden="true" />
                </button>
                {infoOpen && (
                  <div
                    role="tooltip"
                    className="absolute right-0 top-11 z-20 w-56 rounded-xl border border-white/10 bg-navy-dark/95 p-3 text-xs leading-relaxed text-white/80 shadow-xl backdrop-blur"
                  >
                    {infoContent}
                  </div>
                )}
              </div>
            )}
          </div>

          <hr className="mb-6 border-white/10" aria-hidden="true" />

          {children}
        </div>
      </div>
    )
  }
)

AuthCard.displayName = 'AuthCard'
