import { AppPage } from '@/layouts/app-page'
import { StatCard } from '@/components/molecules/stat-card'
import { CardHeader } from '@/components/molecules/card-header'
import { useState, useEffect } from 'react'
import axios from 'axios'

interface ExecutiveSummary {
  voyage_number: string
  vessel_name: string
  total_bookings: number
  total_revenue: number
  total_deck_usage: number
  voyage_status: string
}

export function DashboardPage() {
  const [showAllReports, setShowAllReports] = useState(false)
  const [data, setData] = useState<ExecutiveSummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchMetrics = async () => {
      try {
        const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
        const res = await axios.get(`${API_BASE_URL}/executive/summary`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
        })
        setData(res.data.data)
      } catch (err) {
        console.error('Failed to fetch dashboard metrics:', err)
      } finally {
        setLoading(false)
      }
    }
    fetchMetrics()
  }, [])

  // Calculate top-level stats from real voyage data
  const totalBookings = data.reduce((acc, v) => acc + Number(v.total_bookings), 0)
  const totalRevenue = data.reduce((acc, v) => acc + Number(v.total_revenue), 0)

  const stats = [
    { icon: 'Truck', label: 'Total Shipments', value: totalBookings },
    { icon: 'DollarSign', label: 'Total Revenue', value: `PHP ${totalRevenue.toLocaleString()}` },
    { icon: 'Ship', label: 'Active Voyages', value: data.length },
    { icon: 'Package', label: 'Capacity Used', value: `${data.reduce((acc, v) => acc + Number(v.total_deck_usage), 0).toFixed(0)} sqft` },
  ]

  return (
    <AppPage>
      {/* Top KPI Card Section */}
      <div className="card-base p-6 mb-6">
        <CardHeader icon="TrendingUp" title="Live Operations Command" className="px-0 pt-0 pb-6" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat, index) => (
            <StatCard key={index} icon={stat.icon} label={stat.label} value={stat.value} className="bg-page border-none" />
          ))}
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Voyage Metrics */}
        <div className="lg:col-span-12 card-base p-6">
          <CardHeader icon="Ship" title="Active Voyages" className="px-0 pt-0 pb-6" />
          <div className="border border-white/10 rounded-lg overflow-hidden">
             <table className="w-full text-left text-sm text-white/80">
                <thead className="bg-white/5 uppercase">
                  <tr>
                    <th className="p-4">Voyage</th>
                    <th className="p-4">Vessel</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Remaining Sqft</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? <tr><td colSpan={4} className="p-4 text-center">Loading...</td></tr> : data.map((v) => (
                    <tr key={v.voyage_number} className="border-t border-white/10">
                      <td className="p-4">{v.voyage_number}</td>
                      <td className="p-4">{v.vessel_name}</td>
                      <td className="p-4">{v.voyage_status}</td>
                      <td className="p-4">{Number(v.total_deck_usage).toFixed(2)}</td>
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