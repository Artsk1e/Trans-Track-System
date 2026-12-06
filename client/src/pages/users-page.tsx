import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { TextInput } from '@/components/ui/text-input'
import { Select } from '@/components/ui/select'
import { useState, useEffect } from 'react'
import axios from 'axios'

interface User {
  user_id: string
  username: string
  first_name: string
  last_name: string
  role: 'GATE_CLERK' | 'EXECUTIVE' | 'ADMIN'
}

export function UsersPage() {
  const [showAddForm, setShowAddForm] = useState(false)
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)

  const fetchUsers = async () => {
    try {
      const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
      const res = await axios.get(`${API_BASE_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
      })
      setUsers(res.data.data)
    } catch (err) {
      console.error('Failed to fetch users:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  return (
    <AppPage>
      <div className="card-base p-6">
        <div className="flex justify-between items-center mb-6">
          <CardHeader icon="Users" title="User Management" className="p-0" />
          <Button variant="primary" size="sm" onClick={() => setShowAddForm(!showAddForm)}>
            {showAddForm ? 'Cancel' : 'Add New Staff'}
          </Button>
        </div>

        {showAddForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const formData = new FormData(e.currentTarget)
              const data = Object.fromEntries(formData.entries())
              const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
              try {
                await axios.post(`${API_BASE_URL}/auth/register`, data, {
                  headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
                })
                alert('User registered successfully')
                setShowAddForm(false)
                fetchUsers()
              } catch (err: any) {
                alert(err.response?.data?.error || 'Registration failed')
              }
            }}
            className="p-6 bg-white/5 rounded-lg border border-white/10 mb-8 grid grid-cols-2 gap-4"
          >
            <h3 className="col-span-2 text-white font-semibold mb-2">Register New Staff</h3>
            <TextInput name="username" label="Username" placeholder="e.g. jdelacruz" required />
            <TextInput name="password" label="Password" type="password" placeholder="••••••••" required />
            <TextInput name="first_name" label="First Name" placeholder="Juan" required />
            <TextInput name="last_name" label="Last Name" placeholder="Dela Cruz" required />
            <Select
              name="role"
              label="Role"
              options={[
                { label: 'Gate Clerk', value: 'GATE_CLERK' },
                { label: 'Executive', value: 'EXECUTIVE' },
                { label: 'Admin', value: 'ADMIN' }
              ]}
              placeholder="Select Role"
              required
            />
            <div className="col-span-2 flex justify-end mt-4">
              <Button type="submit" variant="primary">Register User</Button>
            </div>
          </form>
        )}

        <div className="border border-white/10 rounded-lg">
          <table className="w-full text-left text-sm text-white/80">
            <thead className="bg-white/5 uppercase">
              <tr>
                <th className="p-4">Username</th>
                <th className="p-4">Full Name</th>
                <th className="p-4">Role</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={3} className="p-4 text-center">Loading...</td></tr>
              ) : users.map(user => (
                <tr key={user.user_id} className="border-t border-white/10">
                  <td className="p-4">{user.username}</td>
                  <td className="p-4">{user.first_name} {user.last_name}</td>
                  <td className="p-4">
                    <span className={`px-2 py-1 rounded-full text-xs ${
                      user.role === 'ADMIN' ? 'bg-brandYellow/20 text-brandYellow' : 
                      user.role === 'EXECUTIVE' ? 'bg-blue-500/20 text-blue-400' : 
                      'bg-green-500/20 text-green-400'
                    }`}>
                      {user.role}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppPage>
  )
}
