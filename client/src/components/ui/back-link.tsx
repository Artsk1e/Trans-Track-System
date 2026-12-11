import { cn } from '@/lib/utils'

export interface BackLinkProps {
  href?: string
  /** Custom label; the link renders in the quiet text style when set. */
  label?: string
  className?: string
}

export function BackLink({ href = '/login', label, className }: BackLinkProps) {
  const isQuiet = label !== undefined
  return (
    <a
      href={href}
      className={cn(
        'absolute right-5 top-5 z-30 flex items-center gap-1.5 touch-target sm:right-6 sm:top-6',
        isQuiet
          ? // Quiet text link — auth is a secondary action for public visitors.
            'text-sm text-white/60 transition-colors hover:text-white'
          : 'rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-white/20 hover:text-brandYellow',
        className
      )}
    >
      {!isQuiet && (
        <span aria-hidden="true" className="text-brandYellow">
          &larr;
        </span>
      )}
      <span>{label ?? 'Back'}</span>
      {isQuiet && (
        <span aria-hidden="true" className="text-brandYellow">
          &rarr;
        </span>
      )}
    </a>
  )
}
