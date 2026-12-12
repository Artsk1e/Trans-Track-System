import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { TextInput } from '@/components/ui/text-input'
import { useAuth } from '@/contexts/auth-context'
import { useCallback, useEffect, useMemo, useState } from 'react'
import axios from 'axios'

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
const sensitiveField = /^(password_hash|public_tracking_code)$/i

function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitive)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).filter(([key]) => !sensitiveField.test(key)).map(([key, child]) => [key, redactSensitive(child)])
    )
  }
  return value
}

function formatJson(value: unknown) {
  if (value == null) return 'No data'
  return JSON.stringify(redactSensitive(value), null, 2)
}

const ENTITY_LABELS: Record<string, string> = {
  waybills: 'Waybill',
  voyages: 'Voyage',
  users: 'User account',
  clients: 'Client',
  vessels: 'Vessel',
  ports: 'Port',
}

const OPERATION_LABELS: Record<string, string> = {
  INSERT: 'Created',
  UPDATE: 'Updated',
  DELETE: 'Deleted',
}

function humanize(value: string): string {
  return value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (character) => character.toUpperCase())
}

function entityLabel(tableName: string): string {
  return ENTITY_LABELS[tableName] ?? humanize(tableName)
}

function operationLabel(operation: string): string {
  return OPERATION_LABELS[operation.toUpperCase()] ?? humanize(operation)
}

function auditEvent(log: AuditLog): string {
  return `${entityLabel(log.table_name)} ${operationLabel(log.operation).toLowerCase()}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function changedFields(oldData: unknown, newData: unknown): string[] {
  const before = redactSensitive(oldData)
  const after = redactSensitive(newData)
  if (!isRecord(before) || !isRecord(after)) return []
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
}

export function AuditPage() {
  const { token } = useAuth()
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const [search, setSearch] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  const loadLogs = useCallback(async () => {
    const query = new URLSearchParams({ limit: '50' })
    if (tableFilter) query.set('table', tableFilter)
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/audit-logs?${query}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
      setLogs(Array.isArray(response.data?.data) ? response.data.data : [])
      setExpandedId(null)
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

  const activeLog = useMemo(
    () => filteredLogs.find((log) => log.audit_id === expandedId) ?? null,
    [expandedId, filteredLogs]
  )
  const activeChanges = useMemo(
    () => (activeLog ? changedFields(activeLog.old_data, activeLog.new_data) : []),
    [activeLog]
  )

  useEffect(() => {
    if (expandedId === null) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpandedId(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [expandedId])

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
              label="Table"
              value={tableFilter}
              onChange={(event) => { setLoading(true); setError(''); setTableFilter(event.target.value) }}
              options={[
                { value: '', label: 'All tables' },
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
                <thead><tr className="border-b border-gold-line text-slate"><th scope="col" className="px-3 py-3">Time</th><th scope="col" className="px-3 py-3">Record</th><th scope="col" className="px-3 py-3">Table</th><th scope="col" className="px-3 py-3">Action</th><th scope="col" className="px-3 py-3">Actor</th><th scope="col" className="px-3 py-3 text-right">Details</th></tr></thead>
                <tbody>{filteredLogs.map((log) => (
                  <tr key={log.audit_id} className="border-b border-gray-100 last:border-0">
                    <td data-label="Time" className="whitespace-nowrap px-3 py-4 text-xs text-slate">{Number.isNaN(Date.parse(log.changed_at)) ? 'Time unavailable' : new Date(log.changed_at).toLocaleString()}</td>
                    <td data-label="Record" className="px-3 py-4 font-medium text-heading">{log.record_id || '—'}</td>
                    <td data-label="Table" className="px-3 py-4 text-textPrimary">{entityLabel(log.table_name)}</td>
                    <td data-label="Action" className="px-3 py-4 text-textPrimary">{operationLabel(log.operation)}</td>
                    <td data-label="Actor" className="px-3 py-4 text-textPrimary">{log.changed_by || 'Unknown actor'}</td>
                    <td data-label="Details" className="px-3 py-4 text-right">
                      <Button type="button" variant="ghost" size="sm" aria-expanded={expandedId === log.audit_id} aria-controls={`audit-detail-${log.audit_id}`} aria-label={`${expandedId === log.audit_id ? 'Hide' : 'View'} details for ${log.record_id || 'audit record'}`} onClick={() => setExpandedId(expandedId === log.audit_id ? null : log.audit_id)}>
                        {expandedId === log.audit_id ? 'Hide details' : 'View details'}
                      </Button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate">Showing up to 50 recent entries. Search filters this loaded set.</p>
          </>
        )}
      </section>

      {activeLog && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="audit-drawer-title">
          <button
            type="button"
            aria-label="Close change details"
            className="absolute inset-0 bg-black/40"
            onClick={() => setExpandedId(null)}
          />
          <aside
            id={`audit-detail-${activeLog.audit_id}`}
            className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate">Change details</p>
                <h3 id="audit-drawer-title" className="mt-1 text-h3 text-heading">{auditEvent(activeLog)}</h3>
                <p className="mt-1 text-sm text-textMuted">
                  {activeLog.record_id ? `Record ${activeLog.record_id}` : 'Unnamed record'}
                  {' · '}{activeLog.changed_by || 'Unknown actor'}
                </p>
                <p className="text-xs text-textMuted">
                  {Number.isNaN(Date.parse(activeLog.changed_at)) ? 'Time unavailable' : new Date(activeLog.changed_at).toLocaleString()}
                </p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setExpandedId(null)}>Close</Button>
            </div>

            {activeChanges.length > 0 && (
              <div className="mt-5">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate">Fields changed</h4>
                <div className="flex flex-wrap gap-2">
                  {activeChanges.map((field) => (
                    <span key={field} className="rounded-full bg-page px-2 py-0.5 text-xs font-medium text-slate">{humanize(field)}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 gap-4">
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate">Before</h4>
                <pre className="max-h-64 overflow-auto rounded-lg bg-page p-3 text-xs text-textPrimary">{formatJson(activeLog.old_data)}</pre>
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate">After</h4>
                <pre className="max-h-64 overflow-auto rounded-lg bg-page p-3 text-xs text-textPrimary">{formatJson(activeLog.new_data)}</pre>
              </div>
            </div>
          </aside>
        </div>
      )}
    </AppPage>
  )
}
