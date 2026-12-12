import { AuthShell } from '@/layouts/auth-shell'
import { AuthCard } from '@/components/organisms/auth-card'
import { PublicNav } from '@/components/molecules/public-nav'
import { TrackForm } from '@/components/molecules/track-form'
import { VesselScheduleTable } from '@/components/organisms/vessel-schedule-table'
import { useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/auth-context'
import { fetchVoyages, toSchedules, type VesselSchedule } from '@/lib/voyages'
import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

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
  etd: string | null
  eta: string | null
  status_history: TrackingStatusEvent[]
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
  const { token } = useAuth()

  const [trackingCode, setTrackingCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [requestError, setRequestError] = useState('')
  const [notFoundCode, setNotFoundCode] = useState('')
  const [trackResult, setTrackResult] = useState<PublicTrackingResult | null>(null)
  const [schedules, setSchedules] = useState<VesselSchedule[]>([])
  const [schedulesLoading, setSchedulesLoading] = useState(false)

  // The voyages endpoint requires staff auth; signed-out visitors get a sign-in prompt.
  useEffect(() => {
    if (!token) {
      setSchedules([])
      return
    }
    const controller = new AbortController()
    const loadSchedules = async () => {
      setSchedulesLoading(true)
      try {
        setSchedules(toSchedules(await fetchVoyages(token, controller.signal)).slice(0, 5))
      } catch {
        if (!controller.signal.aborted) setSchedules([])
      } finally {
        if (!controller.signal.aborted) setSchedulesLoading(false)
      }
    }
    void loadSchedules()
    return () => controller.abort()
  }, [token])

  const handleTrack = async () => {
    const query = trackingCode.trim()
    if (!query) {
      setError('Enter your waybill number or tracking code.')
      setTrackResult(null)
      return
    }
    setError('')
    setRequestError('')
    setNotFoundCode('')
    setLoading(true)
    setTrackResult(null)

    try {
      const response = await axios.get<{ success: boolean; data?: PublicTrackingResult }>(
        `${API_BASE_URL}/public/waybills/${encodeURIComponent(query)}`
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
        We could not locate a shipment for waybill number or code <span className="font-medium text-heading">"{notFoundCode}"</span>.
        Please verify the entry and try again.
      </p>
    </div>
  )

  // Show found timeline card
  const renderFoundTimeline = () => (
    <div className="mt-6 p-4 bg-page rounded-[var(--radius-control)] border border-gold-line" role="status" aria-live="polite">
      <h3 className="text-h3 mb-4 flex items-center gap-2">
        <span className="text-success-text font-bold">Shipment Found</span>
      </h3>

      <div className="mb-4 space-y-2">
        <p className="text-sm text-textMuted">Waybill: <span className="font-medium text-heading">{trackResult?.waybill_number}</span></p>
        <p className="text-sm text-textMuted">Shipper: <span className="font-medium text-heading">{trackResult?.client_name || '—'}</span></p>
        <p className="text-sm text-textMuted">Voyage: <span className="font-medium text-heading">{trackResult?.voyage_number}</span></p>
        <p className="text-sm text-textMuted">Vessel: <span className="font-medium text-heading">{trackResult?.vessel_name}</span></p>
        <p className="text-sm text-textMuted">
          Route: <span className="font-medium text-heading">{trackResult?.origin_port} to {trackResult?.destination_port}</span>
        </p>
        <p className="text-sm text-textMuted">Cargo space: <span className="font-medium text-heading">{Number(trackResult?.cargo_sqft).toLocaleString('en-PH')} sq.ft</span></p>
        <p className="text-sm text-textMuted">Departure: <span className="font-medium text-heading">{formatDateTime(trackResult?.etd ?? null)}</span></p>
        <p className="text-sm text-textMuted">Estimated arrival: <span className="font-medium text-heading">{formatDateTime(trackResult?.eta ?? null)}</span></p>
        <p className="text-sm text-textMuted">
          Current status:{' '}
          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${trackingStatusStyle(trackResult?.status ?? '')}`}>
            {formatTrackingStatus(trackResult?.status ?? '')}
          </span>
        </p>
      </div>

      <h4 className="mb-3 text-sm font-semibold text-heading">Tracking history</h4>
      {trackResult?.status_history.length ? (
        <div className="border-l-2 border-gold-line pl-4 space-y-4">
          {trackResult.status_history.map((event, index) => (
            <div key={`${event.logged_at}-${index}`} className="relative">
              <div className="absolute -left-[-10px] top-1">
                <div className="w-4 h-4 rounded-full bg-gold-line flex items-center justify-center">
                  <div className="w-2 h-2 rounded-full bg-success-bg"></div>
                </div>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-heading">{formatTrackingStatus(event.status)}</p>
                  <p className="text-xs text-textMuted">{formatDateTime(event.logged_at)}</p>
                  {event.location_name && <p className="mt-1 text-xs text-textMuted">{event.location_name}</p>}
                  {event.remarks && <p className="mt-1 text-sm text-textMuted">{event.remarks}</p>}
                </div>
                <span className={`h-fit rounded-full px-2 py-0.5 text-xs font-medium ${trackingStatusStyle(event.status)}`}>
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

  return (
    <AuthShell backHref="/login" backLabel="Staff sign in">
      <div className="w-full max-w-[719px] space-y-5">
        <PublicNav
          activeTab={isScheduleRoute ? 'schedule' : 'home'}
          onTabChange={handleTabChange}
        />

        <AuthCard
          title="Track Your Shipment!"
          subtitle="Enter your waybill number or the tracking code from your booking receipt"
          titleIcon="Ship"
        >
          <TrackForm
            value={trackingCode}
            onChange={handleTrackingCodeChange}
            onSubmit={handleTrack}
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
          emptyMessage={token ? 'No scheduled voyages yet.' : 'Sign in to view schedules.'}
          onViewAll={() => navigate('/schedule')}
        />
      </div>
    </AuthShell>
  )
}
