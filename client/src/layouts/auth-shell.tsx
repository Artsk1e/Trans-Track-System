import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { BackLink } from '@/components/ui/back-link'
import { BrandLogo } from '@/components/ui/brand-logo'

export interface AuthShellProps {
  children: ReactNode
  photoUrl?: string
  backHref?: string
  className?: string
}

export function AuthShell({ children, backHref, className }: AuthShellProps) {
  return (
    <div className={cn('relative flex min-h-screen overflow-hidden bg-navy-dark', className)}>
      {/* Single background photo — the ship is framed on the right side. */}
      <div className="absolute inset-0 z-0" aria-hidden="true">
        <img
          src="/assets/icons/boatbg1.png"
          alt=""
          className="h-full w-full object-cover object-[70%_center]"
        />
        {/* Navy wash: deep on the left for legibility, clearing to reveal the boat on the right. */}
        <div className="absolute inset-0 bg-gradient-to-r from-navy-dark via-navy-dark/85 to-navy-dark/15" />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-dark/70 via-transparent to-navy-dark/25" />
      </div>

      {/* Back link */}
      {backHref && (
        <BackLink
          href={backHref}
          className="z-30 rounded-full bg-navy-dark/50 px-3 py-1 backdrop-blur-sm"
        />
      )}

      {/* Logo — top-left, on a light chip so it stays readable over the dark navy */}
      <div className="absolute top-6 left-6 z-10">
        <div className="inline-flex items-center rounded-2xl bg-white/95 px-4 py-2 shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
          <BrandLogo className="h-12 w-auto" />
        </div>
      </div>

      {/* Card content */}
      <div className="relative z-10 flex flex-1 items-center justify-center p-6 pointer-events-none">
        <div className="w-full max-w-[719px] pointer-events-auto">
          {children}
        </div>
      </div>
    </div>
  )
}
