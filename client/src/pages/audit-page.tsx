import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { useState, useEffect } from 'react'
import axios from 'axios'

interface AuditLog {
  audit_id: number
  table_name: string
  operation: string
  record_id: string
  operator: string
  changed_at: string
}

export function AuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('')

  const fetchLogs = async () => {
    try {
      const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
      const url = filter ? `${API_BASE_URL}/admin/audit-logs?table=${filter}` : `${API_BASE_URL}/admin/audit-logs`
      const res = await axios.get(url, {
        headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
      })
      setLogs(res.data.data)
    } catch (err) {
      console.error('Failed to fetch logs:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchLogs()
  }, [filter])

  return (
    <AppPage>
      <div className="card-base p-6">
        <div className="flex justify-between items-center mb-6">
          <CardHeader icon="Shield" title="Audit Logs" className="p-0" />
          <select 
            className="bg-white/5 border border-white/10 rounded-md p-2 text-sm text-white"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All Tables</option>
            <option value="waybills">Waybills</option>
            <option value="voyages">Voyages</option>
            <option value="users">Users</option>
          </select>
        </div>

        <div className="border border-white/10 rounded-lg overflow-hidden">
          <table className="w-full text-left text-sm text-white/80">
            <thead className="bg-white/5 uppercase">
              <tr>
                <th className="p-4">Time</th>
                <th className="p-4">Table</th>
                <th className="p-4">Action</th>
                <th className="p-4">Record ID</th>
                <th className="p-4">Operator</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} className="p-4 text-center">Loading logs...</td></tr>
              ) : logs.map(log => (
                <tr key={log.audit_id} className="border-t border-white/10 hover:bg-white/5">
                  <td className="p-4 font-mono">{new Date(log.changed_at).toLocaleString()}</td>
                  <td className="p-4 font-semibold">{log.table_name}</td>
                  <td className="p-4">{log.operation}</td>
                  <td className="p-4">{log.record_id}</td>
                  <td className="p-4">{log.operator || 'SYSTEM'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppPage>
  )
}
