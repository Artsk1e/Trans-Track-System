import { AuthShell } from '@/layouts/auth-shell'
import { AuthCard } from '@/components/organisms/auth-card'
import { PublicNav } from '@/components/molecules/public-nav'
import { TrackForm } from '@/components/molecules/track-form'
import { QrScannerModal } from '@/components/molecules/qr-scanner-modal'
import { VesselScheduleTable } from '@/components/organisms/vessel-schedule-table'
import { Button } from '@/components/ui/button'
import { FileDown, Printer } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { fetchPublicVoyages, toSchedules, type VesselSchedule } from '@/lib/voyages'
import {
  exportWaybillPdf,
  generateWaybillQrDataUrl,
  printWaybillDocument,
  type PrintableWaybill,
} from '@/lib/waybill-document'
import axios from 'axios'
import { api } from '@/lib/api'

interface TrackingStatusEvent {
  status: string
  location_name: string | null
  remarks: string | null
  logged_at: string
}

interface PublicTrackingResult {
  waybill_number: string
  status: string
  client_name: string | null
  voyage_number: string
  vessel_name: string
  origin_port: string
  destination_port: string
  cargo_sqft: number | string
  booked_rooms: number | string
  cargo_type?: string | null
  cargo_description?: string | null
  quantity?: number | string | null
  total_weight_kg?: number | string | null
  payment_mode?: string | null
  freight_charge?: number | string | null
  vehicle_plate?: string | null
  created_at?: string | null
  etd: string | null
  eta: string | null
  status_history: TrackingStatusEvent[]
}

const TRACKING_STEPS = [
  'Booked',
  'En Route',
  'Gate Checked In',
  'Staged',
  'Loaded',
  'In Transit',
  'Delivered',
] as const

function currentStepIndex(status: string): number {
  const normalized = status.replace(/_/g, ' ').trim().toLowerCase()
  return TRACKING_STEPS.findIndex((step) => step.toLowerCase() === normalized)
}

function formatTrackingStatus(status: string): string {
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

function trackingStatusStyle(status: string): string {
  const normalized = status.replace(/_/g, ' ').toUpperCase()
  if (normalized === 'DELIVERED' || normalized === 'LOADED') return 'bg-success-bg text-success-text'
  if (['GATE CHECKED IN', 'STAGED', 'IN TRANSIT'].includes(normalized)) return 'bg-info text-white'
  if (normalized === 'EN ROUTE') return 'bg-warning text-white'
  return 'bg-page text-slate'
}

function formatDateTime(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-PH')
}

function getTrackingErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ error?: string; message?: string }>(error)) {
    if (!error.response) return 'Could not reach the tracking service. Please try again.'
    return error.response.data?.error || error.response.data?.message || error.message
  }
  return error instanceof Error ? error.message : 'Could not track this shipment. Please try again.'
}

export function TrackPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const isScheduleRoute = location.pathname === '/schedule'

  const [trackingCode, setTrackingCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [requestError, setRequestError] = useState('')
  const [notFoundCode, setNotFoundCode] = useState('')
  const [trackResult, setTrackResult] = useState<PublicTrackingResult | null>(null)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [docError, setDocError] = useState('')
  const [schedules, setSchedules] = useState<VesselSchedule[]>([])
  const [schedulesLoading, setSchedulesLoading] = useState(true)

  useEffect(() => {
    let active = true
    if (!trackResult?.waybill_number) {
      setQrDataUrl('')
      return
    }
    void generateWaybillQrDataUrl(trackResult.waybill_number)
      .then((url) => { if (active) setQrDataUrl(url) })
      .catch(() => { if (active) setQrDataUrl('') })
    return () => { active = false }
  }, [trackResult?.waybill_number])

  useEffect(() => {
    const controller = new AbortController()
    const loadSchedules = async () => {
      setSchedulesLoading(true)
      try {
        setSchedules(toSchedules(await fetchPublicVoyages(controller.signal)).slice(0, 5))
      } catch {
        if (!controller.signal.aborted) setSchedules([])
      } finally {
        if (!controller.signal.aborted) setSchedulesLoading(false)
      }
    }
    void loadSchedules()
    return () => controller.abort()
  }, [])

  const handleTrack = async (overrideCode?: string) => {
    const query = (overrideCode ?? trackingCode).trim()
    if (!query) {
      setError('Enter your waybill number.')
      setTrackResult(null)
      return
    }
    if (overrideCode !== undefined) {
      setTrackingCode(query)
    }
    setError('')
    setRequestError('')
    setDocError('')
    setNotFoundCode('')
    setLoading(true)
    setTrackResult(null)

    try {
      const response = await api.get<{ success: boolean; data?: PublicTrackingResult }>(
        `/public/waybills/${encodeURIComponent(query)}`
      )
      const data = response.data?.data
      if (!response.data?.success || !data || !Array.isArray(data.status_history)) {
        throw new Error('The tracking service returned an invalid shipment record.')
      }
      setTrackResult(data)
    } catch (requestError) {
      if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
        setNotFoundCode(query)
      } else {
        setRequestError(getTrackingErrorMessage(requestError))
      }
    } finally {
      setLoading(false)
    }
  }

  const handleTrackingCodeChange = (value: string) => {
    setTrackingCode(value)
    setError('')
    setRequestError('')
    setNotFoundCode('')
    setTrackResult(null)
  }

  const handleTabChange = (tab: 'home' | 'schedule') => {
    if (tab === 'schedule') {
      navigate('/schedule')
    } else if (isScheduleRoute) {
      navigate('/track')
    }
  }

  // Show loading skeleton during track submission
  const renderLoadingSkeleton = () => (
    <div className="mt-6 p-4 border border-gold-line rounded-[var(--radius-control)] animate-pulse" role="status" aria-label="Loading shipment details">
      <div className="h-6 bg-page/50 rounded w-3/4 mb-4"></div>
      <div className="space-y-3">
        <div className="flex justify-between">
          <div className="h-4 bg-page/50 rounded w-20"></div>
          <div className="h-4 bg-page/50 rounded w-32"></div>
        </div>
        <div className="flex justify-between">
          <div className="h-4 bg-page/50 rounded w-20"></div>
          <div className="h-4 bg-page/50 rounded w-32"></div>
        </div>
        <div className="flex justify-between">
          <div className="h-4 bg-page/50 rounded w-20"></div>
          <div className="h-4 bg-page/50 rounded w-32"></div>
        </div>
        <div className="h-4 bg-page/50 rounded w-24"></div>
      </div>
    </div>
  )

  // Show not found card
  const renderNotFound = () => (
    <div className="mt-6 p-4 bg-page rounded-[var(--radius-control)] border border-gold-line" role="status" aria-live="polite">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-warning flex items-center justify-center" aria-hidden="true">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="none" />
            <line x1="12" y1="8" x2="12" y2="12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <line x1="12" y1="16" x2="12.01" y2="16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
        <h3 className="text-h3 font-semibold text-heading">Waybill Not Found</h3>
      </div>
      <p className="text-body text-textMuted">
        We could not locate a shipment for waybill number <span className="font-medium text-heading">"{notFoundCode}"</span>.
        Please verify the waybill number and try again.
      </p>
    </div>
  )

  const toPrintableWaybill = (result: PublicTrackingResult): PrintableWaybill => ({
    waybillNumber: result.waybill_number,
    voyageNumber: result.voyage_number,
    vesselName: result.vessel_name,
    originPort: result.origin_port,
    destinationPort: result.destination_port,
    departure: result.etd,
    estimatedArrival: result.eta,
    cargoType: result.cargo_type,
    cargoDescription: result.cargo_description,
    quantity: result.quantity,
    totalWeightKg: result.total_weight_kg,
    cargoSqft: result.cargo_sqft,
    vehiclePlate: result.vehicle_plate,
    paymentMode: result.payment_mode,
    freightCharge: result.freight_charge,
    issuedAt: result.created_at,
  })

  const handlePrintWaybill = async () => {
    if (!trackResult) return
    setPrinting(true)
    setDocError('')
    try {
      await printWaybillDocument(toPrintableWaybill(trackResult))
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Could not open print preview.')
    } finally {
      setPrinting(false)
    }
  }

  const handleExportPdf = async () => {
    if (!trackResult) return
    setExportingPdf(true)
    setDocError('')
    try {
      await exportWaybillPdf(toPrintableWaybill(trackResult))
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Could not export waybill PDF.')
    } finally {
      setExportingPdf(false)
    }
  }

  // Show found timeline card
  const renderFoundTimeline = () => {
    const activeStep = currentStepIndex(trackResult?.status ?? '')
    return (
      <div className="mt-6 p-4 bg-page rounded-[var(--radius-control)] border border-gold-line" role="status" aria-live="polite">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-h3 flex items-center gap-2">
            <span className="text-success-text font-bold">Shipment Found</span>
          </h3>
          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${trackingStatusStyle(trackResult?.status ?? '')}`}>
            {formatTrackingStatus(trackResult?.status ?? '')}
          </span>
        </div>

        {/* 7-step shipment progress bar */}
        <ol className="mb-5 grid grid-cols-7 gap-1" aria-label="Shipment progress">
          {TRACKING_STEPS.map((step, index) => {
            const reached = activeStep >= index
            const isCurrent = activeStep === index
            return (
              <li key={step} className="flex flex-col items-center text-center">
                <div
                  className={`h-2 w-full rounded-full ${reached ? 'bg-navy' : 'bg-gray-300'}`}
                  aria-hidden="true"
                />
                <span className={`mt-1.5 text-[10px] leading-tight ${isCurrent ? 'font-bold text-navy' : reached ? 'font-medium text-heading' : 'text-textMuted'}`}>
                  {step}
                </span>
              </li>
            )
          })}
        </ol>

        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <dl className="grid flex-1 grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-textMuted">Waybill</dt><dd className="font-mono font-semibold text-heading">{trackResult?.waybill_number}</dd></div>
            {trackResult?.client_name && (
              <div><dt className="text-xs text-textMuted">Shipper</dt><dd className="font-medium text-heading">{trackResult.client_name}</dd></div>
            )}
            <div><dt className="text-xs text-textMuted">Voyage &amp; Vessel</dt><dd className="font-medium text-heading">{trackResult?.voyage_number} · {trackResult?.vessel_name}</dd></div>
            <div><dt className="text-xs text-textMuted">Route</dt><dd className="font-medium text-heading">{trackResult?.origin_port} → {trackResult?.destination_port}</dd></div>
            <div><dt className="text-xs text-textMuted">Departure (ETD)</dt><dd className="font-medium text-heading">{formatDateTime(trackResult?.etd ?? null)}</dd></div>
            <div><dt className="text-xs text-textMuted">Estimated Arrival (ETA)</dt><dd className="font-medium text-heading">{formatDateTime(trackResult?.eta ?? null)}</dd></div>
            <div><dt className="text-xs text-textMuted">Cargo Space</dt><dd className="font-medium text-heading tabular-nums">{Number(trackResult?.cargo_sqft).toLocaleString('en-PH')} sq.ft</dd></div>
          </dl>

          {qrDataUrl && (
            <div className="flex shrink-0 flex-col items-center rounded-xl border border-gold-line/70 bg-white p-2.5 text-center">
              <img
                src={qrDataUrl}
                alt={`QR code for waybill ${trackResult?.waybill_number}`}
                className="h-24 w-24"
              />
              <span className="mt-1 font-mono text-[11px] font-semibold text-navy">
                {trackResult?.waybill_number}
              </span>
            </div>
          )}
        </div>

        <div className="mb-5 flex flex-wrap items-center gap-2 border-y border-gold-line/40 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={printing}
            disabled={printing || exportingPdf}
            onClick={() => void handlePrintWaybill()}
            className="inline-flex items-center gap-1.5 bg-white"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print Waybill
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={exportingPdf}
            disabled={printing || exportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center gap-1.5 bg-white"
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            Export PDF
          </Button>
          <span className="text-xs text-textMuted">
            Includes QR code &amp; waybill particulars (without live status).
          </span>
        </div>

        {docError && (
          <p className="mb-4 rounded-lg border border-error/30 bg-error/5 p-3 text-xs text-error" role="alert">
            {docError}
          </p>
        )}

        <h4 className="mb-3 text-sm font-semibold text-heading">Tracking history</h4>
        {trackResult?.status_history.length ? (
          <div className="border-l-2 border-gold-line pl-5 space-y-4">
            {trackResult.status_history.map((event, index) => (
              <div key={`${event.logged_at}-${index}`} className="relative">
                <div className="absolute -left-[29px] top-1" aria-hidden="true">
                  <div className="w-4 h-4 rounded-full bg-gold-line flex items-center justify-center">
                    <div className="w-2 h-2 rounded-full bg-navy" />
                  </div>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-heading">{formatTrackingStatus(event.status)}</p>
                    <p className="text-xs text-textMuted">{formatDateTime(event.logged_at)}</p>
                    {event.location_name && <p className="mt-1 text-xs text-textMuted">{event.location_name}</p>}
                    {event.remarks && <p className="mt-1 text-sm text-textMuted">{event.remarks}</p>}
                  </div>
                  <span className={`h-fit rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${trackingStatusStyle(event.status)}`}>
                    {formatTrackingStatus(event.status)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-textMuted">No tracking updates have been recorded yet.</p>
        )}
      </div>
    )
  }

  return (
    <AuthShell backHref="/login" backLabel="Staff sign in">
      <div className="w-full max-w-[719px] space-y-5">
        <PublicNav
          activeTab={isScheduleRoute ? 'schedule' : 'home'}
          onTabChange={handleTabChange}
        />

        <AuthCard
          title="Track Your Shipment"
          subtitle="Enter the Waybill Number from your shipping receipt (e.g. 2613678)"
          titleIcon="Ship"
        >
          <TrackForm
            value={trackingCode}
            onChange={handleTrackingCodeChange}
            onSubmit={() => void handleTrack()}
            onScanQr={() => setScannerOpen(true)}
            loading={loading}
            error={error}
          />

          {requestError && (
            <p className="mt-4 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
              {requestError}
            </p>
          )}

          {loading && !trackResult && renderLoadingSkeleton()}

          {trackResult && !loading && renderFoundTimeline()}

          {notFoundCode && !loading && renderNotFound()}
        </AuthCard>

        <VesselScheduleTable
          schedules={schedules}
          loading={schedulesLoading}
          title="Vessel Schedules"
          subtitle="Upcoming departures from Iligan"
          emptyMessage="No scheduled voyages available right now."
          onViewAll={() => navigate('/schedule')}
        />
      </div>

      <QrScannerModal
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onScanSuccess={(scannedCode) => {
          void handleTrack(scannedCode)
        }}
      />
    </AuthShell>
  )
}
