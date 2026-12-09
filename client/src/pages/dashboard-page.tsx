import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Icon } from '@/components/ui/icon'
import { DonutChart, type DonutSegment } from '@/components/organisms/donut-chart'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'
import { useNavigate } from 'react-router-dom'
import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import axios from 'axios'
import { downloadTextFile } from '@/lib/waybill-utils'

interface ExecutiveSummary {
  voyage_number: string
  vessel_name: string
  total_bookings: number | string | null
  total_revenue: number | string | null
  total_deck_usage: number | string | null
  voyage_status: string
}

interface AdminWaybill {
  waybill_id: string
  current_status: string
}

interface VoyageCapacity {
  voyage_id: number
  voyage_number: string
  vessel_name: string
  voyage_status: string
  remaining_sqft?: number | string | null
  remaining_rooms?: number | string | null
}

interface AuditActivity {
  audit_id: number
  table_name: string
  operation: string
  record_id: string | null
  changed_by: string | null
  changed_at: string
}

interface PanelState<T> {
  data: T[]
  loading: boolean
  error: boolean
}

type PerformanceMetric = 'bookings' | 'revenue' | 'cargo'

const emptyPanel = <T,>(): PanelState<T> => ({ data: [], loading: true, error: false })
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
const performanceMetrics: { value: PerformanceMetric; label: string }[] = [
  { value: 'cargo', label: 'Cargo space' },
  { value: 'bookings', label: 'Bookings' },
  { value: 'revenue', label: 'Revenue' },
]

async function getRows<T>(path: string, token: string | null): Promise<T[]> {
  const response = await axios.get(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!Array.isArray(response.data?.data)) throw new Error('Unexpected API response')
  return response.data.data as T[]
}

const numberValue = (value: number | string | null | undefined) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const normalizedStatus = (status: string) => status.trim().toUpperCase().replace(/[\s-]+/g, '_')

function getStatusDistribution(waybills: AdminWaybill[]): DonutSegment[] {
  const groups = [
    { label: 'Booked', statuses: ['BOOKED'], color: '#2F6FED' },
    { label: 'En route', statuses: ['EN_ROUTE'], color: '#3DC47A' },
    { label: 'At gate/yard', statuses: ['GATE_CHECKED_IN', 'STAGED'], color: '#F5822A' },
    { label: 'Loaded/in transit', statuses: ['LOADED', 'IN_TRANSIT'], color: '#14304F' },
    { label: 'Delivered', statuses: ['DELIVERED'], color: '#B89600' },
  ]
  const counts = new Map(groups.map(({ label }) => [label, 0]))
  let other = 0

  for (const waybill of waybills) {
    const status = normalizedStatus(waybill.current_status ?? '')
    const group = groups.find(({ statuses }) => statuses.includes(status))
    if (group) counts.set(group.label, (counts.get(group.label) ?? 0) + 1)
    else other += 1
  }

  const segments = groups.map(({ label, color }) => ({ label, color, value: counts.get(label) ?? 0 }))
  if (other > 0) segments.push({ label: 'Other', color: '#6B7280', value: other })
  return segments
}

function getVoyageStatusDistribution(voyages: ExecutiveSummary[]): DonutSegment[] {
  const groups = [
    { label: 'Scheduled', status: 'SCHEDULED', color: '#2F6FED' },
    { label: 'Boarding', status: 'BOARDING', color: '#F5822A' },
    { label: 'Departed', status: 'DEPARTED', color: '#14304F' },
    { label: 'Arrived', status: 'ARRIVED', color: '#3DC47A' },
    { label: 'Cancelled', status: 'CANCELLED', color: '#6B7280' },
  ]
  const counts = new Map(groups.map(({ label }) => [label, 0]))
  let other = 0

  for (const voyage of voyages) {
    const status = normalizedStatus(voyage.voyage_status ?? '')
    const group = groups.find((candidate) => candidate.status === status)
    if (group) counts.set(group.label, (counts.get(group.label) ?? 0) + 1)
    else other += 1
  }

  const segments = groups.map(({ label, color }) => ({ label, color, value: counts.get(label) ?? 0 }))
  if (other > 0) segments.push({ label: 'Other', color: '#9CA3AF', value: other })
  return segments
}

function getPerformanceValue(voyage: ExecutiveSummary, metric: PerformanceMetric): number {
  if (metric === 'bookings') return numberValue(voyage.total_bookings)
  if (metric === 'revenue') return numberValue(voyage.total_revenue)
  return numberValue(voyage.total_deck_usage)
}

function formatPerformanceValue(value: number, metric: PerformanceMetric): string {
  if (metric === 'bookings') return `${value.toLocaleString('en-PH')} bookings`
  if (metric === 'revenue') return `PHP ${value.toLocaleString('en-PH', { maximumFractionDigits: 0 })}`
  return `${value.toLocaleString('en-PH', { maximumFractionDigits: 0 })} sqft`
}

function csvCell(value: string | number): string {
  const text = String(value)
  const safeText = typeof value === 'string' && /^[\t\r\n ]*[=+\-@]/.test(text)
    ? `'${text}`
    : text
  return `"${safeText.replace(/"/g, '""')}"`
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-error/30 bg-error/5 p-5" role="alert">
      <p className="text-sm text-textPrimary">{message}</p>
      <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={onRetry}>Retry</Button>
    </div>
  )
}

export function DashboardPage() {
  const { token, user } = useAuth()
  const navigate = useNavigate()
  const isAdmin = user?.role === 'ADMIN'
  const [summary, setSummary] = useState(() => emptyPanel<ExecutiveSummary>())
  const [shipments, setShipments] = useState(() => emptyPanel<AdminWaybill>())
  const [voyages, setVoyages] = useState(() => emptyPanel<VoyageCapacity>())
  const [activity, setActivity] = useState(() => emptyPanel<AuditActivity>())
  const [performanceMetric, setPerformanceMetric] = useState<PerformanceMetric>('cargo')

  const loadPanel = useCallback(async <T,>(
    path: string,
    setPanel: Dispatch<SetStateAction<PanelState<T>>>
  ) => {
    setPanel((current) => ({ ...current, loading: true, error: false }))
    try {
      const data = await getRows<T>(path, token)
      setPanel({ data, loading: false, error: false })
    } catch {
      setPanel((current) => ({ ...current, loading: false, error: true }))
    }
  }, [token])

  const refreshDashboard = () => {
    void loadPanel('/executive/summary', setSummary)
    if (isAdmin) {
      void loadPanel('/gate/waybills', setShipments)
      void loadPanel('/master/voyages', setVoyages)
      void loadPanel('/admin/audit-logs?table=waybills&limit=5', setActivity)
    }
  }

  const exportReport = () => {
    const header = ['Voyage Number', 'Vessel', 'Bookings', 'Booked Revenue (PHP)', 'Booked Cargo (sqft)', 'Status']
    const rows = summary.data.map((voyage) => [
      voyage.voyage_number,
      voyage.vessel_name,
      numberValue(voyage.total_bookings),
      numberValue(voyage.total_revenue),
      numberValue(voyage.total_deck_usage),
      voyage.voyage_status,
    ])
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
    const reportDate = new Date().toISOString().slice(0, 10)
    downloadTextFile(`executive-voyage-report-${reportDate}.csv`, `\uFEFF${csv}`)
  }

  useEffect(() => {
    void loadPanel('/executive/summary', setSummary)
    if (isAdmin) {
      void loadPanel('/gate/waybills', setShipments)
      void loadPanel('/master/voyages', setVoyages)
      void loadPanel('/admin/audit-logs?table=waybills&limit=5', setActivity)
    }
  }, [isAdmin, loadPanel])

  const summaryBookings = summary.data.reduce((sum, voyage) => sum + numberValue(voyage.total_bookings), 0)
  const shipmentTotal = isAdmin && !shipments.error && !shipments.loading ? shipments.data.length : summaryBookings
  const activeVoyages = summary.data.filter((voyage) =>
    ['SCHEDULED', 'BOARDING', 'DEPARTED'].includes(normalizedStatus(voyage.voyage_status))
  ).length
  const totalRevenue = summary.data.reduce((sum, voyage) => sum + numberValue(voyage.total_revenue), 0)
  const totalCargoSpace = summary.data.reduce((sum, voyage) => sum + numberValue(voyage.total_deck_usage), 0)
  const statusDistribution = useMemo(() => getStatusDistribution(shipments.data), [shipments.data])
  const voyageStatusDistribution = useMemo(() => getVoyageStatusDistribution(summary.data), [summary.data])
  const performanceRows = useMemo(() => summary.data
    .map((voyage) => ({ voyage, value: getPerformanceValue(voyage, performanceMetric) }))
    .sort((a, b) => b.value - a.value), [performanceMetric, summary.data])
  const maxPerformanceValue = Math.max(0, ...performanceRows.map(({ value }) => value))
  const voyageStatusTotal = voyageStatusDistribution.reduce((sum, status) => sum + status.value, 0)
  const refreshing = summary.loading || (
    isAdmin && (shipments.loading || voyages.loading || activity.loading)
  )

  const stats = [
    { icon: 'Truck', label: 'Total Shipments', value: summary.loading ? '—' : summary.error ? 'Unavailable' : shipmentTotal.toLocaleString() },
    { icon: 'DollarSign', label: 'Booked Revenue', value: summary.loading ? '—' : summary.error ? 'Unavailable' : `PHP ${totalRevenue.toLocaleString('en-PH', { maximumFractionDigits: 0 })}` },
    { icon: 'Ship', label: 'Active Voyages', value: summary.loading ? '—' : summary.error ? 'Unavailable' : activeVoyages.toLocaleString() },
    { icon: 'Box', label: 'Cargo Booked', value: summary.loading ? '—' : summary.error ? 'Unavailable' : `${totalCargoSpace.toLocaleString('en-PH', { maximumFractionDigits: 0 })} sqft` },
  ]

  return (
    <AppPage>
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-navy">TRANS-TRACK · ILIGAN BRANCH</p>
          <h2 className="mt-1 text-h1">Operations Overview</h2>
          <p className="mt-2 text-sm text-slate">
            {isAdmin
              ? 'Shipment activity, voyage capacity, and recent changes.'
              : 'Live bookings, revenue, and cargo-space analysis by voyage.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={summary.loading || summary.error || summary.data.length === 0}
            onClick={exportReport}
          >
            Export voyage report
          </Button>
          <Button type="button" variant="outline" size="sm" loading={refreshing} onClick={refreshDashboard}>
            Refresh dashboard
          </Button>
        </div>
      </header>

      {summary.error && (
        <ErrorPanel message="Dashboard metrics are temporarily unavailable." onRetry={() => void loadPanel('/executive/summary', setSummary)} />
      )}

      <section className="card-base mb-6 p-5 sm:p-6" aria-labelledby="overview-heading">
        <CardHeader id="overview-heading" icon="TrendingUp" title="Branch Overview" className="px-0 pt-0 pb-5" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="flex min-h-[104px] min-w-0 items-center gap-3 rounded-xl bg-page p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-navy">
                <Icon name={stat.icon} size="md" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium leading-snug text-slate">{stat.label}</p>
                <p className="mt-1 whitespace-nowrap text-xl font-semibold leading-tight text-heading">{stat.value}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {isAdmin && (
          <section className="card-base p-5 sm:p-6 xl:col-span-5" aria-labelledby="shipment-status-heading">
            <CardHeader id="shipment-status-heading" icon="Pie" title="Shipment Status" className="px-0 pt-0 pb-5" />
            {shipments.loading ? (
              <div className="h-48 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading shipment statuses" />
            ) : shipments.error ? (
              <ErrorPanel message="Shipment status is temporarily unavailable." onRetry={() => void loadPanel('/gate/waybills', setShipments)} />
            ) : (
              <DonutChart data={statusDistribution} total={shipments.data.length} size={190} />
            )}
          </section>
        )}

        <section className={`card-base p-5 sm:p-6 ${isAdmin ? 'xl:col-span-7' : 'xl:col-span-12'}`} aria-labelledby="voyage-overview-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <CardHeader id="voyage-overview-heading" icon="Ship" title={isAdmin ? 'Voyage Capacity' : 'Shipping Analytics'} className="px-0 pt-0 pb-5" />
            {isAdmin && <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/fleet')}>Manage fleet</Button>}
          </div>
          {isAdmin ? (
            voyages.loading ? (
              <div className="h-44 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading voyage capacity" />
            ) : voyages.error ? (
              <ErrorPanel message="Voyage capacity is temporarily unavailable." onRetry={() => void loadPanel('/master/voyages', setVoyages)} />
            ) : voyages.data.length === 0 ? (
              <p className="rounded-lg bg-page p-5 text-sm text-slate">No voyages are scheduled yet.</p>
            ) : (
              <ul className="grid grid-cols-1 gap-3">
                {voyages.data.map((voyage) => (
                  <li key={voyage.voyage_id} className="rounded-xl bg-page p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-heading">{voyage.voyage_number}</h3>
                        <p className="mt-1 text-sm text-slate">{voyage.vessel_name}</p>
                      </div>
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate">{voyage.voyage_status}</span>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white pt-3 text-sm">
                      <div>
                        <dt className="text-slate">Deck space remaining</dt>
                        <dd className="mt-1 font-semibold tabular-nums text-heading">{voyage.remaining_sqft == null ? 'Capacity unavailable' : `${numberValue(voyage.remaining_sqft).toFixed(2)} sqft`}</dd>
                      </div>
                      <div>
                        <dt className="text-slate">Rooms remaining</dt>
                        <dd className="mt-1 font-semibold tabular-nums text-heading">{voyage.remaining_rooms == null ? 'Unavailable' : numberValue(voyage.remaining_rooms).toLocaleString('en-PH')}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            )
          ) : summary.loading ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.65fr)]" role="status" aria-label="Loading shipping analytics">
              <div className="h-64 animate-pulse rounded-lg bg-page" />
              <div className="h-64 animate-pulse rounded-lg bg-page" />
            </div>
          ) : summary.error ? (
            <p className="rounded-lg bg-page p-5 text-sm text-slate">Shipping analytics are unavailable. Use Refresh dashboard to try again.</p>
          ) : summary.data.length === 0 ? (
            <p className="rounded-lg bg-page p-5 text-sm text-slate">No voyage metrics are available yet.</p>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.65fr)]">
              <div className="min-w-0">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-heading">Voyage performance</h3>
                    <p className="mt-1 text-xs text-textMuted">Compare shipping metrics across voyages.</p>
                  </div>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Select shipping metric">
                    {performanceMetrics.map((metric) => (
                      <Button
                        key={metric.value}
                        type="button"
                        size="sm"
                        variant={performanceMetric === metric.value ? 'primary' : 'outline'}
                        aria-pressed={performanceMetric === metric.value}
                        onClick={() => setPerformanceMetric(metric.value)}
                      >
                        {metric.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <ul className="divide-y divide-gray-100" aria-label={`${performanceMetrics.find((metric) => metric.value === performanceMetric)?.label} by voyage`}>
                  {performanceRows.map(({ voyage, value }) => {
                    const width = maxPerformanceValue > 0 ? (value / maxPerformanceValue) * 100 : 0
                    return (
                      <li key={voyage.voyage_number} className="py-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div>
                            <p className="font-semibold text-heading">{voyage.voyage_number}</p>
                            <p className="text-xs text-slate">{voyage.vessel_name}</p>
                          </div>
                          <span className="text-sm font-semibold tabular-nums text-heading">
                            {formatPerformanceValue(value, performanceMetric)}
                          </span>
                        </div>
                        <div
                          className="mt-2 h-2 overflow-hidden rounded-full bg-page"
                          role="meter"
                          aria-valuemin={0}
                          aria-valuemax={maxPerformanceValue || 1}
                          aria-valuenow={value}
                          aria-valuetext={formatPerformanceValue(value, performanceMetric)}
                          aria-label={`${voyage.voyage_number} ${performanceMetrics.find((metric) => metric.value === performanceMetric)?.label}`}
                        >
                          <div className="h-full rounded-full bg-brandYellow transition-[width]" style={{ width: `${width}%` }} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
                {performanceMetric === 'cargo' && (
                  <p className="mt-3 text-xs text-textMuted">Cargo space shows booked deck area, not remaining capacity.</p>
                )}
              </div>

              <div className="border-t border-gray-100 pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="mb-4">
                  <h3 className="font-semibold text-heading">Voyage status</h3>
                  <p className="mt-1 text-xs text-textMuted">{voyageStatusTotal.toLocaleString()} voyages</p>
                </div>
                <ul className="space-y-4" aria-label="Voyage status distribution">
                  {voyageStatusDistribution.map((status) => {
                    const width = voyageStatusTotal > 0 ? (status.value / voyageStatusTotal) * 100 : 0
                    return (
                      <li key={status.label}>
                        <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                          <span className="flex items-center gap-2 text-textPrimary">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: status.color }} aria-hidden="true" />
                            {status.label}
                          </span>
                          <span className="font-semibold tabular-nums text-heading">{status.value.toLocaleString()}</span>
                        </div>
                        <div
                          className="h-2 overflow-hidden rounded-full bg-page"
                          role="meter"
                          aria-valuemin={0}
                          aria-valuemax={Math.max(voyageStatusTotal, 1)}
                          aria-valuenow={status.value}
                          aria-valuetext={`${status.value} ${status.label.toLowerCase()} voyages`}
                          aria-label={`${status.label} voyages`}
                        >
                          <div className="h-full rounded-full transition-[width]" style={{ width: `${width}%`, backgroundColor: status.color }} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>
          )}
        </section>

        {isAdmin && (
          <section className="card-base p-5 sm:p-6 xl:col-span-12" aria-labelledby="activity-heading">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <CardHeader id="activity-heading" icon="FileEdit" title="Recent Waybill Activity" className="px-0 pt-0 pb-5" />
              <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/audit')}>View audit logs</Button>
            </div>
            {activity.loading ? (
              <div className="h-32 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading recent activity" />
            ) : activity.error ? (
              <ErrorPanel message="Recent waybill activity is temporarily unavailable." onRetry={() => void loadPanel('/admin/audit-logs?table=waybills&limit=5', setActivity)} />
            ) : activity.data.length === 0 ? (
              <p className="rounded-lg bg-page p-5 text-sm text-slate">No waybill changes have been recorded yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {activity.data.map((item) => (
                  <li key={item.audit_id} className="grid gap-1 py-3 text-sm sm:grid-cols-[1fr_auto] sm:items-center">
                    <p className="text-textPrimary">
                      <span className="font-semibold text-heading">{item.operation}</span> on <span className="font-medium">{item.record_id ?? 'unknown record'}</span>
                      <span className="text-slate"> · {item.changed_by || 'Unknown actor'}</span>
                    </p>
                    <time className="text-xs text-slate" dateTime={item.changed_at}>
                      {Number.isNaN(Date.parse(item.changed_at)) ? 'Time unavailable' : new Date(item.changed_at).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </AppPage>
  )
}
