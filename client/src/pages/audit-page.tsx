import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { TextInput } from '@/components/ui/text-input'
import { StatusBadge } from '@/components/ui/status-badge'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'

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

const sensitiveField = /^(password_hash|public_tracking_code)$/i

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
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const [search, setSearch] = useState('')
  const [detailLog, setDetailLog] = useState<AuditLog | null>(null)

  const loadLogs = useCallback(async () => {
    setError('')
    const query = new URLSearchParams({ limit: '50' })
    if (tableFilter) query.set('table', tableFilter)
    try {
      const response = await api.get(`/admin/audit-logs?${query}`)
      setLogs(Array.isArray(response.data?.data) ? response.data.data : [])
      setDetailLog(null)
    } catch {
      setError('Could not load audit logs. Try again.')
    } finally {
      setLoading(false)
    }
  }, [tableFilter])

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
          <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col overflow-hidden p-0">
            <div className="border-b border-gray-100 px-6 py-5 pr-14">
              <div className="flex flex-wrap items-center gap-2.5">
                <DialogTitle className="text-h2">Audit details</DialogTitle>
                <StatusBadge variant={eventLabel(detailLog).variant}>
                  {eventLabel(detailLog).label}
                </StatusBadge>
              </div>
              <DialogDescription className="mt-1 text-sm text-slate">
                {ENTITY_LABELS[detailLog.table_name] ?? detailLog.table_name}
                {detailLog.record_id ? (
                  <>
                    {' · '}
                    <span className="font-mono font-medium text-heading">{detailLog.record_id}</span>
                  </>
                ) : null}
              </DialogDescription>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              <dl className="grid grid-cols-1 gap-3 rounded-xl border border-gray-100 bg-page p-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate">Actor</dt>
                  <dd className="mt-1 font-medium text-heading">{detailLog.changed_by || 'Unknown actor'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate">Timestamp</dt>
                  <dd className="mt-1 font-medium text-heading tabular-nums">
                    {Number.isNaN(Date.parse(detailLog.changed_at)) ? 'Time unavailable' : new Date(detailLog.changed_at).toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate">Operation</dt>
                  <dd className="mt-1 font-mono text-xs font-semibold text-heading">{detailLog.operation}</dd>
                </div>
              </dl>

              <p className="rounded-lg border border-gold-line/60 bg-gold-line/10 px-4 py-3 text-sm text-textPrimary">
                {changeSummary(detailLog)}
              </p>

              <div>
                <h3 className="text-sm font-semibold text-heading">Field changes</h3>
                {changedFields(detailLog).length === 0 ? (
                  <p className="mt-2 rounded-lg bg-page p-4 text-sm text-slate">
                    No field-level changes were recorded.
                  </p>
                ) : (
                  <div className="mt-2 overflow-x-auto rounded-xl border border-gray-100">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-gold-line bg-page text-slate">
                          <th scope="col" className="px-3.5 py-2.5 font-semibold">Field</th>
                          <th scope="col" className="px-3.5 py-2.5 font-semibold">Before</th>
                          <th scope="col" className="px-3.5 py-2.5 font-semibold">After</th>
                        </tr>
                      </thead>
                      <tbody>
                        {changedFields(detailLog).map((change) => (
                          <tr key={change.field} className="border-b border-gray-100 last:border-0">
                            <td className="whitespace-nowrap px-3.5 py-2.5 font-medium text-heading">{change.field}</td>
                            <td className="break-words px-3.5 py-2.5 text-slate">{change.before}</td>
                            <td className="break-words bg-success-bg/15 px-3.5 py-2.5 font-medium text-heading">{change.after}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-gray-100 bg-page/60 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate">Sensitive fields (passwords, tracking codes) are hidden.</p>
              <Button type="button" variant="secondary" size="sm" onClick={() => setDetailLog(null)}>
                Close
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </AppPage>
  )
}
