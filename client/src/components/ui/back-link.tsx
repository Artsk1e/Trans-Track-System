import { cn } from '@/lib/utils'

export interface BackLinkProps {
  href?: string
  className?: string
}

export function BackLink({ href = '/login', className }: BackLinkProps) {
  return (
    <a
      href={href}
      className={cn(
        'absolute right-5 top-5 z-30 flex items-center gap-1.5 rounded-full',
        'border border-white/15 bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur-md',
        'transition-colors hover:bg-white/20 hover:text-brandYellow touch-target sm:right-6 sm:top-6',
        className
      )}
    >
      <span aria-hidden="true" className="text-brandYellow">&larr;</span>
      <span>Back</span>
    </a>
  )
}
