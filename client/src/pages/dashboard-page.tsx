import { AppPage } from '@/layouts/app-page'
import { StatCard } from '@/components/molecules/stat-card'
import { DonutChart } from '@/components/organisms/donut-chart'
import { ReportHistoryTable } from '@/components/organisms/report-history-table'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { downloadTextFile } from '@/lib/waybill-utils'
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
        setData(res.data)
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
        {/* Donut Chart Card */}
        <div className="lg:col-span-5 card-base p-6">
          <CardHeader icon="Clock" title="Shipment Status" className="px-0 pt-0 pb-6" />
          <DonutChart data={mockDonutData} total={mockTotal} size={200} />
        </div>

        {/* Report History Card */}
        <div className="lg:col-span-7 card-base p-6">
          <CardHeader
            icon="FileText"
            title="Shipment Status History"
            className="px-0 pt-0 pb-6"
            action={
              <Button variant="ghost" size="sm" className="text-navy font-semibold hover:underline" onClick={() => setShowAllReports((value) => !value)}>
                {showAllReports ? 'Show less' : 'View all'}
                <Icon name="ChevronRight" size="sm" className="ml-1" aria-hidden="true" />
              </Button>
            }
          />
          <ReportHistoryTable
            reports={showAllReports ? mockReports : mockReports.slice(0, 3)}
            loading={false}
            onDownload={handleDownload}
          />
        </div>
      </div>
    </AppPage>
  )
}