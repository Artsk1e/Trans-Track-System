import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { TextInput } from '@/components/ui/text-input'
import { StatusBadge } from '@/components/ui/status-badge'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useAuth } from '@/contexts/auth-context'
import { useCallback, useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import { cn } from '@/lib/utils'

interface AuditLog {
  audit_id: number
  table_name: string
  operation: string
  record_id: string | null
  changed_by: string | null
  changed_at: string
  old_data: unknown
  new_data: unknown
}

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
const sensitiveField = /^(password_hash|public_tracking_code|temp_gps_token)$/i

// Raw trigger rows become the business events the branch office talks about.
const EVENT_LABELS: Record<string, { label: string; variant: 'success' | 'info' | 'warning' }> = {
  'waybills:INSERT': { label: 'Waybill booked', variant: 'success' },
  'waybills:UPDATE': { label: 'Waybill updated', variant: 'info' },
  'waybills:DELETE': { label: 'Waybill cancelled', variant: 'warning' },
  'voyages:INSERT': { label: 'Voyage scheduled', variant: 'success' },
  'voyages:UPDATE': { label: 'Voyage updated', variant: 'info' },
  'voyages:DELETE': { label: 'Voyage removed', variant: 'warning' },
  'users:INSERT': { label: 'User account created', variant: 'success' },
  'users:UPDATE': { label: 'User account updated', variant: 'info' },
  'users:DELETE': { label: 'User account removed', variant: 'warning' },
}

const ENTITY_LABELS: Record<string, string> = {
  waybills: 'Waybill',
  voyages: 'Voyage',
  users: 'User',
}

const FIELD_LABELS: Record<string, string> = {
  current_status_id: 'Cargo status',
  payment_status_id: 'Payment status',
  payment_mode: 'Payment mode',
  voyage_id: 'Voyage',
  shipper_id: 'Shipper',
  consignee_id: 'Consignee',
  cargo_type: 'Cargo type',
  cargo_sqft: 'Deck space (sq.ft)',
  freight_charge: 'Freight charge (₱)',
  voyage_status: 'Voyage status',
  remaining_sqft: 'Remaining deck space (sq.ft)',
  remaining_rooms: 'Remaining rooms',
  vessel_id: 'Vessel',
  origin_port_id: 'Origin port',
  destination_port_id: 'Destination port',
  departure: 'Departure',
  estimated_arrival: 'Estimated arrival',
  role: 'Role',
  username: 'Username',
  first_name: 'First name',
  last_name: 'Last name',
  is_active: 'Active',
}

function eventLabel(log: AuditLog) {
  return EVENT_LABELS[`${log.table_name}:${log.operation}`]
    ?? { label: `${log.operation} on ${log.table_name}`, variant: 'default' as const }
}

function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitive)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).filter(([key]) => !sensitiveField.test(key)).map(([key, child]) => [key, redactSensitive(child)])
    )
  }
  return value
}

function fieldLabel(key: string) {
  return FIELD_LABELS[key] ?? key.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase())
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(value).toLocaleString()
  return String(value)
}

function plainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

interface FieldChange {
  field: string
  before: string
  after: string
}

function changedFields(log: AuditLog): FieldChange[] {
  const before = plainObject(redactSensitive(log.old_data))
  const after = plainObject(redactSensitive(log.new_data))
  return Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
    .filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    .map((key) => ({ field: fieldLabel(key), before: formatValue(before[key]), after: formatValue(after[key]) }))
}

function changeSummary(log: AuditLog): string {
  if (log.operation === 'INSERT') return `A new ${ENTITY_LABELS[log.table_name]?.toLowerCase() ?? log.table_name} record was created.`
  if (log.operation === 'DELETE') return `The ${ENTITY_LABELS[log.table_name]?.toLowerCase() ?? log.table_name} record was removed.`
  const count = changedFields(log).length
  return count === 1 ? '1 field was changed.' : `${count} fields were changed.`
}

export function AuditPage() {
  const { token } = useAuth()
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const [search, setSearch] = useState('')
  const [detailLog, setDetailLog] = useState<AuditLog | null>(null)

  const loadLogs = useCallback(async () => {
    const query = new URLSearchParams({ limit: '50' })
    if (tableFilter) query.set('table', tableFilter)
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/audit-logs?${query}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
      setLogs(Array.isArray(response.data?.data) ? response.data.data : [])
      setDetailLog(null)
    } catch {
      setError('Could not load audit logs. Try again.')
    } finally {
      setLoading(false)
    }
  }, [tableFilter, token])

  useEffect(() => {
    void loadLogs()
  }, [loadLogs])

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return logs
    return logs.filter((log) => [log.table_name, log.operation, log.record_id, log.changed_by]
      .some((value) => value?.toLowerCase().includes(query)))
  }, [logs, search])

  return (
    <AppPage>
      <header className="mb-6">
        <p className="text-sm font-semibold text-navy">ADMINISTRATION</p>
        <h2 className="mt-1 text-h1">Change history</h2>
        <p className="mt-2 text-sm text-slate">Review recent changes and the staff account that made them.</p>
      </header>

      <section className="card-base p-5 sm:p-6" aria-label="Audit activity">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <CardHeader icon="FileEdit" title="Recent activity" className="px-0 pt-0" />
          <div className="grid w-full grid-cols-1 gap-3 sm:w-auto sm:grid-cols-2">
            <Select
              label="Record type"
              value={tableFilter}
              onChange={(event) => { setLoading(true); setError(''); setTableFilter(event.target.value) }}
              options={[
                { value: '', label: 'All records' },
                { value: 'waybills', label: 'Waybills' },
                { value: 'voyages', label: 'Voyages' },
                { value: 'users', label: 'Users' },
              ]}
            />
            <TextInput label="Search loaded logs" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Record, action, actor" />
          </div>
        </div>

        {error ? (
          <div className="rounded-lg border border-error/30 bg-error/5 p-4" role="alert">
            <p className="text-sm text-textPrimary">{error}</p>
            <Button type="button" variant="secondary" size="sm" className="mt-3" aria-label="Retry audit logs" onClick={() => { setLoading(true); setError(''); void loadLogs() }}>Retry</Button>
          </div>
        ) : loading ? (
          <div className="h-44 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading audit logs" />
        ) : filteredLogs.length === 0 ? (
          <p className="rounded-lg bg-page p-5 text-sm text-slate" role="status">{logs.length ? 'No loaded audit entries match this search.' : 'No audit activity has been recorded yet.'}</p>
        ) : (
          <>
            <div className="overflow-x-auto" role="region" aria-label="Audit logs table" tabIndex={0}>
              <table className="responsive-table w-full text-left text-sm md:min-w-[760px]">
                <thead><tr className="border-b border-gold-line text-slate"><th scope="col" className="px-3 py-3">Time</th><th scope="col" className="px-3 py-3">Record</th><th scope="col" className="px-3 py-3">Entity</th><th scope="col" className="px-3 py-3">Action</th><th scope="col" className="px-3 py-3">Actor</th><th scope="col" className="px-3 py-3 text-right">Details</th></tr></thead>
                <tbody>{filteredLogs.map((log) => {
                  const event = eventLabel(log)
                  return (
                    <tr key={log.audit_id} className="border-b border-gray-100 last:border-0">
                      <td data-label="Time" className="whitespace-nowrap px-3 py-4 text-xs text-slate">{Number.isNaN(Date.parse(log.changed_at)) ? 'Time unavailable' : new Date(log.changed_at).toLocaleString()}</td>
                      <td data-label="Record" className="px-3 py-4 font-medium text-heading">{log.record_id || '—'}</td>
                      <td data-label="Entity" className="px-3 py-4 text-textPrimary">{ENTITY_LABELS[log.table_name] ?? log.table_name}</td>
                      <td data-label="Action" className="px-3 py-4"><StatusBadge variant={event.variant}>{event.label}</StatusBadge></td>
                      <td data-label="Actor" className="px-3 py-4 text-textPrimary">{log.changed_by || 'Unknown actor'}</td>
                      <td data-label="Details" className="px-3 py-4 text-right">
                        <Button type="button" variant="ghost" size="sm" aria-haspopup="dialog" aria-label={`View details for ${log.record_id || 'audit record'}`} onClick={() => setDetailLog(log)}>
                          View details
                        </Button>
                      </td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate">Showing up to 50 recent entries. Search filters this loaded set.</p>
          </>
        )}
      </section>

      <Dialog open={detailLog !== null} onOpenChange={(open) => { if (!open) setDetailLog(null) }}>
        {detailLog && (
          <DialogContent
            className={cn(
              'left-auto right-0 top-0 h-full w-full max-w-md translate-x-0 translate-y-0 rounded-none',
              'data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right',
              'data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100'
            )}
          >
            <DialogTitle className="pr-8 text-h2">Audit details</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-slate">{eventLabel(detailLog).label} · {ENTITY_LABELS[detailLog.table_name] ?? detailLog.table_name} {detailLog.record_id || ''}</DialogDescription>

            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate">Who</dt>
                <dd className="mt-1 font-medium text-heading">{detailLog.changed_by || 'Unknown actor'}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate">When</dt>
                <dd className="mt-1 font-medium text-heading">{Number.isNaN(Date.parse(detailLog.changed_at)) ? 'Time unavailable' : new Date(detailLog.changed_at).toLocaleString()}</dd>
              </div>
            </dl>

            <p className="mt-4 rounded-lg bg-page p-3 text-sm text-textPrimary">{changeSummary(detailLog)}</p>

            <h3 className="mt-5 text-sm font-semibold text-heading">What changed</h3>
            {changedFields(detailLog).length === 0 ? (
              <p className="mt-2 rounded-lg bg-page p-3 text-sm text-slate">No field-level changes were recorded.</p>
            ) : (
              <div className="mt-2 max-h-[45vh] overflow-y-auto rounded-lg border border-gray-100">
                <table className="w-full text-left text-xs">
                  <thead><tr className="border-b border-gold-line bg-page text-slate"><th scope="col" className="px-3 py-2">Field</th><th scope="col" className="px-3 py-2">Before</th><th scope="col" className="px-3 py-2">After</th></tr></thead>
                  <tbody>
                    {changedFields(detailLog).map((change) => (
                      <tr key={change.field} className="border-b border-gray-100 last:border-0">
                        <td className="px-3 py-2 font-medium text-heading">{change.field}</td>
                        <td className="break-words px-3 py-2 text-slate">{change.before}</td>
                        <td className="break-words px-3 py-2 text-textPrimary">{change.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-xs text-slate">Sensitive fields (passwords, tracking codes) are hidden.</p>
          </DialogContent>
        )}
      </Dialog>
    </AppPage>
  )
}
