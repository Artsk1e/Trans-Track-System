import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { TextInput } from '@/components/ui/text-input'
import { getFrontendRole, useAuth } from '@/contexts/auth-context'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import axios from 'axios'

interface StaffUser {
  user_id: number | string
  username: string
  first_name: string
  last_name: string
  role: 'GATE_CLERK' | 'EXECUTIVE' | 'ADMIN'
}

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
const roles = [
  { value: 'ADMIN', label: 'Admin (Operations & System)' },
  { value: 'EXECUTIVE', label: 'Executive (Read-only)' },
]
const roleNames: Record<StaffUser['role'], string> = {
  GATE_CLERK: 'Admin (Legacy Clerk)',
  EXECUTIVE: 'Executive',
  ADMIN: 'Admin',
}

export function UsersPage() {
  const { token } = useAuth()
  const [users, setUsers] = useState<StaffUser[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [form, setForm] = useState({ username: '', password: '', first_name: '', last_name: '', role: 'ADMIN' })

  const loadUsers = useCallback(async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/users`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      setUsers(Array.isArray(response.data?.data) ? response.data.data : [])
    } catch {
      setLoadError('Could not load staff accounts. Try again.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void loadUsers()
  }, [loadUsers])

  const visibleUsers = useMemo(
    () => roleFilter === 'ALL' ? users : users.filter((user) => getFrontendRole(user.role) === roleFilter),
    [roleFilter, users]
  )

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    setNotice('')
    try {
      await axios.post(`${API_BASE_URL}/auth/register`, {
        username: form.username.trim(),
        password: form.password,
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        role: form.role,
      }, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      setNotice('Account created. The staff list has been refreshed.')
      setShowForm(false)
      setForm({ username: '', password: '', first_name: '', last_name: '', role: 'ADMIN' })
      setLoading(true)
      setLoadError('')
      await loadUsers()
    } catch (error) {
      setFormError(axios.isAxiosError(error) ? error.response?.data?.error || 'Could not create the account. Check the details and try again.' : 'Could not create the account. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppPage>
      <header className="mb-6">
        <p className="text-sm font-semibold text-navy">ADMINISTRATION</p>
        <h2 className="mt-1 text-h1">Staff accounts</h2>
        <p className="mt-2 text-sm text-slate">Create staff accounts and review their assigned roles.</p>
      </header>

      {notice && <p className="mb-4 rounded-lg border border-success-bg/40 bg-success-bg/10 p-3 text-sm text-success-text" role="status">{notice}</p>}
      {formError && <p className="mb-4 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">{formError}</p>}

      <section className="card-base p-5 sm:p-6" aria-label="Staff accounts">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <CardHeader icon="UserCircle" title="Current staff" className="px-0 pt-0" />
          <div className="flex flex-wrap items-center gap-3">
            <Select
              label="Filter by role"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              options={[{ value: 'ALL', label: 'All roles' }, ...roles]}
              className="min-w-[170px]"
            />
            <Button type="button" size="sm" onClick={() => { setShowForm((open) => !open); setFormError(''); setNotice('') }}>
              {showForm ? 'Cancel' : 'Add staff'}
            </Button>
          </div>
        </div>

        {showForm && (
          <form onSubmit={submit} className="mb-6 rounded-xl bg-page/70 p-4 sm:p-5" aria-label="Create staff account">
            <h3 className="mb-4 text-h3">Create staff account</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <TextInput label="Username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} required autoComplete="username" maxLength={50} />
              <TextInput label="Password" type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required autoComplete="new-password" />
              <TextInput label="First name" value={form.first_name} onChange={(event) => setForm({ ...form, first_name: event.target.value })} required maxLength={100} />
              <TextInput label="Last name" value={form.last_name} onChange={(event) => setForm({ ...form, last_name: event.target.value })} required maxLength={100} />
              <Select label="Role" options={roles} value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} required />
            </div>
            <div className="mt-5 flex justify-end">
              <Button type="submit" loading={saving} disabled={saving}>Create account</Button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="h-44 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading staff accounts" />
        ) : loadError ? (
          <div className="rounded-lg border border-error/30 bg-error/5 p-4" role="alert">
            <p className="text-sm text-textPrimary">{loadError}</p>
            <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => { setLoading(true); setLoadError(''); void loadUsers() }}>Retry</Button>
          </div>
        ) : visibleUsers.length === 0 ? (
          <div className="rounded-lg bg-page p-5 text-sm text-slate" role="status">
            {users.length === 0 ? 'No staff accounts yet. Add an account to grant staff access.' : 'No accounts match this role filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto" role="region" aria-label="Staff accounts table" tabIndex={0}>
            <table className="responsive-table w-full text-left text-sm md:min-w-[560px]">
              <thead><tr className="border-b border-gold-line text-slate"><th scope="col" className="px-3 py-3">Username</th><th scope="col" className="px-3 py-3">Name</th><th scope="col" className="px-3 py-3">Role</th></tr></thead>
              <tbody>{visibleUsers.map((staff) => (
                <tr key={staff.user_id} className="border-b border-gray-100 last:border-0">
                  <td data-label="Username" className="px-3 py-4 font-medium text-heading">{staff.username}</td>
                  <td data-label="Name" className="px-3 py-4 text-textPrimary">{staff.first_name} {staff.last_name}</td>
                  <td data-label="Role" className="px-3 py-4"><span className="inline-flex rounded-full bg-page px-3 py-1 text-xs font-semibold text-heading">{roleNames[staff.role]}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </AppPage>
  )
}
