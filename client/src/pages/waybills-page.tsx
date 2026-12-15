import { AppPage } from '@/layouts/app-page'
import { SearchPanel } from '@/components/molecules/search-panel'
import { QrScannerModal } from '@/components/molecules/qr-scanner-modal'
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
import { FileDown, Printer, QrCode } from 'lucide-react'
import { fetchVoyages, toSchedules, type VesselSchedule } from '@/lib/voyages'
import {
  exportWaybillPdf,
  generateWaybillQrDataUrl,
  printWaybillDocument,
  type PrintableWaybill,
} from '@/lib/waybill-document'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/auth-context'
import axios from 'axios'
import { api } from '@/lib/api'

const PAGE_SIZE = 5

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
  vehiclePlate: '',
  cargoDescription: '',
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
  shipper_name?: string | null
  consignee_name?: string | null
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
  ROLLING_CARGO: 'Rolling Cargo',
  LOOSE_CARGO: 'Loose Cargo',
  CONTAINER: 'Container',
}

const PAYMENT_MODE_LABELS: Record<string, string> = {
  PREPAID: 'Prepaid',
  COLLECT: 'Collect',
  ACCOUNT: 'Account',
}

const PAYMENT_MODE_DESCRIPTIONS: Record<string, string> = {
  PREPAID: 'Shipper settles freight at Iligan counter before cargo is loaded onto the vessel.',
  COLLECT: 'Consignee settles freight at destination port before cargo release.',
  ACCOUNT: 'Approved corporate credit account billed monthly — no cash required at gate.',
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  UNPAID: 'Unpaid',
  PARTIAL: 'Partially Paid',
  PAID: 'Paid',
  REFUNDED: 'Refunded',
}

const FREIGHT_RATES: Record<string, number> = {
  ROLLING_CARGO: 150,
  LOOSE_CARGO: 120,
  CONTAINER: 15000,
}

function formatCargoType(value: string): string {
  if (!value) return '—'
  return CARGO_TYPE_LABELS[value] ?? value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (character) => character.toUpperCase())
}

function formatPaymentMode(value: string): string {
  if (!value) return '—'
  return PAYMENT_MODE_LABELS[value] ?? value
}

function estimateFreight(cargoType: string, spaceInput: string): number | null {
  const sqft = Number(spaceInput)
  if (!Number.isFinite(sqft) || sqft <= 0) return null
  if (cargoType === 'CONTAINER') return FREIGHT_RATES.CONTAINER
  const rate = FREIGHT_RATES[cargoType]
  return rate ? rate * sqft : null
}

function formatSqft(value: number | string): string {
  const amount = Number(value)
  return Number.isFinite(amount) ? `${amount.toLocaleString('en-PH')} sq.ft` : '—'
}

function formatPeso(value: number | string): string {
  const amount = Number(value)
  return Number.isFinite(amount)
    ? `₱ ${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '—'
}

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
  const [selectedQrDataUrl, setSelectedQrDataUrl] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [printingDoc, setPrintingDoc] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [docError, setDocError] = useState('')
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
  const [createdWaybillId, setCreatedWaybillId] = useState('')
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
        const response = await api.get<{ data: GateWaybill[] }>(
          `/gate/waybills${suffix ? `?${suffix}` : ''}`,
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
        const response = await api.get<{ data: BookingClient[] }>(
          '/master/clients',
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
        const voyagesResponse = await api.get<{ data: BookingVoyage[] }>(
          '/master/voyages',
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

  const resolveShipperName = useMemo(
    () => (row: GateWaybill) => row.shipper_name || clientNameById.get(String(row.shipper_id)) || `Client #${row.shipper_id}`,
    [clientNameById]
  )
  const resolveConsigneeName = useMemo(
    () => (row: GateWaybill) => row.consignee_name || clientNameById.get(String(row.consignee_id)) || `Client #${row.consignee_id}`,
    [clientNameById]
  )

  const gateWaybillColumns = useMemo<DataTableColumn<GateWaybill>[]>(() => [
    {
      key: 'waybill_id',
      header: 'Waybill No.',
      render: (row) => <span className="font-semibold text-heading whitespace-nowrap">{row.waybill_id}</span>,
    },
    {
      key: 'voyage_number',
      header: 'Voyage',
      render: (row) => (
        <div className="min-w-[110px]">
          <p className="font-medium text-heading whitespace-nowrap">{row.voyage_number}</p>
          <p className="text-xs text-textMuted whitespace-nowrap">{formatDateTime(row.departure)}</p>
        </div>
      ),
    },
    {
      key: 'shipper_name',
      header: 'Shipper / Consignee',
      render: (row) => (
        <div className="min-w-[170px]">
          <p className="font-medium text-heading">{resolveShipperName(row)}</p>
          <p className="text-xs text-textMuted">to {resolveConsigneeName(row)}</p>
        </div>
      ),
    },
    {
      key: 'cargo_type',
      header: 'Cargo Type',
      render: (row) => <span className="whitespace-nowrap">{formatCargoType(row.cargo_type)}</span>,
    },
    {
      key: 'cargo_sqft',
      header: 'Space',
      align: 'right',
      render: (row) => <span className="tabular-nums whitespace-nowrap">{formatSqft(row.cargo_sqft)}</span>,
    },
    {
      key: 'freight_charge',
      header: 'Freight (₱)',
      align: 'right',
      render: (row) => <span className="font-semibold text-heading tabular-nums whitespace-nowrap">{formatPeso(row.freight_charge)}</span>,
    },
    {
      key: 'current_status',
      header: 'Status',
      align: 'center',
      render: (row) => (
        <StatusBadge variant={gateStatusVariant(row.current_status)} className="whitespace-nowrap">
          {row.current_status}
        </StatusBadge>
      ),
    },
    {
      key: 'payment_status',
      header: 'Payment',
      align: 'center',
      render: (row) => (
        <div className="flex flex-col items-center gap-1">
          <StatusBadge
            variant={row.payment_status_code === 'PAID' ? 'success' : row.payment_status_code === 'PARTIAL' ? 'warning' : 'default'}
            className="whitespace-nowrap"
          >
            {row.payment_status}
          </StatusBadge>
          <span className="text-[11px] font-medium uppercase tracking-wide text-textMuted whitespace-nowrap">
            {formatPaymentMode(row.payment_mode)}
          </span>
        </div>
      ),
    },
  ], [resolveConsigneeName, resolveShipperName])

  const handleSearch = () => {
    setAppliedQuery(waybillValue.trim())
    setCurrentPage(1)
  }

  const filtered = useMemo(() => {
    const query = appliedQuery.toLowerCase().trim()
    const compact = query.replace(/\s+/g, '')
    return waybills.filter((waybill) => {
      if (!query) return true
      return (
        waybill.waybill_id.toLowerCase().replace(/\s+/g, '').includes(compact) ||
        waybill.voyage_number.toLowerCase().includes(query) ||
        resolveShipperName(waybill).toLowerCase().includes(query) ||
        resolveConsigneeName(waybill).toLowerCase().includes(query)
      )
    })
  }, [appliedQuery, resolveConsigneeName, resolveShipperName, waybills])
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const page = Math.min(currentPage, totalPages)
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const nextStatus = selected ? NEXT_STATUS[selected.current_status] : undefined
  const paymentBlocksLoading = Boolean(
    selected &&
    nextStatus?.code === 'LOADED' &&
    selected.payment_mode === 'PREPAID' &&
    selected.payment_status_code !== 'PAID'
  )
  const estimatedFreight = estimateFreight(form.cargoType, form.space)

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
    setCreatedWaybillId('')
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
    setPaymentError('')
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    const next: Partial<Record<FormField, string>> = {}

    if (!form.voyageId || !selectedVoyage) next.voyageId = 'Select an available voyage.'
    if (!form.shipperId) next.shipperId = 'Select a shipper.'
    if (!form.consigneeId) next.consigneeId = 'Select a consignee.'
    else if (form.shipperId && form.shipperId === form.consigneeId) {
      next.consigneeId = 'Shipper and consignee must be different companies.'
    }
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
      const response = await api.post<{
        success: boolean
        data?: {
          waybill_id: string
          public_tracking_code: string
          remaining_sqft: number | string
        }
      }>('/waybills', {
        voyage_id: Number(form.voyageId),
        shipper_id: Number(form.shipperId),
        consignee_id: Number(form.consigneeId),
        cargo_type: form.cargoType,
        payment_mode: form.paymentMode,
        cargo_sqft: Number(form.space),
        vehicle_plate: form.vehiclePlate.trim() || undefined,
        cargo_description: form.cargoDescription.trim() || undefined,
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
      setCreatedWaybillId(createdWaybill)
      setCopyMessage('')
      setNotice(`Waybill ${createdWaybill} was booked. Remaining deck space: ${Number(response.data.data?.remaining_sqft).toLocaleString('en-PH')} sq.ft.`)
      setShowNewWaybillDialog(false)
    } catch (error) {
      setCreationError(getApiErrorMessage(error))
    } finally {
      setCreating(false)
    }
  }

  const handleCopyWaybillNumber = async () => {
    try {
      await navigator.clipboard.writeText(createdWaybillId)
      setCopyMessage('Waybill number copied.')
    } catch {
      setCopyMessage('Copy was unavailable. Select and copy the waybill number above.')
    }
  }

  const handleCheckIn = async () => {
    if (!selected) return
    if (!token) {
      setCheckInError('Your session is missing. Please sign in again.')
      return
    }

    setCheckingIn(true)
    setCheckInError('')
    try {
      const response = await api.post<{
        success: boolean
        data?: { waybill_id: string }
      }>('/gate/check-in', {
        waybill_id: selected.waybill_id,
      }, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.data?.success || response.data.data?.waybill_id !== selected.waybill_id) {
        throw new Error('The server did not confirm gate check-in.')
      }

      setNotice(`Waybill ${selected.waybill_id} checked in at gate.`)
      setCreatedWaybillId('')
      setCopyMessage('')
      setSelected(null)
      setReloadKey((key) => key + 1)
    } catch (error) {
      setCheckInError(getApiErrorMessage(error))
    } finally {
      setCheckingIn(false)
    }
  }

  const handleUpdatePayment = async (newPaymentStatus: 'PARTIAL' | 'PAID') => {
    if (!selected) return
    if (!token) {
      setPaymentError('Your session is missing. Please sign in again.')
      return
    }

    setPaymentUpdating(true)
    setPaymentError('')
    try {
      const response = await api.patch<{ success: boolean }>(
        `/gate/waybills/${encodeURIComponent(selected.waybill_id)}/payment`,
        { payment_status: newPaymentStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!response.data?.success) {
        throw new Error('The server did not confirm the payment update.')
      }

      const nextLabel = PAYMENT_STATUS_LABELS[newPaymentStatus] ?? newPaymentStatus
      setNotice(`${selected.waybill_id} payment marked as ${nextLabel}.`)
      setSelected((current) => (
        current
          ? { ...current, payment_status_code: newPaymentStatus, payment_status: nextLabel }
          : current
      ))
      setStatusError('')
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
    if (next.code === 'LOADED' && selected.payment_mode === 'PREPAID' && selected.payment_status_code !== 'PAID') {
      setStatusError('Prepaid waybills must be marked Paid before loading onto the vessel.')
      return
    }
    if (!token) {
      setStatusError('Your session is missing. Please sign in again.')
      return
    }

    setStatusUpdating(true)
    setStatusError('')
    try {
      if (next.code === 'GATE_CHECKED_IN') {
        const response = await api.post<{ success: boolean }>('/gate/check-in', {
          waybill_id: selected.waybill_id,
        })
        if (!response.data?.success) {
          throw new Error('The server did not confirm the gate check-in.')
        }
      } else {
        const response = await api.patch<{ success: boolean }>(
          `/gate/waybills/${encodeURIComponent(selected.waybill_id)}/status`,
          { status: next.code },
          { headers: { Authorization: `Bearer ${token}` } }
        )
        if (!response.data?.success) {
          throw new Error('The server did not confirm the status update.')
        }
      }

      setNotice(`${selected.waybill_id} moved to ${next.label}.`)
      setCreatedWaybillId('')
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
      const response = await api.post<{ success: boolean }>(
        `/waybills/${encodeURIComponent(selected.waybill_id)}/cancel`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!response.data?.success) {
        throw new Error('The server did not confirm the cancellation.')
      }

      setNotice(`${selected.waybill_id} was cancelled.`)
      setCreatedWaybillId('')
      setCopyMessage('')
      setSelected(null)
      setReloadKey((key) => key + 1)
    } catch (error) {
      setStatusError(getApiErrorMessage(error))
    } finally {
      setCancelling(false)
    }
  }

  useEffect(() => {
    let active = true
    setDocError('')
    if (!selected?.waybill_id) {
      setSelectedQrDataUrl('')
      return
    }
    void generateWaybillQrDataUrl(selected.waybill_id)
      .then((url) => { if (active) setSelectedQrDataUrl(url) })
      .catch(() => { if (active) setSelectedQrDataUrl('') })
    return () => { active = false }
  }, [selected?.waybill_id])

  const buildPrintableWaybill = (row: GateWaybill): PrintableWaybill => {
    const matchedVoyage = bookingVoyages.find((v) => v.voyage_number === row.voyage_number)
    return {
      waybillNumber: row.waybill_id,
      voyageNumber: row.voyage_number,
      vesselName: matchedVoyage?.vessel_name ?? null,
      originPort: matchedVoyage?.origin_port ?? null,
      destinationPort: matchedVoyage?.destination_port ?? null,
      departure: row.departure,
      shipperName: resolveShipperName(row),
      consigneeName: resolveConsigneeName(row),
      cargoType: row.cargo_type,
      cargoSqft: row.cargo_sqft,
      vehiclePlate: row.vehicle_plate,
      paymentMode: row.payment_mode,
      freightCharge: row.freight_charge,
    }
  }

  const handlePrintSelected = async () => {
    if (!selected) return
    setPrintingDoc(true)
    setDocError('')
    try {
      await printWaybillDocument(buildPrintableWaybill(selected))
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Could not open print preview.')
    } finally {
      setPrintingDoc(false)
    }
  }

  const handleExportSelectedPdf = async () => {
    if (!selected) return
    setExportingPdf(true)
    setDocError('')
    try {
      await exportWaybillPdf(buildPrintableWaybill(selected))
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Could not export waybill PDF.')
    } finally {
      setExportingPdf(false)
    }
  }

  const handleQrScanned = (scannedCode: string) => {
    const normalized = scannedCode.trim()
    setWaybillValue(normalized)
    setAppliedQuery(normalized)
    setStatusValue('all')
    setCurrentPage(1)
    const exactMatch = waybills.find(
      (item) => item.waybill_id.toUpperCase() === normalized.toUpperCase()
    )
    if (exactMatch) {
      setCheckInError('')
      setStatusError('')
      setPaymentError('')
      setDocError('')
      setSelected(exactMatch)
    }
  }

  return (
    <AppPage>
      {notice && (
        <div className="mb-4 rounded-[var(--radius-control)] border border-success-bg bg-success-bg/20 p-3 text-sm text-success-text" role="status" aria-atomic="true">
          <p>{notice}</p>
          {createdWaybillId && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span>
                Customer tracking number: <strong className="select-all font-mono">{createdWaybillId}</strong>
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyWaybillNumber()}>
                Copy waybill number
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
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-textMuted">
              {filtered.length} {filtered.length === 1 ? 'waybill' : 'waybills'} found
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Scan Waybill QR
            </Button>
          </div>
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
                <div>
                  <Select
                    label="Shipper (Sender)"
                    id="shipper"
                    options={shipperOptions}
                    value={form.shipperId}
                    placeholder="Select shipper company"
                    onChange={(e) => updateForm('shipperId', e.target.value)}
                    error={errors.shipperId}
                    required
                    disabled={shipperOptions.length === 0}
                  />
                  <p className="mt-1 text-xs text-textMuted">Company or person dropping off cargo at the origin terminal.</p>
                  {shipperOptions.length === 0 && (
                    <p className="mt-1 text-sm text-textMuted" role="status">No clients are registered as shippers.</p>
                  )}
                </div>
                <div>
                  <Select
                    label="Consignee (Receiver)"
                    id="consignee"
                    options={consigneeOptions}
                    value={form.consigneeId}
                    placeholder="Select consignee company"
                    onChange={(e) => updateForm('consigneeId', e.target.value)}
                    error={errors.consigneeId}
                    required
                    disabled={consigneeOptions.length === 0}
                  />
                  <p className="mt-1 text-xs text-textMuted">Company or person receiving cargo at the destination port.</p>
                  {consigneeOptions.length === 0 && (
                    <p className="mt-1 text-sm text-textMuted" role="status">No clients are registered as consignees.</p>
                  )}
                </div>
                <Select
                  label="Cargo Type"
                  id="cargo-type"
                  options={cargoTypeOptions}
                  value={form.cargoType}
                  onChange={(e) => updateForm('cargoType', e.target.value)}
                  required
                />
                <div>
                  <Select
                    label="Payment Mode (Billing Terms)"
                    id="payment-mode"
                    options={[
                      { value: 'PREPAID', label: 'Prepaid — Paid before loading' },
                      { value: 'COLLECT', label: 'Collect — Paid at destination' },
                      { value: 'ACCOUNT', label: 'Account — Corporate monthly billing' },
                    ]}
                    value={form.paymentMode || 'COLLECT'}
                    onChange={(e) => updateForm('paymentMode', e.target.value)}
                    required
                  />
                  <p className="mt-1 text-xs text-textMuted">
                    {PAYMENT_MODE_DESCRIPTIONS[form.paymentMode || 'COLLECT']}
                  </p>
                </div>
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
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <TextInput
                    label="Vehicle Plate (optional)"
                    id="vehicle-plate"
                    placeholder="e.g. ABC-1234"
                    maxLength={20}
                    value={form.vehiclePlate}
                    onChange={(e) => updateForm('vehiclePlate', e.target.value)}
                  />
                  <TextInput
                    label="Cargo Description (optional)"
                    id="cargo-description"
                    placeholder="e.g. 10-wheeler dry goods"
                    maxLength={120}
                    value={form.cargoDescription}
                    onChange={(e) => updateForm('cargoDescription', e.target.value)}
                  />
                </div>
                {(selectedVoyage || estimatedFreight !== null) && (
                  <div className="rounded-xl border border-gold-line bg-page/60 p-3 text-sm space-y-1">
                    {selectedVoyage && (
                      <p className="text-textMuted">
                        Remaining voyage deck space: <strong className="text-heading">{Number(selectedVoyage.remaining_sqft).toLocaleString('en-PH')} sq.ft</strong>
                      </p>
                    )}
                    {estimatedFreight !== null && (
                      <p className="text-textMuted">
                        Estimated freight charge: <strong className="text-navy">{formatPeso(estimatedFreight)}</strong> <span className="text-xs">(initial payment status: Unpaid)</span>
                      </p>
                    )}
                  </div>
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
                <div className="flex items-start justify-between gap-4 pr-8">
                  <div>
                    <DialogTitle className="font-mono">{selected.waybill_id}</DialogTitle>
                    <DialogDescription>Voyage {selected.voyage_number}</DialogDescription>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        loading={printingDoc}
                        disabled={printingDoc || exportingPdf}
                        onClick={() => void handlePrintSelected()}
                        className="inline-flex items-center gap-1.5"
                      >
                        <Printer className="h-4 w-4" aria-hidden="true" />
                        Print Waybill
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        loading={exportingPdf}
                        disabled={printingDoc || exportingPdf}
                        onClick={() => void handleExportSelectedPdf()}
                        className="inline-flex items-center gap-1.5"
                      >
                        <FileDown className="h-4 w-4" aria-hidden="true" />
                        Export PDF
                      </Button>
                    </div>
                  </div>
                  {selectedQrDataUrl && (
                    <div className="flex shrink-0 flex-col items-center rounded-lg border border-gold-line/70 bg-page p-2">
                      <img
                        src={selectedQrDataUrl}
                        alt={`QR code for waybill ${selected.waybill_id}`}
                        className="h-20 w-20"
                      />
                      <span className="mt-1 font-mono text-[10px] font-semibold text-navy">
                        {selected.waybill_id}
                      </span>
                    </div>
                  )}
                </div>
              </DialogHeader>
              {docError && (
                <p className="mb-3 rounded-lg border border-error/30 bg-error/5 p-2.5 text-xs text-error" role="alert">
                  {docError}
                </p>
              )}
              <dl className="grid grid-cols-[135px_1fr] gap-y-2.5 text-sm">
                <dt className="text-textMuted">Status</dt>
                <dd><StatusBadge variant={gateStatusVariant(selected.current_status)} className="whitespace-nowrap">{selected.current_status}</StatusBadge></dd>
                <dt className="text-textMuted">Departure</dt>
                <dd className="font-medium text-heading">{formatDateTime(selected.departure)}</dd>
                <dt className="text-textMuted">Shipper</dt>
                <dd className="font-medium text-heading">{resolveShipperName(selected)}</dd>
                <dt className="text-textMuted">Consignee</dt>
                <dd className="font-medium text-heading">{resolveConsigneeName(selected)}</dd>
                <dt className="text-textMuted">Cargo Type</dt>
                <dd className="font-medium text-heading">{formatCargoType(selected.cargo_type)}</dd>
                <dt className="text-textMuted">Space Used</dt>
                <dd className="font-medium text-heading tabular-nums">{formatSqft(selected.cargo_sqft)}</dd>
                <dt className="text-textMuted">Freight Charge</dt>
                <dd className="font-semibold text-navy tabular-nums">{formatPeso(selected.freight_charge)}</dd>
                <dt className="text-textMuted">Payment Mode</dt>
                <dd className="font-medium text-heading">{formatPaymentMode(selected.payment_mode)}</dd>
                <dt className="text-textMuted">Vehicle</dt>
                <dd className="font-medium text-heading">{selected.vehicle_plate || '—'}</dd>
                <dt className="text-textMuted">Gate Check-in</dt>
                <dd className="font-medium text-heading">{formatDateTime(selected.gate_checkin_time)}</dd>
                <dt className="text-textMuted">Payment Status</dt>
                <dd>
                  <div className="flex flex-col gap-2">
                    <div>
                      <StatusBadge
                        variant={selected.payment_status_code === 'PAID' ? 'success' : selected.payment_status_code === 'PARTIAL' ? 'warning' : 'default'}
                        className="whitespace-nowrap"
                      >
                        {selected.payment_status}
                      </StatusBadge>
                    </div>
                    {selected.payment_status_code !== 'PAID' && selected.payment_status_code !== 'REFUNDED' && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => void handleUpdatePayment('PAID')}
                          loading={paymentUpdating}
                          disabled={paymentUpdating}
                        >
                          Mark as Paid
                        </Button>
                        {selected.payment_status_code === 'UNPAID' && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleUpdatePayment('PARTIAL')}
                            loading={paymentUpdating}
                            disabled={paymentUpdating}
                          >
                            Mark as Partial
                          </Button>
                        )}
                      </div>
                    )}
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
                    disabled={statusUpdating || cancelling || paymentBlocksLoading}
                  >
                    Move to {nextStatus.label}
                  </Button>
                  {paymentBlocksLoading && (
                    <p className="text-sm text-error" role="note">
                      Prepaid cargo must be marked Paid before loading onto the vessel.
                    </p>
                  )}
                </div>
              )}
              {(selected.current_status === 'Loaded' || selected.current_status === 'In Transit') && (
                <p className="mt-4 rounded-lg border border-border bg-page p-3 text-xs text-textMuted" role="note">
                  {selected.current_status === 'Loaded'
                    ? 'Cargo is loaded. Marking the voyage Departed in Deck Allocation will automatically move this waybill to In Transit.'
                    : 'Cargo is in transit. Marking the voyage Arrived in Deck Allocation will automatically move this waybill to Delivered.'}
                </p>
              )}
              {selected.current_status === 'Booked' && !selected.gate_checkin_time && (
                <div className="mt-5 space-y-3">
                  {checkInError && (
                    <p className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
                      {checkInError}
                    </p>
                  )}
                  <Button type="button" variant="primary" onClick={() => void handleCheckIn()} loading={checkingIn} disabled={checkingIn}>
                    Check In at Gate
                  </Button>
                </div>
              )}
              {selected.current_status === 'Booked' && selected.payment_status_code === 'UNPAID' && (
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

      <QrScannerModal
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onScanSuccess={handleQrScanned}
      />
    </AppPage>
  )
}
