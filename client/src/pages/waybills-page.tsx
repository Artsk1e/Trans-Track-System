import { AppPage } from '@/layouts/app-page'
import { SearchPanel } from '@/components/molecules/search-panel'
import { VesselScheduleTable } from '@/components/organisms/vessel-schedule-table'
import { DataTable, type DataTableColumn } from '@/components/organisms/data-table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { TextInput } from '@/components/ui/text-input'
import { Select, type SelectOption } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { fetchVoyages, toSchedules, type VesselSchedule } from '@/lib/voyages'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/auth-context'
import axios from 'axios'

const PAGE_SIZE = 5
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

const statusOptions = [
  { value: 'all', label: 'All Status' },
  { value: 'Booked', label: 'Booked' },
  { value: 'En Route', label: 'En Route' },
  { value: 'Gate Checked In', label: 'Gate Checked In' },
  { value: 'Staged', label: 'Staged' },
  { value: 'Loaded', label: 'Loaded' },
  { value: 'In Transit', label: 'In Transit' },
  { value: 'Delivered', label: 'Delivered' },
]

const NEXT_STATUS: Record<string, { code: string; label: string }> = {
  'Booked': { code: 'EN_ROUTE', label: 'En Route' },
  'En Route': { code: 'GATE_CHECKED_IN', label: 'Gate Checked In' },
  'Gate Checked In': { code: 'STAGED', label: 'Staged' },
  'Staged': { code: 'LOADED', label: 'Loaded' },
  'Loaded': { code: 'IN_TRANSIT', label: 'In Transit' },
  'In Transit': { code: 'DELIVERED', label: 'Delivered' },
}

const cargoTypeOptions: SelectOption[] = [
  { value: 'ROLLING_CARGO', label: 'Rolling cargo / vehicles' },
  { value: 'LOOSE_CARGO', label: 'Loose cargo' },
  { value: 'CONTAINER', label: 'Container' },
]

const emptyForm = {
  voyageId: '',
  shipperId: '',
  consigneeId: '',
  cargoType: 'ROLLING_CARGO',
  paymentMode: 'COLLECT',
  space: '',
}

type FormField = keyof typeof emptyForm

interface BookingClient {
  client_id: number
  client_type: 'SHIPPER' | 'CONSIGNEE' | 'BOTH'
  company_name: string | null
  contact_person: string
}

interface BookingVoyage {
  voyage_id: number
  voyage_number: string
  vessel_name: string
  origin_port: string
  destination_port: string
  departure: string
  voyage_status: string
  remaining_sqft: number | string
}

interface GateWaybill {
  waybill_id: string
  voyage_number: string
  departure: string | null
  shipper_id: number | string
  consignee_id: number | string
  current_status: string
  payment_status: string
  payment_status_code: string
  payment_mode: string
  cargo_type: string
  cargo_sqft: number | string
  freight_charge: number | string
  vehicle_plate: string | null
  gate_checkin_time: string | null
}

const CARGO_TYPE_LABELS: Record<string, string> = {
  ROLLING_CARGO: 'Rolling cargo',
  LOOSE_CARGO: 'Loose cargo',
  CONTAINER: 'Container',
}

function formatCargoType(value: string): string {
  if (!value) return '—'
  return CARGO_TYPE_LABELS[value] ?? value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (character) => character.toUpperCase())
}

function formatSqft(value: number | string): string {
  const amount = Number(value)
  return Number.isFinite(amount) ? `${amount.toLocaleString('en-PH')} sq.ft` : '—'
}

function formatPeso(value: number | string): string {
  const amount = Number(value)
  return Number.isFinite(amount)
    ? `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '—'
}

const gateWaybillColumns: DataTableColumn<GateWaybill>[] = [
  { key: 'waybill_id', header: 'Waybill No.' },
  { key: 'voyage_number', header: 'Voyage' },
  {
    key: 'cargo_type',
    header: 'Cargo',
    render: (row) => `${formatCargoType(row.cargo_type)} · ${formatSqft(row.cargo_sqft)}`,
  },
  { key: 'freight_charge', header: 'Freight', render: (row) => formatPeso(row.freight_charge) },
  {
    key: 'departure',
    header: 'Departure',
    render: (row) => formatDateTime(row.departure),
  },
  {
    key: 'current_status',
    header: 'Status',
    render: (row) => (
      <StatusBadge variant={gateStatusVariant(row.current_status)}>
        {row.current_status}
      </StatusBadge>
    ),
  },
  {
    key: 'payment_status',
    header: 'Payment',
    render: (row) => (
      <StatusBadge variant={row.payment_status_code === 'PAID' ? 'success' : row.payment_status_code === 'PARTIAL' ? 'warning' : 'default'}>
        {row.payment_status}
      </StatusBadge>
    ),
  },
  { key: 'vehicle_plate', header: 'Vehicle', render: (row) => row.vehicle_plate || '—' },
  {
    key: 'gate_checkin_time',
    header: 'Gate Check-in',
    render: (row) => formatDateTime(row.gate_checkin_time),
  },
]

function formatDateTime(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-PH')
}

function gateStatusVariant(status: string): 'success' | 'warning' | 'info' | 'default' {
  if (status === 'Delivered' || status === 'Loaded') return 'success'
  if (status === 'Gate Checked In' || status === 'Staged' || status === 'In Transit') return 'info'
  if (status === 'En Route') return 'warning'
  return 'default'
}

function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ error?: string; message?: string }>(error)) {
    return error.response?.data?.error || error.response?.data?.message || error.message
  }
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

export function WaybillsPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const [searchParams] = useSearchParams()
  // Opening /waybills?search=WB-2026-001 (for example from Deck Allocation) searches right away.
  const initialQuery = searchParams.get('search') ?? ''

  const [waybills, setWaybills] = useState<GateWaybill[]>([])
  const [waybillValue, setWaybillValue] = useState(initialQuery)
  const [statusValue, setStatusValue] = useState('all')
  const [appliedQuery, setAppliedQuery] = useState(initialQuery.trim())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [showNewWaybillDialog, setShowNewWaybillDialog] = useState(false)
  const [selected, setSelected] = useState<GateWaybill | null>(null)
  const [checkingIn, setCheckingIn] = useState(false)
  const [checkInError, setCheckInError] = useState('')
  const [statusUpdating, setStatusUpdating] = useState(false)
  const [statusError, setStatusError] = useState('')
  const [paymentUpdating, setPaymentUpdating] = useState(false)
  const [paymentError, setPaymentError] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState<Partial<Record<FormField, string>>>({})
  const [notice, setNotice] = useState('')
  const [createdTrackingCode, setCreatedTrackingCode] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const [bookingClients, setBookingClients] = useState<BookingClient[]>([])
  const [bookingVoyages, setBookingVoyages] = useState<BookingVoyage[]>([])
  const [bookingOptionsLoading, setBookingOptionsLoading] = useState(false)
  const [bookingOptionsError, setBookingOptionsError] = useState('')
  const [bookingOptionsRetryKey, setBookingOptionsRetryKey] = useState(0)
  const [creating, setCreating] = useState(false)
  const [creationError, setCreationError] = useState('')
  const [schedules, setSchedules] = useState<VesselSchedule[]>([])

  useEffect(() => {
    const controller = new AbortController()

    const loadWaybills = async () => {
      if (!token) {
        setWaybills([])
        setLoadError('Your session is missing. Please sign in again.')
        setLoading(false)
        return
      }

      setLoading(true)
      setLoadError('')
      const query = new URLSearchParams()
      if (statusValue !== 'all') query.set('status', statusValue)

      try {
        const suffix = query.toString()
        const response = await axios.get<{ data: GateWaybill[] }>(
          `${API_BASE_URL}/gate/waybills${suffix ? `?${suffix}` : ''}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          }
        )
        if (!Array.isArray(response.data?.data)) {
          throw new Error('The server returned an invalid waybill list.')
        }
        setWaybills(response.data.data)
      } catch (error) {
        if (controller.signal.aborted) return
        setWaybills([])
        setLoadError(getApiErrorMessage(error))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadWaybills()
    return () => controller.abort()
  }, [reloadKey, statusValue, token])

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedQuery(waybillValue.trim())
      setCurrentPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [waybillValue])

  useEffect(() => {
    const controller = new AbortController()
    const loadSchedules = async () => {
      try {
        setSchedules(toSchedules(await fetchVoyages(token, controller.signal)).slice(0, 4))
      } catch {
        if (!controller.signal.aborted) setSchedules([])
      }
    }
    void loadSchedules()
    return () => controller.abort()
  }, [reloadKey, token])

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    const loadClients = async () => {
      try {
        const response = await axios.get<{ data: BookingClient[] }>(
          `${API_BASE_URL}/master/clients`,
          { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
        )
        if (Array.isArray(response.data?.data)) setBookingClients(response.data.data)
      } catch {
        if (!controller.signal.aborted) setBookingClients([])
      }
    }
    void loadClients()
    return () => controller.abort()
  }, [bookingOptionsRetryKey, token])

  useEffect(() => {
    if (!showNewWaybillDialog) return
    const controller = new AbortController()

    const loadBookingOptions = async () => {
      if (!token) {
        setBookingOptionsError('Your session is missing. Please sign in again.')
        setBookingOptionsLoading(false)
        return
      }

      setBookingOptionsLoading(true)
      setBookingOptionsError('')
      try {
        const config = {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        }
        const voyagesResponse = await axios.get<{ data: BookingVoyage[] }>(
          `${API_BASE_URL}/master/voyages`,
          config
        )
        if (!Array.isArray(voyagesResponse.data?.data)) {
          throw new Error('The server returned invalid booking options.')
        }
        setBookingVoyages(voyagesResponse.data.data)
      } catch (error) {
        if (controller.signal.aborted) return
        setBookingOptionsError(getApiErrorMessage(error))
      } finally {
        if (!controller.signal.aborted) setBookingOptionsLoading(false)
      }
    }

    void loadBookingOptions()
    return () => controller.abort()
  }, [bookingOptionsRetryKey, showNewWaybillDialog, token])

  const bookableVoyages = bookingVoyages.filter((voyage) =>
    ['SCHEDULED', 'BOARDING'].includes(voyage.voyage_status) &&
    Number(voyage.remaining_sqft) > 0
  )
  const shipperOptions = bookingClients
    .filter((client) => client.client_type === 'SHIPPER' || client.client_type === 'BOTH')
    .map((client) => ({
      value: String(client.client_id),
      label: client.company_name || client.contact_person,
    }))
  const consigneeOptions = bookingClients
    .filter((client) => client.client_type === 'CONSIGNEE' || client.client_type === 'BOTH')
    .map((client) => ({
      value: String(client.client_id),
      label: client.company_name || client.contact_person,
    }))
  const voyageOptions = bookableVoyages.map((voyage) => ({
    value: String(voyage.voyage_id),
    label: `${voyage.voyage_number} · ${voyage.vessel_name} · ${voyage.origin_port} to ${voyage.destination_port}`,
  }))
  const selectedVoyage = bookableVoyages.find((voyage) => String(voyage.voyage_id) === form.voyageId)
  const clientNameById = useMemo(() => {
    const names = new Map<string, string>()
    for (const client of bookingClients) {
      names.set(String(client.client_id), client.company_name || client.contact_person)
    }
    return names
  }, [bookingClients])

  const handleSearch = () => {
    setAppliedQuery(waybillValue.trim())
    setCurrentPage(1)
  }

  const filtered = useMemo(() => {
    const query = appliedQuery.toLowerCase().replace(/\s+/g, '')
    return waybills.filter((waybill) => (
      !query || waybill.waybill_id.toLowerCase().replace(/\s+/g, '').includes(query)
    ))
  }, [appliedQuery, waybills])
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const page = Math.min(currentPage, totalPages)
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const nextStatus = selected ? NEXT_STATUS[selected.current_status] : undefined
  const paymentBlocksDelivery = Boolean(
    selected &&
    nextStatus?.code === 'DELIVERED' &&
    selected.payment_status_code !== 'PAID' &&
    selected.payment_mode !== 'ACCOUNT'
  )

  const updateForm = (field: FormField, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
    setCreationError('')
  }

  const handleNewWaybill = () => {
    setForm(emptyForm)
    setErrors({})
    setCreationError('')
    setNotice('')
    setCreatedTrackingCode('')
    setCopyMessage('')
    setShowNewWaybillDialog(true)
  }

  const handleCloseDialog = () => {
    setShowNewWaybillDialog(false)
  }

  const handleSelectWaybill = (waybill: GateWaybill) => {
    setSelected(waybill)
    setCheckInError('')
    setStatusError('')
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    const next: Partial<Record<FormField, string>> = {}

    if (!form.voyageId || !selectedVoyage) next.voyageId = 'Select an available voyage.'
    if (!form.shipperId) next.shipperId = 'Select a shipper.'
    if (!form.consigneeId) next.consigneeId = 'Select a consignee.'
    if (!Number.isFinite(Number(form.space)) || Number(form.space) <= 0) next.space = 'Enter the space used in sq.ft.'
    else if (selectedVoyage && Number(form.space) > Number(selectedVoyage.remaining_sqft)) {
      next.space = "The requested space exceeds this voyage's remaining deck capacity."
    }

    setErrors(next)
    if (Object.keys(next).length > 0) return

    if (!token) {
      setCreationError('Your session is missing. Please sign in again.')
      return
    }

    setCreating(true)
    setCreationError('')
    setNotice('')
    try {
      const response = await axios.post<{
        success: boolean
        data?: {
          waybill_id: string
          public_tracking_code: string
          remaining_sqft: number | string
        }
      }>(`${API_BASE_URL}/waybills`, {
        voyage_id: Number(form.voyageId),
        shipper_id: Number(form.shipperId),
        consignee_id: Number(form.consigneeId),
        cargo_type: form.cargoType,
        payment_mode: form.paymentMode,
        cargo_sqft: Number(form.space),
      }, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const createdWaybill = response.data?.data?.waybill_id
      if (!response.data?.success || !createdWaybill) {
        throw new Error('The server did not return the created waybill number.')
      }

      setWaybillValue(createdWaybill)
      setAppliedQuery(createdWaybill)
      setStatusValue('all')
      setCurrentPage(1)
      setReloadKey((key) => key + 1)
      setCreatedTrackingCode(response.data.data?.public_tracking_code ?? '')
      setCopyMessage('')
      setNotice(`Waybill ${createdWaybill} was booked. Remaining deck space: ${Number(response.data.data?.remaining_sqft).toLocaleString()} sq.ft.`)
      setShowNewWaybillDialog(false)
    } catch (error) {
      setCreationError(getApiErrorMessage(error))
    } finally {
      setCreating(false)
    }
  }

  const handleCopyTrackingCode = async () => {
    try {
      await navigator.clipboard.writeText(createdTrackingCode)
      setCopyMessage('Tracking code copied.')
    } catch {
      setCopyMessage('Copy was unavailable. Select and copy the tracking code above.')
    }
  }

  const handleCheckIn = async (e: FormEvent) => {
    e.preventDefault()
    if (!selected) return
    if (!token) {
      setCheckInError('Your session is missing. Please sign in again.')
      return
    }

    setCheckingIn(true)
    setCheckInError('')
    try {
      const response = await axios.post<{
        success: boolean
        data?: { waybill_id: string }
      }>(`${API_BASE_URL}/gate/check-in`, {
        waybill_id: selected.waybill_id,
      }, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.data?.success || response.data.data?.waybill_id !== selected.waybill_id) {
        throw new Error('The server did not confirm gate check-in.')
      }

      setNotice(`Truck for ${selected.waybill_id} checked in successfully.`)
      setCreatedTrackingCode('')
      setCopyMessage('')
      setSelected(null)
      setReloadKey((key) => key + 1)
    } catch (error) {
      setCheckInError(getApiErrorMessage(error))
    } finally {
      setCheckingIn(false)
    }
  }

  const handleUpdatePayment = async (newPaymentStatus: string) => {
    if (!selected) return
    if (!token) {
      setPaymentError('Your session is missing. Please sign in again.')
      return
    }

    setPaymentUpdating(true)
    setPaymentError('')
    try {
      const response = await axios.patch<{ success: boolean }>(
        `${API_BASE_URL}/gate/waybills/${encodeURIComponent(selected.waybill_id)}/payment`,
        { payment_status: newPaymentStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!response.data?.success) {
        throw new Error('The server did not confirm the payment update.')
      }

      setNotice(`${selected.waybill_id} payment updated to ${newPaymentStatus}.`)
      setSelected((current) => (current ? { ...current, payment_status_code: newPaymentStatus } : current))
      setReloadKey((key) => key + 1)
    } catch (error) {
      setPaymentError(getApiErrorMessage(error))
    } finally {
      setPaymentUpdating(false)
    }
  }

  const handleAdvanceStatus = async () => {
    if (!selected) return
    const next = NEXT_STATUS[selected.current_status]
    if (!next) return
    if (next.code === 'DELIVERED' && selected.payment_status_code !== 'PAID' && selected.payment_mode !== 'ACCOUNT') {
      setStatusError('Collect the balance or set the payment mode to Account before marking this waybill Delivered.')
      return
    }
    if (!token) {
      setStatusError('Your session is missing. Please sign in again.')
      return
    }

    setStatusUpdating(true)
    setStatusError('')
    try {
      const response = await axios.patch<{ success: boolean }>(
        `${API_BASE_URL}/gate/waybills/${encodeURIComponent(selected.waybill_id)}/status`,
        { status: next.code },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!response.data?.success) {
        throw new Error('The server did not confirm the status update.')
      }

      setNotice(`${selected.waybill_id} moved to ${next.label}.`)
      setCreatedTrackingCode('')
      setCopyMessage('')
      setSelected((current) => (current ? { ...current, current_status: next.label } : current))
      setReloadKey((key) => key + 1)
    } catch (error) {
      setStatusError(getApiErrorMessage(error))
    } finally {
      setStatusUpdating(false)
    }
  }

  const handleCancelWaybill = async () => {
    if (!selected) return
    if (!window.confirm(`Cancel ${selected.waybill_id}? This restores the voyage deck space.`)) return
    if (!token) {
      setStatusError('Your session is missing. Please sign in again.')
      return
    }

    setCancelling(true)
    setStatusError('')
    try {
      const response = await axios.post<{ success: boolean }>(
        `${API_BASE_URL}/waybills/${encodeURIComponent(selected.waybill_id)}/cancel`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!response.data?.success) {
        throw new Error('The server did not confirm the cancellation.')
      }

      setNotice(`${selected.waybill_id} was cancelled.`)
      setCreatedTrackingCode('')
      setCopyMessage('')
      setSelected(null)
      setReloadKey((key) => key + 1)
    } catch (error) {
      setStatusError(getApiErrorMessage(error))
    } finally {
      setCancelling(false)
    }
  }

  return (
    <AppPage>
      {notice && (
        <div className="mb-4 rounded-[var(--radius-control)] border border-success-bg bg-success-bg/20 p-3 text-sm text-success-text" role="status">
          <p>{notice}</p>
          {createdTrackingCode && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span>
                Public tracking code: <strong className="select-all">{createdTrackingCode}</strong>
              </span>
              <Button type="button" variant="outline" size="sm" onClick={handleCopyTrackingCode}>
                Copy tracking code
              </Button>
            </div>
          )}
          {copyMessage && <p className="mt-2 text-sm">{copyMessage}</p>}
        </div>
      )}

      <div>
        <SearchPanel
          waybillValue={waybillValue}
          onWaybillChange={setWaybillValue}
          statusValue={statusValue}
          onStatusChange={(value) => {
            setStatusValue(value)
            setCurrentPage(1)
          }}
          onSearch={handleSearch}
          onNewWaybill={handleNewWaybill}
          statusOptions={statusOptions}
          loading={loading}
        />
      </div>

      {loadError ? (
        <div className="mt-6 rounded-lg border border-error/30 bg-error/5 p-4" role="alert">
          <p className="text-sm text-textPrimary">{loadError}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Retry
          </Button>
        </div>
      ) : (
        <div className="mt-6" role="region" aria-label="Waybill search results">
          <p className="mb-2 text-sm text-textMuted">
            {filtered.length} {filtered.length === 1 ? 'waybill' : 'waybills'} found
          </p>
          <DataTable<GateWaybill>
            columns={gateWaybillColumns}
            data={pageRows}
            loading={loading}
            emptyMessage="No waybills found matching your criteria."
            pagination={{
              currentPage: page,
              totalPages,
              onPageChange: setCurrentPage,
            }}
            onRowClick={handleSelectWaybill}
          />
        </div>
      )}

      <div className="mt-6" role="region" aria-label="Vessel schedules">
        <VesselScheduleTable
          schedules={schedules}
          loading={loading}
          onViewAll={() => navigate('/schedule')}
        />
      </div>

      {/* New waybill */}
      <Dialog open={showNewWaybillDialog} onOpenChange={(open) => { if (!open) handleCloseDialog() }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Waybill</DialogTitle>
            <DialogDescription>
              Select a voyage, shipper, and consignee. The system will generate the waybill number and reserve deck capacity.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4" noValidate>
            {bookingOptionsError && (
              <div className="rounded-lg border border-error/30 bg-error/5 p-3" role="alert">
                <p className="text-sm text-error">{bookingOptionsError}</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setBookingOptionsRetryKey((key) => key + 1)}
                >
                  Retry loading options
                </Button>
              </div>
            )}
            {creationError && (
              <p className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
                {creationError}
              </p>
            )}
            {bookingOptionsLoading ? (
              <div className="h-36 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading booking options" />
            ) : !bookingOptionsError && (
              <>
                <Select
                  label="Voyage"
                  id="voyage"
                  options={voyageOptions}
                  value={form.voyageId}
                  placeholder="Select a bookable voyage"
                  onChange={(e) => updateForm('voyageId', e.target.value)}
                  error={errors.voyageId}
                  required
                  disabled={voyageOptions.length === 0}
                />
                {voyageOptions.length === 0 && (
                  <p className="text-sm text-textMuted" role="status">No scheduled or boarding voyages are available for booking.</p>
                )}
                <Select
                  label="Shipper"
                  id="shipper"
                  options={shipperOptions}
                  value={form.shipperId}
                  placeholder="Select a shipper"
                  onChange={(e) => updateForm('shipperId', e.target.value)}
                  error={errors.shipperId}
                  required
                  disabled={shipperOptions.length === 0}
                />
                {shipperOptions.length === 0 && (
                  <p className="text-sm text-textMuted" role="status">No clients are registered as shippers.</p>
                )}
                <Select
                  label="Consignee"
                  id="consignee"
                  options={consigneeOptions}
                  value={form.consigneeId}
                  placeholder="Select a consignee"
                  onChange={(e) => updateForm('consigneeId', e.target.value)}
                  error={errors.consigneeId}
                  required
                  disabled={consigneeOptions.length === 0}
                />
                {consigneeOptions.length === 0 && (
                  <p className="text-sm text-textMuted" role="status">No clients are registered as consignees.</p>
                )}
                <Select
                  label="Cargo Type"
                  id="cargo-type"
                  options={cargoTypeOptions}
                  value={form.cargoType}
                  onChange={(e) => updateForm('cargoType', e.target.value)}
                  required
                />
                <Select
                  label="Payment Mode"
                  id="payment-mode"
                  options={[
                    { value: 'PREPAID', label: 'Prepaid' },
                    { value: 'COLLECT', label: 'Collect' },
                    { value: 'ACCOUNT', label: 'Account' },
                  ]}
                  value={form.paymentMode || 'COLLECT'}
                  onChange={(e) => updateForm('paymentMode', e.target.value)}
                  required
                />
                <TextInput
                  label="Space Used (sq.ft)"
                  id="space-used"
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="0"
                  value={form.space}
                  onChange={(e) => updateForm('space', e.target.value)}
                  error={errors.space}
                  required
                />
                {selectedVoyage && (
                  <p className="text-sm text-textMuted">
                    Remaining deck space: {Number(selectedVoyage.remaining_sqft).toLocaleString('en-PH')} sq.ft
                  </p>
                )}
              </>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={handleCloseDialog}>Cancel</Button>
              <Button
                type="submit"
                variant="primary"
                loading={creating}
                disabled={
                  creating ||
                  bookingOptionsLoading ||
                  Boolean(bookingOptionsError) ||
                  voyageOptions.length === 0 ||
                  shipperOptions.length === 0 ||
                  consigneeOptions.length === 0
                }
              >
                Create Waybill
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Waybill details */}
      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null) }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.waybill_id}</DialogTitle>
                <DialogDescription>Voyage {selected.voyage_number}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[130px_1fr] gap-y-2 text-sm">
                <dt className="text-textMuted">Status</dt>
                <dd><StatusBadge variant={gateStatusVariant(selected.current_status)}>{selected.current_status}</StatusBadge></dd>
                <dt className="text-textMuted">Departure</dt>
                <dd className="font-medium text-heading">{formatDateTime(selected.departure)}</dd>
                <dt className="text-textMuted">Shipper</dt>
                <dd className="font-medium text-heading">{clientNameById.get(String(selected.shipper_id)) || `Client #${selected.shipper_id}`}</dd>
                <dt className="text-textMuted">Consignee</dt>
                <dd className="font-medium text-heading">{clientNameById.get(String(selected.consignee_id)) || `Client #${selected.consignee_id}`}</dd>
                <dt className="text-textMuted">Cargo Type</dt>
                <dd className="font-medium text-heading">{formatCargoType(selected.cargo_type)}</dd>
                <dt className="text-textMuted">Space Used</dt>
                <dd className="font-medium text-heading">{formatSqft(selected.cargo_sqft)}</dd>
                <dt className="text-textMuted">Freight Charge</dt>
                <dd className="font-medium text-heading">{formatPeso(selected.freight_charge)}</dd>
                <dt className="text-textMuted">Vehicle</dt>
                <dd className="font-medium text-heading">{selected.vehicle_plate || '—'}</dd>
                <dt className="text-textMuted">Gate Check-in</dt>
                <dd className="font-medium text-heading">{formatDateTime(selected.gate_checkin_time)}</dd>
                <dt className="text-textMuted">Payment</dt>
                <dd>
                  <div className="flex flex-col gap-2">
                    <StatusBadge variant={selected.payment_status_code === 'PAID' ? 'success' : selected.payment_status_code === 'PARTIAL' ? 'warning' : 'default'}>
                      {selected.payment_status}
                    </StatusBadge>
                    <div className="flex gap-2">
                      {selected.payment_status_code !== 'PAID' && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleUpdatePayment(selected.payment_status_code === 'UNPAID' ? 'PARTIAL' : 'PAID')}
                          loading={paymentUpdating}
                          disabled={paymentUpdating}
                        >
                          Mark as {selected.payment_status_code === 'UNPAID' ? 'Partial' : 'Paid'}
                        </Button>
                      )}
                    </div>
                  </div>
                </dd>
              </dl>
              {paymentError && (
                <p className="mt-4 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
                  {paymentError}
                </p>
              )}
              {statusError && (
                <p className="mt-4 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
                  {statusError}
                </p>
              )}
              {nextStatus && (
                <div className="mt-4 space-y-2">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => void handleAdvanceStatus()}
                    loading={statusUpdating}
                    disabled={statusUpdating || cancelling || paymentBlocksDelivery}
                  >
                    Move to {nextStatus.label}
                  </Button>
                  {paymentBlocksDelivery && (
                    <p className="text-sm text-error" role="note">
                      Payment must be settled, or the payment mode set to Account, before marking this waybill Delivered.
                    </p>
                  )}
                </div>
              )}
              {selected.current_status === 'Booked' && !selected.gate_checkin_time && (
                <form onSubmit={handleCheckIn} className="mt-5 space-y-4" noValidate>
                  {checkInError && (
                    <p className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
                      {checkInError}
                    </p>
                  )}
                  <Button type="submit" variant="primary" loading={checkingIn} disabled={checkingIn}>
                    Check in truck
                  </Button>
                </form>
              )}
              {selected.current_status === 'Booked' && (
                <div className="mt-4">
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => void handleCancelWaybill()}
                    loading={cancelling}
                    disabled={cancelling || checkingIn || statusUpdating}
                  >
                    Cancel waybill
                  </Button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}
