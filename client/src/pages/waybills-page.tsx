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
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { vesselSchedules, waybills as initialWaybills, type TrackedWaybill } from '@/lib/mock-data'
import {
  nextWaybillNo,
  normalizeWaybillNo,
} from '@/lib/waybill-utils'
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

const vesselOptions = Array.from(new Set(vesselSchedules.map((s) => s.vessel))).map((name) => ({
  value: name,
  label: name,
}))
const destinationOptions = ['Cebu', 'Davao', 'Iloilo', 'Zamboanga'].map((name) => ({ value: name, label: name }))
const cargoTypeOptions = ['Containers', 'Vehicles', 'General Cargo', 'Reefer', 'Heavy Equipment'].map((name) => ({
  value: name,
  label: name,
}))

const emptyForm = {
  waybillNo: '',
  shipper: '',
  consignee: '',
  vessel: vesselOptions[0]?.value ?? '',
  destination: destinationOptions[0].value,
  cargoType: cargoTypeOptions[0].value,
  space: '',
}

type FormField = keyof typeof emptyForm

interface GateWaybill {
  waybill_id: string
  voyage_number: string
  departure: string | null
  shipper_id: number | string
  consignee_id: number | string
  current_status: string
  vehicle_plate: string | null
  gate_checkin_time: string | null
}

const gateWaybillColumns: DataTableColumn<GateWaybill>[] = [
  { key: 'waybill_id', header: 'Waybill No.' },
  { key: 'voyage_number', header: 'Voyage' },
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
  return error instanceof Error ? error.message : 'Could not load waybills.'
}

export function WaybillsPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const [searchParams] = useSearchParams()
  // Opening /waybills?search=WB-2026-001 (for example from Deck Allocation) searches right away.
  const initialQuery = searchParams.get('search') ?? ''

  const [waybills, setWaybills] = useState<GateWaybill[]>([])
  const [localWaybills, setLocalWaybills] = useState<TrackedWaybill[]>(initialWaybills)
  const [waybillValue, setWaybillValue] = useState(initialQuery)
  const [statusValue, setStatusValue] = useState('all')
  const [appliedQuery, setAppliedQuery] = useState(initialQuery.trim())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [showNewWaybillDialog, setShowNewWaybillDialog] = useState(false)
  const [selected, setSelected] = useState<GateWaybill | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState<Partial<Record<FormField, string>>>({})
  const [notice, setNotice] = useState('')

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

  const updateForm = (field: FormField, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const handleNewWaybill = () => {
    setForm(emptyForm)
    setErrors({})
    setNotice('')
    setShowNewWaybillDialog(true)
  }

  const handleCloseDialog = () => {
    setShowNewWaybillDialog(false)
  }

  const handleCreate = (e: FormEvent) => {
    e.preventDefault()
    const next: Partial<Record<FormField, string>> = {}
    const typedNo = form.waybillNo.trim() ? normalizeWaybillNo(form.waybillNo) : ''

    if (typedNo && localWaybills.some((w) => w.waybillNo === typedNo)) next.waybillNo = 'That waybill number already exists.'
    if (!form.shipper.trim()) next.shipper = 'Enter the shipper name.'
    if (!form.consignee.trim()) next.consignee = 'Enter the consignee name.'
    if (!Number.isFinite(Number(form.space)) || Number(form.space) <= 0) next.space = 'Enter the space used in sq.ft.'

    setErrors(next)
    if (Object.keys(next).length > 0) return

    const waybillNo = typedNo || nextWaybillNo(localWaybills)
    const schedule = vesselSchedules.find((s) => s.vessel === form.vessel)
    const created: TrackedWaybill = {
      waybillNo,
      vessel: form.vessel,
      departure: schedule?.departure ?? '',
      destination: form.destination,
      status: 'Pending',
      cargoType: form.cargoType,
      spaceUsedSqft: Number(form.space),
      shipper: form.shipper.trim(),
      consignee: form.consignee.trim(),
      origin: 'Iligan',
      stage: 0,
    }
    setLocalWaybills((prev) => [created, ...prev])
    setWaybillValue(waybillNo)
    setStatusValue('all')
    setAppliedQuery(waybillNo)
    setCurrentPage(1)
    setNotice(`Preview only: ${waybillNo} was added in this browser and was not saved to the server.`)
    setShowNewWaybillDialog(false)
  }

  return (
    <AppPage>
      {notice && (
        <div className="mb-4 p-3 bg-success-bg/20 border border-success-bg rounded-[var(--radius-control)] text-sm text-success-text" role="status">
          {notice}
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
            onRowClick={setSelected}
          />
        </div>
      )}

      <div className="mt-6" role="region" aria-label="Vessel schedules">
        <VesselScheduleTable
          schedules={vesselSchedules.slice(0, 4)}
          loading={false}
          onViewAll={() => navigate('/schedule')}
        />
      </div>

      {/* New waybill */}
      <Dialog open={showNewWaybillDialog} onOpenChange={(open) => { if (!open) handleCloseDialog() }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Waybill</DialogTitle>
            <DialogDescription>
              Create a new waybill for cargo shipment. Leave the number empty to assign the next one.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4" noValidate>
            <TextInput
              label="Waybill Number"
              id="waybill-number"
              placeholder="WB-2026-XXX"
              value={form.waybillNo}
              onChange={(e) => updateForm('waybillNo', e.target.value)}
              error={errors.waybillNo}
            />
            <TextInput
              label="Shipper"
              id="shipper"
              value={form.shipper}
              onChange={(e) => updateForm('shipper', e.target.value)}
              error={errors.shipper}
            />
            <TextInput
              label="Consignee"
              id="consignee"
              value={form.consignee}
              onChange={(e) => updateForm('consignee', e.target.value)}
              error={errors.consignee}
            />
            <Select
              label="Vessel"
              id="vessel"
              options={vesselOptions}
              value={form.vessel}
              onChange={(e) => updateForm('vessel', e.target.value)}
            />
            <Select
              label="Destination"
              id="destination"
              options={destinationOptions}
              value={form.destination}
              onChange={(e) => updateForm('destination', e.target.value)}
            />
            <Select
              label="Cargo Type"
              id="cargo-type"
              options={cargoTypeOptions}
              value={form.cargoType}
              onChange={(e) => updateForm('cargoType', e.target.value)}
            />
            <TextInput
              label="Space Used (sq.ft)"
              id="space-used"
              type="number"
              placeholder="0"
              value={form.space}
              onChange={(e) => updateForm('space', e.target.value)}
              error={errors.space}
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={handleCloseDialog}>Cancel</Button>
              <Button type="submit" variant="primary">Create Waybill</Button>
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
                <dt className="text-textMuted">Shipper ID</dt>
                <dd className="font-medium text-heading">{selected.shipper_id}</dd>
                <dt className="text-textMuted">Consignee ID</dt>
                <dd className="font-medium text-heading">{selected.consignee_id}</dd>
                <dt className="text-textMuted">Vehicle</dt>
                <dd className="font-medium text-heading">{selected.vehicle_plate || '—'}</dd>
                <dt className="text-textMuted">Gate Check-in</dt>
                <dd className="font-medium text-heading">{formatDateTime(selected.gate_checkin_time)}</dd>
              </dl>
              <DialogFooter>
                <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}
