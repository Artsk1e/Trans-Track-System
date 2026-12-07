import { AppPage } from '@/layouts/app-page'
import { SearchPanel } from '@/components/molecules/search-panel'
import { VesselScheduleTable } from '@/components/organisms/vessel-schedule-table'
import { DataTable, type WaybillResult, waybillColumns } from '@/components/organisms/data-table'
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
  getTrackingEvents,
  matchesQuery,
  matchesStatus,
  nextWaybillNo,
  normalizeWaybillNo,
  statusVariant,
} from '@/lib/waybill-utils'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

const PAGE_SIZE = 5

const statusOptions = [
  { value: 'all', label: 'All Status' },
  { value: 'on-schedule', label: 'On Schedule' },
  { value: 'delayed', label: 'Delayed' },
  { value: 'in-transit', label: 'In Transit' },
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

export function WaybillsPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // Opening /waybills?search=WB-2026-001 (for example from Deck Allocation) searches right away.
  const initialQuery = searchParams.get('search') ?? ''

  // TODO(backend): load waybills from the API instead of this local list
  const [waybills, setWaybills] = useState<TrackedWaybill[]>(initialWaybills)
  const [waybillValue, setWaybillValue] = useState(initialQuery)
  const [statusValue, setStatusValue] = useState('all')
  const [applied, setApplied] = useState({ query: initialQuery, status: 'all' })
  const [loading, setLoading] = useState(false)
  const [showResults, setShowResults] = useState(initialQuery !== '')
  const [currentPage, setCurrentPage] = useState(1)
  const [showNewWaybillDialog, setShowNewWaybillDialog] = useState(false)
  const [selected, setSelected] = useState<TrackedWaybill | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState<Partial<Record<FormField, string>>>({})
  const [notice, setNotice] = useState('')
  const loadingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const runSearch = (query: string, status: string) => {
    setApplied({ query: query.trim(), status })
    setShowResults(true)
    setCurrentPage(1)
    setLoading(true)
    if (loadingTimerRef.current) clearTimeout(loadingTimerRef.current)
    loadingTimerRef.current = setTimeout(() => setLoading(false), 350)
  }

  const handleSearch = () => runSearch(waybillValue, statusValue)

  // Debounced search (300ms) while typing or changing the status filter.
  useEffect(() => {
    if (!showResults && !waybillValue.trim() && statusValue === 'all') return
    const timer = setTimeout(() => runSearch(waybillValue, statusValue), 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waybillValue, statusValue])

  useEffect(() => {
    return () => {
      if (loadingTimerRef.current) clearTimeout(loadingTimerRef.current)
    }
  }, [])

  const filtered = useMemo(
    () => waybills.filter((w) => matchesQuery(w, applied.query) && matchesStatus(w.status, applied.status)),
    [waybills, applied]
  )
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

    if (typedNo && waybills.some((w) => w.waybillNo === typedNo)) next.waybillNo = 'That waybill number already exists.'
    if (!form.shipper.trim()) next.shipper = 'Enter the shipper name.'
    if (!form.consignee.trim()) next.consignee = 'Enter the consignee name.'
    if (!Number.isFinite(Number(form.space)) || Number(form.space) <= 0) next.space = 'Enter the space used in sq.ft.'

    setErrors(next)
    if (Object.keys(next).length > 0) return

    // TODO(backend): POST the new waybill and use the number the server returns
    const waybillNo = typedNo || nextWaybillNo(waybills)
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
    setWaybills((prev) => [created, ...prev])
    setWaybillValue(waybillNo)
    setStatusValue('all')
    runSearch(waybillNo, 'all')
    setNotice(`Waybill ${waybillNo} was created.`)
    setShowNewWaybillDialog(false)
  }

  return (
    <AppPage>
      {notice && (
        <div className="mb-4 p-3 bg-success-bg/20 border border-success-bg rounded-[var(--radius-control)] text-sm text-success-text" role="status">
          {notice}
        </div>
      )}

      {/* Enter in the search box runs the search */}
      <div onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }}>
        <SearchPanel
          waybillValue={waybillValue}
          onWaybillChange={setWaybillValue}
          statusValue={statusValue}
          onStatusChange={setStatusValue}
          onSearch={handleSearch}
          onNewWaybill={handleNewWaybill}
          statusOptions={statusOptions}
          loading={loading}
        />
      </div>

      {showResults && (
        <div className="mt-6" role="region" aria-label="Waybill search results">
          <p className="mb-2 text-sm text-textMuted">
            {filtered.length} {filtered.length === 1 ? 'waybill' : 'waybills'} found
          </p>
          <DataTable<WaybillResult>
            columns={waybillColumns}
            data={pageRows}
            loading={loading}
            emptyMessage="No waybills found matching your criteria."
            pagination={{
              currentPage: page,
              totalPages,
              onPageChange: setCurrentPage,
            }}
            onRowClick={(row) => setSelected(waybills.find((w) => w.waybillNo === row.waybillNo) ?? null)}
          />
        </div>
      )}

      <div className="mt-6" role="region" aria-label="Vessel schedules">
        <VesselScheduleTable
          schedules={vesselSchedules.slice(0, 4)}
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
                <DialogTitle>{selected.waybillNo}</DialogTitle>
                <DialogDescription>
                  {selected.origin} to {selected.destination} on {selected.vessel}
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[130px_1fr] gap-y-2 text-sm">
                <dt className="text-textMuted">Status</dt>
                <dd><StatusBadge variant={statusVariant(selected.status)}>{selected.status}</StatusBadge></dd>
                <dt className="text-textMuted">Shipper</dt>
                <dd className="font-medium text-heading">{selected.shipper}</dd>
                <dt className="text-textMuted">Consignee</dt>
                <dd className="font-medium text-heading">{selected.consignee}</dd>
                <dt className="text-textMuted">Cargo</dt>
                <dd className="font-medium text-heading">
                  {selected.cargoType}, {selected.spaceUsedSqft.toLocaleString()} sq.ft
                </dd>
                <dt className="text-textMuted">Departure</dt>
                <dd className="font-medium text-heading">{selected.departure || 'Not scheduled'}</dd>
              </dl>
              {selected.remarks && (
                <p className="mt-3 text-sm font-medium text-warning">{selected.remarks}</p>
              )}
              <ol className="mt-4 space-y-2 border-l-2 border-gold-line pl-4" aria-label="Shipment progress">
                {getTrackingEvents(selected).map((event) => (
                  <li key={event.event}>
                    <p className={`text-sm font-medium ${event.done ? 'text-heading' : 'text-textMuted'}`}>{event.event}</p>
                    <p className="text-xs text-textMuted">{event.time}</p>
                  </li>
                ))}
              </ol>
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
