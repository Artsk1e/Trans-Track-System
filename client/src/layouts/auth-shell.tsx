import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { BackLink } from '@/components/ui/back-link'
import { BrandLogo } from '@/components/ui/brand-logo'

export interface AuthShellProps {
  children: ReactNode
  photoUrl?: string
  backHref?: string
  /** Custom back-link label; also switches it to the quiet text style. */
  backLabel?: string
  className?: string
}

export function AuthShell({ children, backHref, backLabel, className }: AuthShellProps) {
  return (
    <div className={cn('relative min-h-screen overflow-hidden bg-navy-dark', className)}>
      {/* Full-bleed ship photograph — the wide landscape shot is the backdrop. */}
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/assets/icons/boatbg1.png')" }}
        aria-hidden="true"
      />

      {/* Navy wash for legibility; darker at the edges so the card stays readable. */}
      <div
        className="absolute inset-0 bg-gradient-to-r from-[#0B1624]/95 via-[#0D2238]/80 to-[#14304F]/40"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-t from-[#0B1624]/85 via-transparent to-[#0B1624]/25"
        aria-hidden="true"
      />

      {/* Soft brand glow to add depth without distracting from the photo. */}
      <div
        className="pointer-events-none absolute -right-32 bottom-0 h-[22rem] w-[22rem] rounded-full bg-info/10 blur-3xl"
        aria-hidden="true"
      />

      {/* Back link */}
      {backHref && <BackLink href={backHref} label={backLabel} />}

      {/* Logo — top-left over the photo */}
      <div className="absolute left-5 top-5 z-20 sm:left-6 sm:top-6">
        <BrandLogo className="h-[52px] w-[120px] rounded-xl bg-white/95 p-2 shadow-lg ring-1 ring-white/30 sm:h-[62px] sm:w-[140px]" />
      </div>

      {/* Card content */}
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-24 sm:px-6">
        <div className="w-full max-w-[719px]">{children}</div>
      </div>
    </div>
  )
}
