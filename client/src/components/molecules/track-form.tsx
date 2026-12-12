import { forwardRef } from 'react'
import { cn } from '@/lib/utils'
import { TextInput } from '@/components/ui/text-input'
import { Button } from '@/components/ui/button'

export interface TrackFormProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  loading?: boolean
  error?: string
  className?: string
}

export const TrackForm = forwardRef<HTMLFormElement, TrackFormProps>(
  ({ className, value, onChange, onSubmit, loading = false, error, ...props }, ref) => {
    return (
      <form
        ref={ref}
        onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
        className={cn('w-full flex flex-col gap-4', className)}
        {...props}
      >
        <div className="relative">
          <TextInput
            variant="auth"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label="Waybill number or tracking code"
            placeholder="Enter waybill number or tracking code"
            error={error}
            disabled={loading}
            className="w-full"
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          size="full-width"
          loading={loading}
          disabled={loading}
          className="bg-brandYellow text-navy shadow-[0_10px_25px_-12px_rgba(255,216,27,0.9)] hover:bg-brandYellow/90"
        >
          Track Shipment
        </Button>
      </form>
    )
  }
)

TrackForm.displayName = 'TrackForm'