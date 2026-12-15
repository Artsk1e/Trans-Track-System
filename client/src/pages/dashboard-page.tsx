import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Icon } from '@/components/ui/icon'
import { StatusBadge } from '@/components/ui/status-badge'
import { DonutChart, ReportHistoryTable, type DonutSegment, type ReportHistoryItem } from '@/components/organisms'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getFrontendRole, useAuth } from '@/contexts/auth-context'
import { useNavigate } from 'react-router-dom'
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { api } from '@/lib/api'
import { downloadTextFile } from '@/lib/waybill-utils'

interface ExecutiveSummary {
  voyage_id: number
  voyage_number: string
  vessel_name: string
  departure: string
  total_bookings: number | string | null
  total_revenue: number | string | null
  total_deck_usage: number | string | null
  voyage_status: string
  paid_waybills: number | string | null
  partially_paid_waybills: number | string | null
  unpaid_waybills: number | string | null
  refunded_waybills: number | string | null
  total_deck_sqft?: number | string | null
  remaining_sqft?: number | string | null
  origin_port_code?: string | null
  destination_port_code?: string | null
  collected_revenue?: number | string | null
  partial_revenue?: number | string | null
  unpaid_revenue?: number | string | null
}

interface CargoMixRow {
  cargo_type: string
  count: number | string
  sqft: number | string
  revenue: number | string
}

interface PaymentModeMixRow {
  payment_mode: string
  count: number | string
  revenue: number | string
}

interface VoyageCapacityDetail {
  voyage_id?: number
  voyage_number: string
  vessel_name: string
  total_deck_sqft: number | string
  remaining_sqft: number | string
  used_sqft: number | string
  waybills_count: number | string
  booked_revenue?: number | string
  collected_revenue?: number | string
  partial_revenue?: number | string
  unpaid_revenue?: number | string
  paid_waybills?: number | string
  partially_paid_waybills?: number | string
  unpaid_waybills?: number | string
  refunded_waybills?: number | string
  cargo_mix?: CargoMixRow[]
  payment_mode_mix?: PaymentModeMixRow[]
}

interface CapacityPanelState {
  data: VoyageCapacityDetail | null
  loading: boolean
  error: boolean
}

interface AdminWaybill {
  waybill_id: string
  current_status: string
  voyage_number?: string
}

interface VoyageCapacity {
  voyage_id: number
  voyage_number: string
  vessel_name: string
  voyage_status: string
  remaining_sqft?: number | string | null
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

type SortKey = 'departure' | 'fill' | 'bookings' | 'revenue' | 'voyage'
type SortDir = 'asc' | 'desc'
type DatePreset = 'today' | '7d' | '30d' | 'all' | 'custom'

const emptyPanel = <T,>(): PanelState<T> => ({ data: [], loading: true, error: false })

const CARGO_LABELS: Record<string, string> = {
  ROLLING_CARGO: 'Rolling Cargo',
  LOOSE_CARGO: 'Loose Cargo',
  CONTAINER: 'Container',
}

const MODE_LABELS: Record<string, string> = {
  PREPAID: 'Prepaid',
  COLLECT: 'Collect',
  ACCOUNT: 'Account',
}

async function getRow<T>(path: string, token: string | null): Promise<T> {
  const response = await api.get(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!response.data?.data || typeof response.data.data !== 'object' || Array.isArray(response.data.data)) {
    throw new Error('Unexpected API response')
  }
  return response.data.data as T
}

const numberValue = (value: number | string | null | undefined) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const formatPeso = (value: number | string | null | undefined) =>
  `₱ ${numberValue(value).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`

const normalizedStatus = (status: string) => status.trim().toUpperCase().replace(/[\s-]+/g, '_')

const toIsoDate = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getFillPct(voyage: ExecutiveSummary): number {
  const total = numberValue(voyage.total_deck_sqft)
  if (total <= 0) return 0
  const used = numberValue(voyage.total_deck_usage)
  return Math.max(0, Math.min(100, Math.round((used / total) * 100)))
}

function voyageStatusBadgeVariant(status: string): 'success' | 'warning' | 'info' | 'default' {
  const normalized = normalizedStatus(status)
  if (normalized === 'ARRIVED' || normalized === 'SCHEDULED') return 'success'
  if (normalized === 'BOARDING') return 'warning'
  if (normalized === 'DEPARTED') return 'info'
  return 'default'
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
}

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
  const isAdmin = user ? getFrontendRole(user.role) === 'ADMIN' : false
  const [summary, setSummary] = useState(() => emptyPanel<ExecutiveSummary>())
  const [shipments, setShipments] = useState(() => emptyPanel<AdminWaybill>())
  const [voyages, setVoyages] = useState(() => emptyPanel<VoyageCapacity>())
  const [activity, setActivity] = useState(() => emptyPanel<AuditActivity>())

  // Unified filters (date range + preset + vessel + status)
  const [datePreset, setDatePreset] = useState<DatePreset>('all')
  const [departureFrom, setDepartureFrom] = useState('')
  const [departureTo, setDepartureTo] = useState('')
  const [draftDepartureFrom, setDraftDepartureFrom] = useState('')
  const [draftDepartureTo, setDraftDepartureTo] = useState('')
  const [vesselFilter, setVesselFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [sortKey, setSortKey] = useState<SortKey>('departure')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  const [detailVoyage, setDetailVoyage] = useState<ExecutiveSummary | null>(null)
  const [capacityPanels, setCapacityPanels] = useState<Record<number, CapacityPanelState>>({})
  const [reportHistory, setReportHistory] = useState<ReportHistoryItem[]>([])
  const reportHistoryRef = useRef<ReportHistoryItem[]>([])
  const reportSequence = useRef(0)
  const reportObjectUrls = useRef(new Set<string>())
  const panelControllers = useRef(new Map<unknown, AbortController>())
  const invalidDateRange = Boolean(draftDepartureFrom && draftDepartureTo && draftDepartureFrom > draftDepartureTo)

  const summaryPath = useMemo(() => {
    const query = new URLSearchParams()
    if (departureFrom) query.set('from', departureFrom)
    if (departureTo) query.set('to', departureTo)
    const queryString = query.toString()
    return `/executive/summary${queryString ? `?${queryString}` : ''}`
  }, [departureFrom, departureTo])

  const loadPanel = useCallback(async <T,>(
    path: string,
    setPanel: Dispatch<SetStateAction<PanelState<T>>>
  ) => {
    panelControllers.current.get(setPanel)?.abort()
    const controller = new AbortController()
    panelControllers.current.set(setPanel, controller)
    setPanel((current) => ({ ...current, loading: true, error: false }))
    try {
      const response = await api.get(path, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal: controller.signal,
      })
      if (!Array.isArray(response.data?.data)) throw new Error('Unexpected API response')
      setPanel({ data: response.data.data as T[], loading: false, error: false })
    } catch (err) {
      if (controller.signal.aborted) return
      void err
      setPanel((current) => ({ ...current, loading: false, error: true }))
    }
  }, [token])

  const refreshDashboard = () => {
    setCapacityPanels({})
    void loadPanel(summaryPath, setSummary)
    if (isAdmin) {
      void loadPanel('/gate/waybills', setShipments)
      void loadPanel('/master/voyages', setVoyages)
      void loadPanel('/admin/audit-logs?table=waybills&limit=5', setActivity)
    }
  }

  const loadCapacity = async (voyageId: number) => {
    setCapacityPanels((current) => ({
      ...current,
      [voyageId]: { data: current[voyageId]?.data ?? null, loading: true, error: false },
    }))
    try {
      const data = await getRow<VoyageCapacityDetail>(`/executive/voyages/${voyageId}/capacity`, token)
      setCapacityPanels((current) => ({
        ...current,
        [voyageId]: { data, loading: false, error: false },
      }))
    } catch {
      setCapacityPanels((current) => ({
        ...current,
        [voyageId]: { data: null, loading: false, error: true },
      }))
    }
  }

  const openBreakdownModal = (voyage: ExecutiveSummary) => {
    setDetailVoyage(voyage)
    const panel = capacityPanels[voyage.voyage_id]
    if (!panel?.data && !panel?.loading) void loadCapacity(voyage.voyage_id)
  }

  const applyPreset = (preset: DatePreset) => {
    const today = new Date()
    let from = ''
    let to = ''
    if (preset === 'today') {
      from = toIsoDate(today)
      to = toIsoDate(today)
    } else if (preset === '7d') {
      const start = new Date(today)
      start.setDate(today.getDate() - 6)
      from = toIsoDate(start)
      to = toIsoDate(today)
    } else if (preset === '30d') {
      const start = new Date(today)
      start.setDate(today.getDate() - 29)
      from = toIsoDate(start)
      to = toIsoDate(today)
    }
    setDatePreset(preset)
    setDraftDepartureFrom(from)
    setDraftDepartureTo(to)
    setDepartureFrom(from)
    setDepartureTo(to)
  }

  const applyDepartureFilter = () => {
    if (invalidDateRange) return
    setDatePreset(draftDepartureFrom || draftDepartureTo ? 'custom' : 'all')
    setDepartureFrom(draftDepartureFrom)
    setDepartureTo(draftDepartureTo)
  }

  const clearAllFilters = () => {
    applyPreset('all')
    setVesselFilter('ALL')
    setStatusFilter('ALL')
  }

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir(key === 'voyage' ? 'asc' : 'desc')
    }
  }

  const vesselOptions = useMemo(() => {
    const names = Array.from(new Set(summary.data.map((v) => v.vessel_name))).sort()
    return names
  }, [summary.data])

  const filteredVoyages = useMemo(() => {
    return summary.data.filter((voyage) => {
      if (vesselFilter !== 'ALL' && voyage.vessel_name !== vesselFilter) return false
      if (statusFilter !== 'ALL' && normalizedStatus(voyage.voyage_status) !== statusFilter) return false
      return true
    })
  }, [statusFilter, summary.data, vesselFilter])

  const sortedVoyages = useMemo(() => {
    const copy = [...filteredVoyages]
    copy.sort((a, b) => {
      let cmp = 0
      if (sortKey === 'voyage') cmp = a.voyage_number.localeCompare(b.voyage_number)
      else if (sortKey === 'departure') cmp = new Date(a.departure).getTime() - new Date(b.departure).getTime()
      else if (sortKey === 'fill') cmp = getFillPct(a) - getFillPct(b)
      else if (sortKey === 'bookings') cmp = numberValue(a.total_bookings) - numberValue(b.total_bookings)
      else if (sortKey === 'revenue') cmp = numberValue(a.total_revenue) - numberValue(b.total_revenue)
      return sortDir === 'asc' ? cmp : -cmp
    })
    return copy
  }, [filteredVoyages, sortDir, sortKey])

  // Daily breakdown grouped by scheduled departure date
  const dailyRows = useMemo(() => {
    const map = new Map<string, { date: string; voyages: number; bookings: number; revenue: number; collected: number; deckSqft: number }>()
    for (const v of filteredVoyages) {
      const parsed = new Date(v.departure)
      const key = Number.isNaN(parsed.getTime()) ? 'Unknown' : toIsoDate(parsed)
      const existing = map.get(key) ?? { date: key, voyages: 0, bookings: 0, revenue: 0, collected: 0, deckSqft: 0 }
      existing.voyages += 1
      existing.bookings += numberValue(v.total_bookings)
      existing.revenue += numberValue(v.total_revenue)
      existing.collected += numberValue(v.collected_revenue)
      existing.deckSqft += numberValue(v.total_deck_usage)
      map.set(key, existing)
    }
    return [...map.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10)
  }, [filteredVoyages])

  const exportReport = () => {
    const header = [
      'Voyage Number',
      'Vessel',
      'Route',
      'Departure',
      'Deck Fill (%)',
      'Booked Cargo (sqft)',
      'Remaining (sqft)',
      'Bookings',
      'Booked Revenue (PHP)',
      'Collected Revenue (PHP)',
      'Unpaid Revenue (PHP)',
      'Paid Waybills',
      'Partially Paid Waybills',
      'Unpaid Waybills',
      'Refunded Waybills',
      'Status',
    ]
    const rows = sortedVoyages.map((voyage) => [
      voyage.voyage_number,
      voyage.vessel_name,
      voyage.origin_port_code && voyage.destination_port_code ? `${voyage.origin_port_code} -> ${voyage.destination_port_code}` : '—',
      voyage.departure,
      getFillPct(voyage),
      numberValue(voyage.total_deck_usage),
      numberValue(voyage.remaining_sqft),
      numberValue(voyage.total_bookings),
      numberValue(voyage.total_revenue),
      numberValue(voyage.collected_revenue),
      numberValue(voyage.unpaid_revenue),
      numberValue(voyage.paid_waybills),
      numberValue(voyage.partially_paid_waybills),
      numberValue(voyage.unpaid_waybills),
      numberValue(voyage.refunded_waybills),
      voyage.voyage_status,
    ])
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
    const generatedAt = new Date()
    const reportDate = generatedAt.toISOString().slice(0, 10)
    const filename = `executive-voyage-report-${reportDate}.csv`
    const reportContent = `\uFEFF${csv}`
    downloadTextFile(filename, reportContent)

    const reportUrl = URL.createObjectURL(new Blob([reportContent], { type: 'text/csv;charset=utf-8' }))
    reportObjectUrls.current.add(reportUrl)
    reportSequence.current += 1
    const report: ReportHistoryItem = {
      reportId: `${reportDate}-${reportSequence.current}`,
      date: generatedAt.toLocaleString('en-PH'),
      downloadUrl: reportUrl,
    }
    const next = [report, ...reportHistoryRef.current]
    for (const expiredReport of next.slice(5)) {
      URL.revokeObjectURL(expiredReport.downloadUrl)
      reportObjectUrls.current.delete(expiredReport.downloadUrl)
    }
    reportHistoryRef.current = next.slice(0, 5)
    setReportHistory(reportHistoryRef.current)
  }

  useEffect(() => {
    void loadPanel(summaryPath, setSummary)
    if (isAdmin) {
      void loadPanel('/gate/waybills', setShipments)
      void loadPanel('/master/voyages', setVoyages)
      void loadPanel('/admin/audit-logs?table=waybills&limit=5', setActivity)
    }
  }, [isAdmin, loadPanel, summaryPath])

  useEffect(() => () => {
    for (const reportUrl of reportObjectUrls.current) URL.revokeObjectURL(reportUrl)
    reportObjectUrls.current.clear()
    reportHistoryRef.current = []
  }, [])

  const downloadPastReport = (report: ReportHistoryItem) => {
    const link = document.createElement('a')
    link.href = report.downloadUrl
    link.download = `executive-voyage-report-${report.reportId}.csv`
    link.click()
  }

  const hasActiveFilter = Boolean(departureFrom || departureTo || vesselFilter !== 'ALL' || statusFilter !== 'ALL')
  const filteredVoyageIds = useMemo(
    () => new Set(filteredVoyages.map((voyage) => voyage.voyage_id)),
    [filteredVoyages]
  )
  const filteredVoyageNumbers = useMemo(
    () => new Set(filteredVoyages.map((voyage) => voyage.voyage_number)),
    [filteredVoyages]
  )
  const filteredAdminVoyages = useMemo(
    () => (hasActiveFilter ? voyages.data.filter((voyage) => filteredVoyageIds.has(voyage.voyage_id)) : voyages.data),
    [hasActiveFilter, voyages.data, filteredVoyageIds]
  )
  const filteredShipments = useMemo(
    () => (hasActiveFilter
      ? shipments.data.filter((item) => Boolean(item.voyage_number && filteredVoyageNumbers.has(item.voyage_number)))
      : shipments.data),
    [hasActiveFilter, shipments.data, filteredVoyageNumbers]
  )

  const activeData = filteredVoyages
  const summaryBookings = activeData.reduce((sum, voyage) => sum + numberValue(voyage.total_bookings), 0)
  const shipmentTotal = isAdmin && !shipments.error && !shipments.loading ? filteredShipments.length : summaryBookings
  const activeVoyages = activeData.filter((voyage) =>
    ['SCHEDULED', 'BOARDING', 'DEPARTED'].includes(normalizedStatus(voyage.voyage_status))
  ).length
  const totalRevenue = activeData.reduce((sum, voyage) => sum + numberValue(voyage.total_revenue), 0)
  const totalCollected = activeData.reduce((sum, voyage) => sum + numberValue(voyage.collected_revenue), 0)
  const totalUnpaid = activeData.reduce((sum, voyage) => sum + numberValue(voyage.unpaid_revenue), 0)
  const collectionPct = totalRevenue > 0 ? Math.round((totalCollected / totalRevenue) * 100) : 0
  const totalDeckUsed = activeData.reduce((sum, voyage) => sum + numberValue(voyage.total_deck_usage), 0)
  const totalDeckCap = activeData.reduce((sum, voyage) => sum + numberValue(voyage.total_deck_sqft), 0)
  const avgFillPct = totalDeckCap > 0 ? Math.round((totalDeckUsed / totalDeckCap) * 100) : 0

  const statusDistribution = useMemo(() => getStatusDistribution(filteredShipments), [filteredShipments])
  const voyageStatusDistribution = useMemo(() => getVoyageStatusDistribution(filteredVoyages), [filteredVoyages])
  const voyageStatusTotal = voyageStatusDistribution.reduce((sum, status) => sum + status.value, 0)
  const refreshing = summary.loading || (
    isAdmin && (shipments.loading || voyages.loading || activity.loading)
  )

  const kpiCards = isAdmin
    ? [
        { icon: 'Truck', label: 'Total Shipments', value: summary.loading ? '—' : summary.error ? 'Unavailable' : shipmentTotal.toLocaleString(), sub: 'All waybills recorded' },
        { icon: 'DollarSign', label: 'Booked Revenue', value: summary.loading ? '—' : summary.error ? 'Unavailable' : formatPeso(totalRevenue), sub: `${collectionPct}% marked Paid` },
        { icon: 'Ship', label: 'Active Voyages', value: summary.loading ? '—' : summary.error ? 'Unavailable' : activeVoyages.toLocaleString(), sub: 'Scheduled, boarding, or sailed' },
        { icon: 'Box', label: 'Cargo Booked', value: summary.loading ? '—' : summary.error ? 'Unavailable' : `${totalDeckUsed.toLocaleString('en-PH', { maximumFractionDigits: 0 })} sqft`, sub: totalDeckCap > 0 ? `${avgFillPct}% avg fill` : 'Across voyages' },
      ]
    : [
        { icon: 'DollarSign', label: 'Booked Revenue', value: summary.loading ? '—' : summary.error ? 'Unavailable' : formatPeso(totalRevenue), sub: `${summaryBookings.toLocaleString()} waybills billed` },
        { icon: 'TrendingUp', label: 'Collected Revenue', value: summary.loading ? '—' : summary.error ? 'Unavailable' : formatPeso(totalCollected), sub: `${collectionPct}% collected · ${formatPeso(totalUnpaid)} unpaid` },
        { icon: 'Box', label: 'Avg Deck Fill', value: summary.loading ? '—' : summary.error ? 'Unavailable' : `${avgFillPct}%`, sub: `${totalDeckUsed.toLocaleString('en-PH')} / ${totalDeckCap.toLocaleString('en-PH')} sqft` },
        { icon: 'Ship', label: 'Active Voyages', value: summary.loading ? '—' : summary.error ? 'Unavailable' : activeVoyages.toLocaleString(), sub: `${filteredVoyages.length} matching filter` },
      ]

  const sortIndicator = (key: SortKey) => (sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '')
  const ariaSort = (key: SortKey): 'ascending' | 'descending' | 'none' =>
    sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'

  return (
    <AppPage>
      <header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-navy">TRANS-TRACK · ILIGAN BRANCH</p>
          <h2 className="mt-1 text-h1">{isAdmin ? 'Operations Overview' : 'Executive Dashboard'}</h2>
          <p className="mt-1 text-sm text-slate">
            {isAdmin
              ? 'Shipment activity, voyage capacity, and recent changes.'
              : 'Voyage profitability, deck utilization, collections, and daily shipping totals.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={summary.loading || summary.error || sortedVoyages.length === 0}
            onClick={exportReport}
          >
            Export CSV
          </Button>
          <Button type="button" variant="outline" size="sm" loading={refreshing} onClick={refreshDashboard}>
            Refresh
          </Button>
        </div>
      </header>

      {/* Unified Filter Bar (Admin & Executive) */}
      <form
        className="card-base mb-5 flex flex-wrap items-end gap-3 p-4"
        aria-label="Filter shipping analytics"
        onSubmit={(event) => {
          event.preventDefault()
          applyDepartureFilter()
        }}
      >
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick date presets">
            {([
              ['today', 'Today'],
              ['7d', '7D'],
              ['30d', '30D'],
              ['all', 'All'],
            ] as const).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                aria-pressed={datePreset === preset}
                onClick={() => applyPreset(preset)}
                className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                  datePreset === preset ? 'bg-navy text-white' : 'bg-page text-slate hover:bg-navy/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="min-w-[140px] flex-1 text-xs font-semibold text-slate">
            From
            <input
              className="mt-1 h-[38px] w-full rounded-lg border border-inputBorder/30 bg-page px-2.5 text-sm font-normal text-textPrimary"
              type="date"
              value={draftDepartureFrom}
              max={draftDepartureTo || undefined}
              onChange={(event) => setDraftDepartureFrom(event.target.value)}
            />
          </label>
          <label className="min-w-[140px] flex-1 text-xs font-semibold text-slate">
            To
            <input
              className="mt-1 h-[38px] w-full rounded-lg border border-inputBorder/30 bg-page px-2.5 text-sm font-normal text-textPrimary"
              type="date"
              value={draftDepartureTo}
              min={draftDepartureFrom || undefined}
              onChange={(event) => setDraftDepartureTo(event.target.value)}
            />
          </label>
          <label className="min-w-[150px] flex-1 text-xs font-semibold text-slate">
            Vessel
            <select
              className="mt-1 h-[38px] w-full rounded-lg border border-inputBorder/30 bg-page px-2.5 text-sm font-normal text-textPrimary"
              value={vesselFilter}
              onChange={(event) => setVesselFilter(event.target.value)}
            >
              <option value="ALL">All Vessels</option>
              {vesselOptions.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="min-w-[140px] flex-1 text-xs font-semibold text-slate">
            Status
            <select
              className="mt-1 h-[38px] w-full rounded-lg border border-inputBorder/30 bg-page px-2.5 text-sm font-normal text-textPrimary"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="BOARDING">Boarding</option>
              <option value="DEPARTED">Departed</option>
              <option value="ARRIVED">Arrived</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </label>

          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={invalidDateRange}>Apply</Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!departureFrom && !departureTo && !draftDepartureFrom && !draftDepartureTo && vesselFilter === 'ALL' && statusFilter === 'ALL'}
              onClick={clearAllFilters}
            >
              Clear
            </Button>
          </div>

          {invalidDateRange && (
            <p className="w-full text-sm text-error" role="alert">Departure start date must be on or before the end date.</p>
          )}
      </form>

      {summary.error && (
        <ErrorPanel message="Dashboard metrics are temporarily unavailable." onRetry={() => void loadPanel(summaryPath, setSummary)} />
      )}

      {/* Dense KPI Strip */}
      <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Branch KPI summary">
        {kpiCards.map((stat) => (
          <div key={stat.label} className="card-base flex min-w-0 items-center gap-3 p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-page text-navy">
              <Icon name={stat.icon} size="md" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate">{stat.label}</p>
              <p className="mt-0.5 truncate text-xl font-bold tabular-nums text-heading">{stat.value}</p>
              <p className="mt-0.5 truncate text-xs text-textMuted">{stat.sub}</p>
            </div>
          </div>
        ))}
      </section>

      {isAdmin ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <section className="card-base p-5 sm:p-6 xl:col-span-5" aria-labelledby="shipment-status-heading">
            <CardHeader id="shipment-status-heading" icon="Pie" title="Shipment Status" className="px-0 pt-0 pb-5" />
            {shipments.loading ? (
              <div className="h-48 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading shipment statuses" />
            ) : shipments.error ? (
              <ErrorPanel message="Shipment status is temporarily unavailable." onRetry={() => void loadPanel('/gate/waybills', setShipments)} />
            ) : (
              <DonutChart data={statusDistribution} total={filteredShipments.length} size={190} />
            )}
          </section>

          <section className="card-base p-5 sm:p-6 xl:col-span-7" aria-labelledby="voyage-overview-heading">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <CardHeader id="voyage-overview-heading" icon="Ship" title="Voyage Capacity" className="px-0 pt-0 pb-5" />
              <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/fleet?tab=voyages')}>Manage voyages</Button>
            </div>
            {voyages.loading ? (
              <div className="h-44 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading voyage capacity" />
            ) : voyages.error ? (
              <ErrorPanel message="Voyage capacity is temporarily unavailable." onRetry={() => void loadPanel('/master/voyages', setVoyages)} />
            ) : filteredAdminVoyages.length === 0 ? (
              <p className="rounded-lg bg-page p-5 text-sm text-slate">
                {hasActiveFilter ? 'No voyages match the selected filters.' : 'No voyages are scheduled yet.'}
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-3">
                {filteredAdminVoyages.map((voyage) => (
                  <li key={voyage.voyage_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-page p-4">
                    <div>
                      <h3 className="font-semibold text-heading">{voyage.voyage_number}</h3>
                      <p className="text-sm text-slate">{voyage.vessel_name}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="text-xs text-slate">Deck remaining</p>
                        <p className="font-semibold tabular-nums text-heading">
                          {voyage.remaining_sqft == null ? '—' : `${numberValue(voyage.remaining_sqft).toLocaleString('en-PH')} sq.ft`}
                        </p>
                      </div>
                      <StatusBadge variant={voyageStatusBadgeVariant(voyage.voyage_status)} className="whitespace-nowrap">
                        {formatStatusLabel(voyage.voyage_status)}
                      </StatusBadge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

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
        </div>
      ) : (
        <div className="space-y-5">
          {/* Unified Sortable Voyage Performance Table */}
          <section className="card-base p-5 sm:p-6" aria-labelledby="voyage-analytics-heading">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <CardHeader id="voyage-analytics-heading" icon="Ship" title="Shipping Analytics by Voyage" className="px-0 pt-0" />
              <p className="text-xs text-textMuted">Click a column header to sort, or expand a voyage for cargo and payment breakdown.</p>
            </div>

            {summary.loading ? (
              <div className="h-56 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading shipping analytics" />
            ) : summary.error ? (
              <p className="rounded-lg bg-page p-5 text-sm text-slate">Shipping analytics are unavailable. Use Refresh to try again.</p>
            ) : sortedVoyages.length === 0 ? (
              <p className="rounded-lg bg-page p-5 text-sm text-slate">No voyages match the selected filters.</p>
            ) : (
              <div className="overflow-x-auto" role="region" aria-label="Shipping analytics table" tabIndex={0}>
                <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-gold-line bg-page/70 text-xs font-semibold uppercase tracking-wide text-slate">
                      <th scope="col" className="px-3 py-3" aria-sort={ariaSort('voyage')}>
                        <button type="button" className="hover:text-navy" onClick={() => handleSort('voyage')}>
                          Voyage &amp; Vessel{sortIndicator('voyage')}
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-3" aria-sort={ariaSort('departure')}>
                        <button type="button" className="hover:text-navy" onClick={() => handleSort('departure')}>
                          Route &amp; ETD{sortIndicator('departure')}
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-3 text-center">Status</th>
                      <th scope="col" className="px-3 py-3" aria-sort={ariaSort('fill')}>
                        <button type="button" className="hover:text-navy" onClick={() => handleSort('fill')}>
                          Deck Fill{sortIndicator('fill')}
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-3 text-right" aria-sort={ariaSort('bookings')}>
                        <button type="button" className="hover:text-navy" onClick={() => handleSort('bookings')}>
                          Bookings{sortIndicator('bookings')}
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-3 text-right" aria-sort={ariaSort('revenue')}>
                        <button type="button" className="hover:text-navy" onClick={() => handleSort('revenue')}>
                          Revenue{sortIndicator('revenue')}
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedVoyages.map((voyage) => {
                      const fill = getFillPct(voyage)
                      const unpaidAmt = numberValue(voyage.unpaid_revenue)
                      const departureLabel = Number.isNaN(Date.parse(voyage.departure))
                        ? '—'
                        : new Date(voyage.departure).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                      return (
                        <tr key={voyage.voyage_id} className="border-b border-gray-100 last:border-0 align-top">
                          <td className="px-3 py-3.5">
                            <p className="font-semibold text-heading whitespace-nowrap">{voyage.voyage_number}</p>
                            <p className="text-xs text-slate">{voyage.vessel_name}</p>
                          </td>
                          <td className="px-3 py-3.5">
                            <p className="font-medium text-heading whitespace-nowrap">
                              {voyage.origin_port_code && voyage.destination_port_code
                                ? `${voyage.origin_port_code} → ${voyage.destination_port_code}`
                                : '—'}
                            </p>
                            <p className="text-xs text-slate whitespace-nowrap">{departureLabel}</p>
                          </td>
                          <td className="px-3 py-3.5 text-center">
                            <StatusBadge variant={voyageStatusBadgeVariant(voyage.voyage_status)} className="whitespace-nowrap">
                              {formatStatusLabel(voyage.voyage_status)}
                            </StatusBadge>
                          </td>
                          <td className="px-3 py-3.5 min-w-[150px]">
                            <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                              <span className={fill >= 90 ? 'text-error' : 'text-heading'}>{fill}%</span>
                              <span className="font-normal text-textMuted">
                                {numberValue(voyage.remaining_sqft).toLocaleString('en-PH')} left
                              </span>
                            </div>
                            <div
                              className="mt-1 h-2 w-full overflow-hidden rounded-full bg-page"
                              role="progressbar"
                              aria-label={`${voyage.voyage_number} deck utilization`}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={fill}
                            >
                              <div
                                className={`h-full rounded-full ${fill >= 90 ? 'bg-error' : fill >= 70 ? 'bg-warning' : 'bg-navy'}`}
                                style={{ width: `${fill}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-right tabular-nums">
                            <p className="font-semibold text-heading">{numberValue(voyage.total_bookings).toLocaleString()}</p>
                            <p className="text-xs text-textMuted">{numberValue(voyage.paid_waybills)} paid</p>
                          </td>
                          <td className="px-3 py-3.5 text-right tabular-nums">
                            <p className="font-semibold text-heading whitespace-nowrap">{formatPeso(voyage.total_revenue)}</p>
                            <p className={`text-xs whitespace-nowrap ${unpaidAmt > 0 ? 'text-warning' : 'text-textMuted'}`}>
                              {unpaidAmt > 0 ? `${formatPeso(unpaidAmt)} unpaid` : 'Settled'}
                            </p>
                          </td>
                          <td className="px-3 py-3.5 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-haspopup="dialog"
                              onClick={() => openBreakdownModal(voyage)}
                            >
                              Breakdown
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Bottom 2-Column Strip: Daily Summary + Status & Reports */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <section className="card-base p-5 sm:p-6 xl:col-span-8" aria-labelledby="daily-summary-heading">
              <CardHeader id="daily-summary-heading" icon="Calendar" title="Daily Departures & Revenue" className="px-0 pt-0 pb-4" />
              {dailyRows.length === 0 ? (
                <p className="rounded-lg bg-page p-4 text-sm text-slate">No daily records for the selected filters.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-gold-line text-xs font-semibold uppercase tracking-wide text-slate">
                        <th scope="col" className="py-2 pr-3">Date</th>
                        <th scope="col" className="py-2 px-3 text-right">Voyages</th>
                        <th scope="col" className="py-2 px-3 text-right">Waybills</th>
                        <th scope="col" className="py-2 px-3 text-right">Deck sq.ft</th>
                        <th scope="col" className="py-2 pl-3 text-right">Booked / Collected</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dailyRows.map((day) => (
                        <tr key={day.date} className="border-b border-gray-100 last:border-0">
                          <td className="py-2.5 pr-3 font-medium text-heading">{day.date}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-textPrimary">{day.voyages}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-textPrimary">{day.bookings}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate">{day.deckSqft.toLocaleString('en-PH')}</td>
                          <td className="py-2.5 pl-3 text-right tabular-nums">
                            <span className="font-semibold text-heading">{formatPeso(day.revenue)}</span>
                            <span className="ml-2 text-xs text-success-text">{formatPeso(day.collected)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card-base p-5 sm:p-6 xl:col-span-4" aria-labelledby="voyage-status-heading">
              <CardHeader id="voyage-status-heading" icon="Pie" title="Voyage Status" className="px-0 pt-0 pb-2" />
              <p className="mb-4 text-xs text-textMuted">{voyageStatusTotal.toLocaleString()} voyages in current view</p>
              <ul className="space-y-3" aria-label="Voyage status distribution">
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
                        aria-label={`${status.label} voyages`}
                      >
                        <div className="h-full rounded-full transition-[width]" style={{ width: `${width}%`, backgroundColor: status.color }} />
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          </div>

          <section className="card-base p-5 sm:p-6" aria-labelledby="report-history-heading">
            <CardHeader id="report-history-heading" icon="FileText" title="Recent Reports" className="px-0 pt-0 pb-2" />
            <p className="mb-4 text-xs text-textMuted">
              Reports exported during this session can be downloaded again below.
            </p>
            <ReportHistoryTable
              reports={reportHistory}
              emptyMessage="No reports exported in this session."
              onDownload={downloadPastReport}
            />
          </section>

          {/* Voyage Breakdown Modal */}
          <Dialog open={detailVoyage !== null} onOpenChange={(open) => { if (!open) setDetailVoyage(null) }}>
            <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
              {detailVoyage && (() => {
                const panel = capacityPanels[detailVoyage.voyage_id]
                return (
                  <>
                    <DialogHeader>
                      <DialogTitle>{detailVoyage.voyage_number} Breakdown</DialogTitle>
                      <DialogDescription>
                        {detailVoyage.vessel_name}
                        {detailVoyage.origin_port_code && detailVoyage.destination_port_code
                          ? ` · ${detailVoyage.origin_port_code} → ${detailVoyage.destination_port_code}`
                          : ''}
                      </DialogDescription>
                    </DialogHeader>
                    {panel?.loading ? (
                      <div className="h-32 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading voyage breakdown" />
                    ) : panel?.error ? (
                      <ErrorPanel message="Voyage breakdown is unavailable." onRetry={() => void loadCapacity(detailVoyage.voyage_id)} />
                    ) : panel?.data ? (
                      <div className="space-y-4 text-sm">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="rounded-xl bg-page p-3.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate">Deck Capacity</p>
                            <p className="mt-1 font-bold text-heading tabular-nums">
                              {numberValue(panel.data.used_sqft).toLocaleString('en-PH')} / {numberValue(panel.data.total_deck_sqft).toLocaleString('en-PH')} sq.ft
                            </p>
                            <p className="text-xs text-textMuted">{numberValue(panel.data.remaining_sqft).toLocaleString('en-PH')} sq.ft remaining</p>
                          </div>
                          <div className="rounded-xl bg-page p-3.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate">Collections</p>
                            <p className="mt-1 font-bold text-success-text tabular-nums">{formatPeso(panel.data.collected_revenue)} paid</p>
                            <p className="text-xs text-textMuted tabular-nums">{formatPeso(panel.data.unpaid_revenue)} unpaid</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-2 text-center text-xs">
                          <div className="rounded-xl bg-page p-2.5"><p className="text-textMuted">Paid</p><p className="mt-0.5 text-base font-bold text-heading">{numberValue(panel.data.paid_waybills)}</p></div>
                          <div className="rounded-xl bg-page p-2.5"><p className="text-textMuted">Partial</p><p className="mt-0.5 text-base font-bold text-heading">{numberValue(panel.data.partially_paid_waybills)}</p></div>
                          <div className="rounded-xl bg-page p-2.5"><p className="text-textMuted">Unpaid</p><p className="mt-0.5 text-base font-bold text-heading">{numberValue(panel.data.unpaid_waybills)}</p></div>
                          <div className="rounded-xl bg-page p-2.5"><p className="text-textMuted">Refund</p><p className="mt-0.5 text-base font-bold text-heading">{numberValue(panel.data.refunded_waybills)}</p></div>
                        </div>

                        {(panel.data.cargo_mix?.length ?? 0) > 0 && (
                          <div>
                            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate">Cargo Mix</h3>
                            <ul className="space-y-1.5">
                              {panel.data.cargo_mix?.map((row) => (
                                <li key={row.cargo_type} className="flex items-center justify-between rounded-lg bg-page px-3 py-2 text-xs">
                                  <span className="font-semibold text-heading">{CARGO_LABELS[row.cargo_type] ?? row.cargo_type}</span>
                                  <span className="tabular-nums text-slate">
                                    {numberValue(row.count)} wb · {numberValue(row.sqft).toLocaleString('en-PH')} sq.ft · {formatPeso(row.revenue)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {(panel.data.payment_mode_mix?.length ?? 0) > 0 && (
                          <div>
                            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate">Payment Mode Mix</h3>
                            <ul className="space-y-1.5">
                              {panel.data.payment_mode_mix?.map((row) => (
                                <li key={row.payment_mode} className="flex items-center justify-between rounded-lg bg-page px-3 py-2 text-xs">
                                  <span className="font-semibold text-heading">{MODE_LABELS[row.payment_mode] ?? row.payment_mode}</span>
                                  <span className="tabular-nums text-slate">
                                    {numberValue(row.count)} wb · {formatPeso(row.revenue)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </>
                )
              })()}
            </DialogContent>
          </Dialog>
        </div>
      )}
    </AppPage>
  )
}
