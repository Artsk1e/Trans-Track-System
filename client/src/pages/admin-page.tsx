import { useCallback, useEffect, useState, type FormEvent } from 'react'
import axios from 'axios'
import { useNavigate } from 'react-router-dom'
import { AppShell } from '@/layouts/app-shell'
import { Button } from '@/components/ui/button'
import { Select, type SelectOption } from '@/components/ui/select'
import { TextInput } from '@/components/ui/text-input'
import { DataTable, type DataTableColumn } from '@/components/organisms/data-table'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

type AdminSection = 'users' | 'master' | 'audit'
type MasterResource = 'clients' | 'vessels' | 'ports' | 'voyages'
type ApiRow = Record<string, unknown>

interface AdminUser extends ApiRow {
  user_id: string
  username: string
  first_name: string
  last_name: string
  role: string
}

interface AuditLog extends ApiRow {
  audit_id: number
  table_name: string
  operation: string
  record_id: number
  changed_by: string | null
  changed_at: string
  old_data: unknown
  new_data: unknown
}

interface MasterField {
  name: string
  label: string
  type?: string
  required?: boolean
  options?: SelectOption[]
}

interface MasterDefinition {
  label: string
  fields: MasterField[]
  columns: Array<{ key: string; header: string }>
}

const sectionOptions: Array<{ id: AdminSection; label: string }> = [
  { id: 'users', label: 'Users' },
  { id: 'master', label: 'Master data' },
  { id: 'audit', label: 'Audit logs' },
]

const resourceOptions: Array<{ id: MasterResource; label: string }> = [
  { id: 'clients', label: 'Clients' },
  { id: 'vessels', label: 'Vessels' },
  { id: 'ports', label: 'Ports' },
  { id: 'voyages', label: 'Voyages' },
]

const roleOptions: SelectOption[] = [
  { value: 'GATE_CLERK', label: 'Gate clerk' },
  { value: 'EXECUTIVE', label: 'Executive' },
  { value: 'ADMIN', label: 'Admin' },
]

const masterDefinitions: Record<MasterResource, MasterDefinition> = {
  clients: {
    label: 'client',
    fields: [
      { name: 'client_type', label: 'Client type', required: true, options: [
        { value: 'SHIPPER', label: 'Shipper' },
        { value: 'CONSIGNEE', label: 'Consignee' },
        { value: 'BOTH', label: 'Both' },
      ] },
      { name: 'company_name', label: 'Company name' },
      { name: 'contact_person', label: 'Contact person', required: true },
      { name: 'phone_number', label: 'Phone number', required: true },
      { name: 'email', label: 'Email', type: 'email' },
    ],
    columns: [
      { key: 'client_id', header: 'ID' },
      { key: 'company_name', header: 'Company' },
      { key: 'client_type', header: 'Type' },
      { key: 'contact_person', header: 'Contact' },
      { key: 'phone_number', header: 'Phone' },
      { key: 'email', header: 'Email' },
    ],
  },
  vessels: {
    label: 'vessel',
    fields: [
      { name: 'vessel_name', label: 'Vessel name', required: true },
      { name: 'vessel_type', label: 'Vessel type', required: true, options: [
        { value: 'PASSENGER_CARGO', label: 'Passenger cargo' },
        { value: 'CARGO_ONLY', label: 'Cargo only' },
        { value: 'RORO', label: 'RoRo' },
      ] },
      { name: 'total_deck_sqft', label: 'Total deck space (sq.ft)', type: 'number', required: true },
      { name: 'total_cabin_rooms', label: 'Total cabin rooms', type: 'number', required: true },
      { name: 'capacity', label: 'Capacity', type: 'number' },
    ],
    columns: [
      { key: 'vessel_id', header: 'ID' },
      { key: 'vessel_name', header: 'Vessel' },
      { key: 'vessel_type', header: 'Type' },
      { key: 'total_deck_sqft', header: 'Deck (sq.ft)' },
      { key: 'total_cabin_rooms', header: 'Cabin rooms' },
      { key: 'status', header: 'Status' },
      { key: 'is_active', header: 'Active' },
    ],
  },
  ports: {
    label: 'port',
    fields: [
      { name: 'port_code', label: 'Port code', required: true },
      { name: 'port_name', label: 'Port name', required: true },
      { name: 'city', label: 'City', required: true },
      { name: 'province', label: 'Province', required: true },
    ],
    columns: [
      { key: 'port_id', header: 'ID' },
      { key: 'port_code', header: 'Code' },
      { key: 'port_name', header: 'Port' },
      { key: 'city', header: 'City' },
      { key: 'province', header: 'Province' },
    ],
  },
  voyages: {
    label: 'voyage',
    fields: [
      { name: 'voyage_number', label: 'Voyage number', required: true },
      { name: 'vessel_id', label: 'Vessel', required: true },
      { name: 'origin_port_id', label: 'Origin port', required: true },
      { name: 'destination_port_id', label: 'Destination port', required: true },
      { name: 'departure', label: 'Departure', type: 'datetime-local', required: true },
      { name: 'estimated_arrival', label: 'Estimated arrival', type: 'datetime-local', required: true },
    ],
    columns: [
      { key: 'voyage_id', header: 'ID' },
      { key: 'voyage_number', header: 'Voyage' },
      { key: 'vessel_name', header: 'Vessel' },
      { key: 'origin_port', header: 'Origin' },
      { key: 'destination_port', header: 'Destination' },
      { key: 'departure', header: 'Departure' },
      { key: 'estimated_arrival', header: 'Arrival' },
      { key: 'voyage_status', header: 'Status' },
    ],
  },
}

const userColumns: DataTableColumn<AdminUser>[] = [
  { key: 'user_id', header: 'ID' },
  { key: 'username', header: 'Username' },
  { key: 'first_name', header: 'First name' },
  { key: 'last_name', header: 'Last name' },
  { key: 'role', header: 'Role' },
]

const auditColumns: DataTableColumn<AuditLog>[] = [
  { key: 'changed_at', header: 'Changed at' },
  { key: 'table_name', header: 'Table' },
  { key: 'operation', header: 'Operation' },
  { key: 'record_id', header: 'Record ID' },
  { key: 'changed_by', header: 'Changed by' },
  {
    key: 'old_data',
    header: 'Previous data',
    render: (row) => <span className="block max-w-[220px] truncate" title={JSON.stringify(row.old_data ?? '')}>{JSON.stringify(row.old_data ?? '—')}</span>,
  },
  {
    key: 'new_data',
    header: 'New data',
    render: (row) => <span className="block max-w-[220px] truncate" title={JSON.stringify(row.new_data ?? '')}>{JSON.stringify(row.new_data ?? '—')}</span>,
  },
]

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ error?: string; message?: string }>(error)) {
    return error.response?.data?.error || error.response?.data?.message || error.message
  }
  return error instanceof Error ? error.message : 'Something went wrong.'
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}

export function AdminPage() {
  const navigate = useNavigate()
  const [section, setSection] = useState<AdminSection>('users')
  const [resource, setResource] = useState<MasterResource>('clients')
  const [users, setUsers] = useState<AdminUser[]>([])
  const [masterRows, setMasterRows] = useState<ApiRow[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])
  const [auditTable, setAuditTable] = useState('')
  const [vessels, setVessels] = useState<ApiRow[]>([])
  const [ports, setPorts] = useState<ApiRow[]>([])
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [userForm, setUserForm] = useState({
    username: '',
    password: '',
    first_name: '',
    last_name: '',
    role: 'GATE_CLERK',
  })
  const [masterForm, setMasterForm] = useState<Record<string, string>>({})

  const loadData = useCallback(async () => {
    const token = localStorage.getItem('auth_token')
    if (!token) {
      setError('Your session is missing. Sign in with an admin account to continue.')
      return
    }

    setLoading(true)
    setError('')
    setNotice('')
    const config = { headers: { Authorization: `Bearer ${token}` } }

    try {
      if (section === 'users') {
        const response = await axios.get<{ data: AdminUser[] }>(`${API_BASE_URL}/admin/users`, config)
        setUsers(response.data.data)
      } else if (section === 'master') {
        const [rowsResponse, vesselsResponse, portsResponse] = await Promise.all([
          axios.get<{ data: ApiRow[] }>(`${API_BASE_URL}/master/${resource}`, config),
          axios.get<{ data: ApiRow[] }>(`${API_BASE_URL}/master/vessels`, config),
          axios.get<{ data: ApiRow[] }>(`${API_BASE_URL}/master/ports`, config),
        ])
        setMasterRows(rowsResponse.data.data)
        setVessels(vesselsResponse.data.data)
        setPorts(portsResponse.data.data)
      } else {
        const query = new URLSearchParams({ limit: '50' })
        if (auditTable.trim()) query.set('table', auditTable.trim())
        const response = await axios.get<{ data: AuditLog[] }>(`${API_BASE_URL}/admin/audit-logs?${query}`, config)
        setAuditLogs(response.data.data)
      }
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [auditTable, resource, section])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const token = localStorage.getItem('auth_token')
      if (!token) throw new Error('Your session is missing. Sign in again.')
      await axios.post(`${API_BASE_URL}/admin/users`, userForm, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setUserForm({ username: '', password: '', first_name: '', last_name: '', role: 'GATE_CLERK' })
      setNotice('User created.')
      await loadData()
    } catch (submitError) {
      setError(getErrorMessage(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateMasterRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const token = localStorage.getItem('auth_token')
      if (!token) throw new Error('Your session is missing. Sign in again.')
      const definition = masterDefinitions[resource]
      const payload = Object.fromEntries(
        definition.fields
          .filter((field) => masterForm[field.name] !== undefined && masterForm[field.name] !== '')
          .map((field) => [
            field.name,
            field.type === 'number' || ['vessel_id', 'origin_port_id', 'destination_port_id'].includes(field.name)
              ? Number(masterForm[field.name])
              : masterForm[field.name],
          ])
      )
      await axios.post(`${API_BASE_URL}/master/${resource}`, payload, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setMasterForm({})
      setNotice(`${definition.label[0].toUpperCase()}${definition.label.slice(1)} created.`)
      await loadData()
    } catch (submitError) {
      setError(getErrorMessage(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleVessel = async (row: ApiRow) => {
    const token = localStorage.getItem('auth_token')
    if (!token) {
      setError('Your session is missing. Sign in again.')
      return
    }
    setError('')
    setNotice('')
    try {
      await axios.patch(`${API_BASE_URL}/master/vessels/${row.vessel_id}`, {
        is_active: !row.is_active,
      }, { headers: { Authorization: `Bearer ${token}` } })
      setNotice(`Vessel ${row.is_active ? 'deactivated' : 'reactivated'}.`)
      await loadData()
    } catch (toggleError) {
      setError(getErrorMessage(toggleError))
    }
  }

  const handleLogout = () => {
    localStorage.removeItem('auth_token')
    navigate('/login')
  }

  const activeResource = masterDefinitions[resource]
  const masterColumns: DataTableColumn<ApiRow>[] = activeResource.columns.map(({ key, header }) => ({
    key,
    header,
    render: (row) => displayValue(row[key]),
  }))
  if (resource === 'vessels') {
    masterColumns.push({
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <Button
          type="button"
          size="sm"
          variant={row.is_active ? 'danger' : 'secondary'}
          onClick={() => void handleToggleVessel(row)}
        >
          {row.is_active ? 'Deactivate' : 'Reactivate'}
        </Button>
      ),
    })
  }

  const fieldOptions = (field: MasterField): SelectOption[] => {
    if (field.options) return field.options
    if (field.name === 'vessel_id') {
      return vessels.map((vessel) => ({
        value: String(vessel.vessel_id),
        label: String(vessel.vessel_name),
      }))
    }
    if (field.name === 'origin_port_id' || field.name === 'destination_port_id') {
      return ports.map((port) => ({
        value: String(port.port_id),
        label: `${String(port.port_name)} (${String(port.port_code)})`,
      }))
    }
    return []
  }

  return (
    <AppShell
      role="ADMIN"
      activeRoute="/admin"
      userName="Administrator"
      onNavigate={(route) => navigate(route)}
      onLogout={handleLogout}
    >
      <div className="space-y-6">
        <div>
          <p className="text-body text-textMuted">Manage staff accounts, operational master data, and system activity.</p>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-gold-line" role="tablist" aria-label="Admin sections">
          {sectionOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={section === option.id}
              className={`px-4 py-3 text-sm font-semibold border-b-2 transition-colors ${
                section === option.id
                  ? 'border-brandYellow text-heading'
                  : 'border-transparent text-textMuted hover:text-heading'
              }`}
              onClick={() => setSection(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>

        {error && <div className="rounded-lg border border-error/30 bg-error/10 p-4 text-sm text-error" role="alert">{error}</div>}
        {notice && <div className="rounded-lg border border-success-text/30 bg-success-bg/30 p-4 text-sm text-success-text" role="status">{notice}</div>}

        {section === 'users' && (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
            <section className="space-y-3">
              <h2 className="text-h2">Staff accounts</h2>
              <DataTable columns={userColumns} data={users} loading={loading} emptyMessage="No users found." />
            </section>
            <section className="card-base p-6">
              <h2 className="text-h2 mb-4">Create user</h2>
              <form className="space-y-4" onSubmit={handleCreateUser}>
                <TextInput label="Username" autoComplete="off" required value={userForm.username} onChange={(event) => setUserForm({ ...userForm, username: event.target.value })} />
                <TextInput label="Temporary password" type="password" autoComplete="new-password" required minLength={8} value={userForm.password} onChange={(event) => setUserForm({ ...userForm, password: event.target.value })} />
                <TextInput label="First name" required value={userForm.first_name} onChange={(event) => setUserForm({ ...userForm, first_name: event.target.value })} />
                <TextInput label="Last name" required value={userForm.last_name} onChange={(event) => setUserForm({ ...userForm, last_name: event.target.value })} />
                <Select label="Role" options={roleOptions} value={userForm.role} onChange={(event) => setUserForm({ ...userForm, role: event.target.value })} />
                <Button type="submit" loading={submitting} disabled={loading} className="w-full">Create user</Button>
              </form>
            </section>
          </div>
        )}

        {section === 'master' && (
          <div className="space-y-5">
            <section className="card-base p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-h2">Master data</h2>
                  <p className="text-sm text-textMuted mt-1">Maintain clients, vessels, ports, and voyage schedules.</p>
                </div>
                <Select
                  label="Data type"
                  options={resourceOptions.map(({ id, label }) => ({ value: id, label }))}
                  value={resource}
                  onChange={(event) => {
                    setMasterForm({})
                    setResource(event.target.value as MasterResource)
                  }}
                  className="sm:max-w-xs"
                />
              </div>
            </section>

            <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
              <section className="space-y-3">
                <h2 className="text-h2">{resourceOptions.find((option) => option.id === resource)?.label}</h2>
                <DataTable columns={masterColumns} data={masterRows} loading={loading} emptyMessage={`No ${resource} found.`} />
              </section>
              <section className="card-base p-6">
                <h2 className="text-h2 mb-4">Add {activeResource.label}</h2>
                <form className="space-y-4" onSubmit={handleCreateMasterRecord}>
                  {activeResource.fields.map((field) => {
                    const options = fieldOptions(field)
                    if (options.length > 0) {
                      return (
                        <Select
                          key={field.name}
                          label={field.label}
                          options={options}
                          value={masterForm[field.name] || ''}
                          placeholder={`Select ${field.label.toLowerCase()}`}
                          required={field.required}
                          onChange={(event) => setMasterForm({ ...masterForm, [field.name]: event.target.value })}
                        />
                      )
                    }
                    return (
                      <TextInput
                        key={field.name}
                        label={field.label}
                        type={field.type || 'text'}
                        required={field.required}
                        min={field.type === 'number' ? 0 : undefined}
                        value={masterForm[field.name] || ''}
                        onChange={(event) => setMasterForm({ ...masterForm, [field.name]: event.target.value })}
                      />
                    )
                  })}
                  <Button type="submit" loading={submitting} disabled={loading} className="w-full">Add {activeResource.label}</Button>
                </form>
              </section>
            </div>
          </div>
        )}

        {section === 'audit' && (
          <section className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-h2">Audit logs</h2>
                <p className="text-sm text-textMuted mt-1">Latest 50 changes recorded by the system.</p>
              </div>
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  void loadData()
                }}
              >
                <TextInput
                  label="Filter by table"
                  placeholder="e.g. waybills"
                  value={auditTable}
                  onChange={(event) => setAuditTable(event.target.value)}
                />
                <Button type="submit" loading={loading} className="self-end">Filter</Button>
              </form>
            </div>
            <DataTable columns={auditColumns} data={auditLogs} loading={loading} emptyMessage="No audit records found." />
          </section>
        )}
      </div>
    </AppShell>
  )
}
