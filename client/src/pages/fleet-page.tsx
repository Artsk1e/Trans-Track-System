import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { useState, useEffect } from 'react'
import axios from 'axios'

interface Vessel {
  vessel_id: string
  vessel_name: string
  vessel_type: string
  status: string
  capacity: number
}

interface Port {
  port_id: string
  port_code: string
  port_name: string
  city: string
}

export function FleetPage() {
  const [vessels, setVessels] = useState<Vessel[]>([])
  const [ports, setPorts] = useState<Port[]>([])
  const [loading, setLoading] = useState(true)

  const fetchData = async () => {
    try {
      const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
      const headers = { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
      const [vRes, pRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/master/vessels`, { headers }),
        axios.get(`${API_BASE_URL}/master/ports`, { headers })
      ])
      setVessels(vRes.data.data)
      setPorts(pRes.data.data)
    } catch (err) {
      console.error('Failed to fetch fleet data:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  return (
    <AppPage>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Vessels */}
        <div className="card-base p-6">
          <CardHeader icon="Ship" title="Vessels" className="p-0 mb-6" />
          <div className="border border-white/10 rounded-lg overflow-hidden">
            <table className="w-full text-left text-sm text-white/80">
              <thead className="bg-white/5 uppercase">
                <tr><th className="p-4">Name</th><th className="p-4">Type</th><th className="p-4">Status</th></tr>
              </thead>
              <tbody>
                {vessels.map(v => (
                  <tr key={v.vessel_id} className="border-t border-white/10">
                    <td className="p-4">{v.vessel_name}</td>
                    <td className="p-4">{v.vessel_type}</td>
                    <td className="p-4">{v.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Ports */}
        <div className="card-base p-6">
          <CardHeader icon="MapPin" title="Ports" className="p-0 mb-6" />
          <div className="border border-white/10 rounded-lg overflow-hidden">
            <table className="w-full text-left text-sm text-white/80">
              <thead className="bg-white/5 uppercase">
                <tr><th className="p-4">Code</th><th className="p-4">Name</th><th className="p-4">City</th></tr>
              </thead>
              <tbody>
                {ports.map(p => (
                  <tr key={p.port_id} className="border-t border-white/10">
                    <td className="p-4">{p.port_code}</td>
                    <td className="p-4">{p.port_name}</td>
                    <td className="p-4">{p.city}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppPage>
  )
}
