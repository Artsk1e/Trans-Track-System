import { forwardRef } from 'react'
import { QrCode } from 'lucide-react'
import { cn } from '@/lib/utils'
import { TextInput } from '@/components/ui/text-input'
import { Button } from '@/components/ui/button'

export interface TrackFormProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onScanQr?: () => void
  loading?: boolean
  error?: string
  className?: string
}

export const TrackForm = forwardRef<HTMLFormElement, TrackFormProps>(
  ({ className, value, onChange, onSubmit, onScanQr, loading = false, error, ...props }, ref) => {
    return (
      <form
        ref={ref}
        onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
        className={cn('w-full flex flex-col gap-3', className)}
        {...props}
      >
        <div className="relative">
          <TextInput
            variant="auth"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label="Waybill number"
            placeholder="Enter Waybill Number (e.g. 2613678)"
            error={error}
            disabled={loading}
            className="w-full"
          />
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Button
            type="submit"
            variant="primary"
            size="full-width"
            loading={loading}
            disabled={loading}
            className="flex-1 bg-brandYellow text-navy shadow-[0_10px_25px_-12px_rgba(255,216,27,0.9)] hover:bg-brandYellow/90"
          >
            Track Shipment
          </Button>
          {onScanQr && (
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              onClick={onScanQr}
              aria-label="Scan waybill QR code"
              className="inline-flex shrink-0 items-center justify-center gap-2 border-navy/25 bg-white px-5 text-navy hover:bg-page"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Scan QR
            </Button>
          )}
        </div>
      </form>
    )
  }
)

TrackForm.displayName = 'TrackForm'