import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import axios from 'axios'
import { AuthShell } from '@/layouts/auth-shell'
import { AuthCard } from '@/components/organisms/auth-card'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

interface DriverWaybill {
  waybill_id: string
  status: string
  voyage_number: string
  vessel_name: string
  origin_port: string
  destination_port: string
  etd: string | null
  eta: string | null
}

interface DriverPing {
  ping_id: number
  ping_type: string
  latitude: number | string
  longitude: number | string
  ping_timestamp: string
}

interface DriverTrackingInfo {
  arrival_id: number
  token_valid_until: string
  waybill: DriverWaybill | null
  last_ping: DriverPing | null
}

function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message
    if (typeof message === 'string' && message.trim()) return message
    if (!error.response) return 'Cannot reach the server. Check your connection and try again.'
  }
  if (error instanceof Error && error.message) return error.message
  return fallback
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function statusVariant(status: string | undefined): 'success' | 'warning' | 'info' | 'default' {
  const normalized = (status || '').toLowerCase()
  if (normalized === 'delivered') return 'success'
  if (normalized === 'in transit' || normalized === 'loaded') return 'info'
  if (normalized === 'booked' || normalized === 'staged') return 'warning'
  return 'default'
}

export function DriverTrackPage() {
  const { token = '' } = useParams<{ token: string }>()
  const [tracking, setTracking] = useState<DriverTrackingInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState(false)
  const [shareError, setShareError] = useState('')
  const [shareNotice, setShareNotice] = useState('')

  const loadTracking = useCallback(async () => {
    if (!token) {
      setError('This tracking link is missing its access token.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      const response = await axios.get<{ success: boolean; data: DriverTrackingInfo }>(
        `${API_BASE_URL}/public/track/${encodeURIComponent(token)}`
      )
      if (!response.data?.success || !response.data.data) {
        throw new Error('The tracking link could not be loaded.')
      }
      setTracking(response.data.data)
    } catch (loadError) {
      setError(getApiErrorMessage(loadError, 'This tracking link is invalid or has expired.'))
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void loadTracking()
  }, [loadTracking])

  const handleShareLocation = () => {
    if (!token) return
    if (!('geolocation' in navigator)) {
      setShareError('Location sharing is not supported on this device or browser.')
      return
    }

    setSharing(true)
    setShareError('')
    setShareNotice('')

    navigator.geolocation.getCurrentPosition(
      (position) => {
        void (async () => {
          try {
            const response = await axios.post<{ success: boolean }>(
              `${API_BASE_URL}/public/track/${encodeURIComponent(token)}/pings`,
              {
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
              }
            )
            if (!response.data?.success) {
              throw new Error('The server did not confirm your location.')
            }
            setShareNotice('Location shared. The operations team can now see your position.')
            await loadTracking()
          } catch (shareFailure) {
            setShareError(getApiErrorMessage(shareFailure, 'Could not share your location. Try again.'))
          } finally {
            setSharing(false)
          }
        })()
      },
      (geoError) => {
        setSharing(false)
        const message =
          geoError.code === geoError.PERMISSION_DENIED
            ? 'Location permission was denied. Enable it in your browser settings to share your position.'
            : geoError.message || 'Could not get your current location.'
        setShareError(message)
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  }

  const waybill = tracking?.waybill ?? null

  return (
    <AuthShell backHref="/track">
      <AuthCard
        title="Driver Location"
        subtitle="Share your truck's position so the operations team can track this delivery."
        titleIcon="Truck"
      >
        {loading && (
          <p className="text-sm text-white/70" role="status">
            Loading trip details…
          </p>
        )}

        {!loading && error && (
          <div className="space-y-4">
            <p className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100" role="alert">
              {error}
            </p>
            <Button type="button" variant="secondary" onClick={() => void loadTracking()}>
              Try again
            </Button>
          </div>
        )}

        {!loading && !error && (
          <div className="space-y-5">
            {waybill ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-white/50">Waybill</p>
                    <p className="text-xl font-bold text-white">{waybill.waybill_id}</p>
                  </div>
                  <StatusBadge variant={statusVariant(waybill.status)}>{waybill.status}</StatusBadge>
                </div>

                <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-white/50">Voyage</dt>
                    <dd className="text-white/90">{waybill.voyage_number || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-white/50">Vessel</dt>
                    <dd className="text-white/90">{waybill.vessel_name || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-white/50">Route</dt>
                    <dd className="text-white/90">
                      {waybill.origin_port || '—'} → {waybill.destination_port || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-white/50">Estimated arrival</dt>
                    <dd className="text-white/90">{formatDateTime(waybill.eta)}</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <p className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-white/70">
                No waybill is linked to this link yet.
              </p>
            )}

            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="text-sm font-semibold text-white">Last reported position</p>
              {tracking?.last_ping ? (
                <div className="mt-2 space-y-1 text-sm text-white/80">
                  <p>
                    {Number(tracking.last_ping.latitude).toFixed(5)}, {Number(tracking.last_ping.longitude).toFixed(5)}
                  </p>
                  <p className="text-white/50">
                    {tracking.last_ping.ping_type} · {formatDateTime(tracking.last_ping.ping_timestamp)}
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-white/60">No location has been shared yet.</p>
              )}
              <p className="mt-3 text-xs text-white/40">
                Link valid until {formatDateTime(tracking?.token_valid_until)}
              </p>
            </div>

            {shareError && (
              <p className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100" role="alert">
                {shareError}
              </p>
            )}
            {shareNotice && (
              <p className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-sm text-emerald-100" role="status">
                {shareNotice}
              </p>
            )}

            <Button type="button" size="full-width" onClick={handleShareLocation} loading={sharing} disabled={sharing}>
              {sharing ? 'Getting your location…' : 'Share my current location'}
            </Button>
            <p className="text-center text-xs text-white/40">
              Your browser will ask for permission before sending your GPS coordinates.
            </p>
          </div>
        )}
      </AuthCard>
    </AuthShell>
  )
}
