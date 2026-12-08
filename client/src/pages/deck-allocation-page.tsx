import { AppPage } from '@/layouts/app-page'
import { VesselSelect } from '@/components/molecules/vessel-select'
import { StatCard } from '@/components/molecules/stat-card'
import { DeckOverviewHero } from '@/components/organisms/deck-overview-hero'
import { AllocatedCargoTable, type AllocatedCargo } from '@/components/organisms/allocated-cargo-table'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/auth-context'
import axios from 'axios'
import { fetchVoyages, formatDeparture, type VoyageRow } from '@/lib/voyages'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
// Real vessel photos are not available yet; one placeholder until assets exist.
const VESSEL_IMAGE = 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=1600&h=400&fit=crop'

interface VesselRow {
  vessel_id: number
  vessel_name: string
  total_deck_sqft: number | string
  total_cabin_rooms: number | string
  is_active: boolean
}

// GET /api/operations/voyages/:id/waybills rows
interface VoyageWaybill {
  waybill_number: string
  client_name: string
  cargo_sqft: number | string
  status: string
}

function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ error?: string; message?: string }>(error)) {
    return error.response?.data?.error || error.response?.data?.message || error.message
  }
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

function voyageHeroStatus(voyageStatus: string): 'on-schedule' | 'delayed' | 'in-transit' {
  if (voyageStatus === 'DELAYED') return 'delayed'
  if (['DEPARTED', 'IN_TRANSIT', 'ARRIVED'].includes(voyageStatus)) return 'in-transit'
  return 'on-schedule'
}

export function DeckAllocationPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const [vessels, setVessels] = useState<VesselRow[]>([])
  const [voyages, setVoyages] = useState<VoyageRow[]>([])
  const [selectedVesselId, setSelectedVesselId] = useState('')
  const [allocations, setAllocations] = useState<AllocatedCargo[]>([])
  const [loading, setLoading] = useState(true)
  const [allocLoading, setAllocLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!token) {
      setError('Your session is missing. Please sign in again.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const config = { headers: { Authorization: `Bearer ${token}` } }
      const [vesselsRes, voyageRows] = await Promise.all([
        axios.get<{ data: VesselRow[] }>(`${API_BASE_URL}/master/vessels`, config),
        fetchVoyages(token),
      ])
      const vesselRows = vesselsRes.data?.data ?? []
      setVessels(vesselRows)
      setVoyages(voyageRows)
      // Keep the current selection when refreshing; otherwise default to the first vessel.
      setSelectedVesselId((current) =>
        vesselRows.some((vessel) => String(vessel.vessel_id) === current)
          ? current
          : String(vesselRows[0]?.vessel_id ?? '')
      )
    } catch (err) {
      setError(getApiErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  const selectedVessel = vessels.find((vessel) => String(vessel.vessel_id) === selectedVesselId)
  // Next active voyage for this vessel (the voyages API already orders by departure ascending).
  const selectedVoyage = voyages.find((voyage) =>
    voyage.vessel_name === selectedVessel?.vessel_name &&
    ['SCHEDULED', 'BOARDING', 'DELAYED'].includes(voyage.voyage_status)
  )

  useEffect(() => {
    const controller = new AbortController()
    const loadAllocations = async () => {
      if (!selectedVoyage || !token) {
        setAllocations([])
        return
      }
      setAllocLoading(true)
      try {
        const response = await axios.get<{ data: VoyageWaybill[] }>(
          `${API_BASE_URL}/operations/voyages/${selectedVoyage.voyage_id}/waybills`,
          { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
        )
        setAllocations((response.data?.data ?? []).map((waybill) => ({
          waybillNo: waybill.waybill_number,
          clientName: waybill.client_name,
          spaceUsedSqft: Number(waybill.cargo_sqft) || 0,
        })))
      } catch {
        if (!controller.signal.aborted) setAllocations([])
      } finally {
        if (!controller.signal.aborted) setAllocLoading(false)
      }
    }
    void loadAllocations()
    return () => controller.abort()
  }, [selectedVoyage, token])

  const totalSpace = Number(selectedVessel?.total_deck_sqft ?? 0)
  const remainingSpace = selectedVoyage ? Number(selectedVoyage.remaining_sqft) : totalSpace
  const usedSpace = Math.max(0, totalSpace - remainingSpace)
  const usedPercentage = totalSpace > 0 ? Math.round((usedSpace / totalSpace) * 100) : 0

  return (
    <AppPage>
      <div className="space-y-4">
        {error && (
          <div className="rounded-xl border border-error/30 bg-error/5 p-5" role="alert">
            <p className="text-sm text-textPrimary">{error}</p>
            <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => void load()}>Retry</Button>
          </div>
        )}

        {!error && (
          <>
            {/* Top Row: Vessel Select + Summary Stats */}
            <div className="flex flex-col lg:flex-row gap-4">
              <div className="card-base p-6 lg:w-[280px] flex flex-col justify-center">
                <VesselSelect
                  value={selectedVesselId}
                  onChange={setSelectedVesselId}
                  options={vessels
                    .filter((vessel) => vessel.is_active)
                    .map((vessel) => ({ value: String(vessel.vessel_id), label: vessel.vessel_name }))}
                  disabled={loading || allocLoading}
                  className="w-full"
                />
                {selectedVoyage && (
                  <p className="mt-3 text-xs text-textMuted">
                    Next voyage: <span className="font-semibold text-navy">{selectedVoyage.voyage_number}</span>
                    {' · '}{selectedVoyage.origin_port} to {selectedVoyage.destination_port}
                    {' · '}{formatDeparture(selectedVoyage.departure)}
                  </p>
                )}
              </div>

              <div className="flex-1 card-base p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                <StatCard
                  icon="Ship"
                  label="Total Deck Space"
                  value={loading ? '—' : `${totalSpace.toLocaleString()} sq.ft`}
                />
                <StatCard
                  icon="Box"
                  label="Remaining Space"
                  value={loading ? '—' : selectedVoyage ? `${remainingSpace.toLocaleString()} sq.ft` : 'No active voyage'}
                />
              </div>
            </div>

            {/* Capacity Progress Bar */}
            <div className="card-base p-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-slate uppercase tracking-wider">Deck Capacity</h3>
                <span className="text-sm font-bold text-navy">{usedPercentage}% Used</span>
              </div>
              <div className="w-full h-3 bg-page rounded-full overflow-hidden">
                <div
                  className="h-full bg-brandYellow transition-all duration-500 ease-out rounded-full"
                  style={{ width: `${usedPercentage}%` }}
                />
              </div>
              <div className="flex justify-between mt-2 text-xs text-textMuted">
                <span>0 sq.ft</span>
                <span>{usedSpace.toLocaleString()} sq.ft used</span>
                <span>{totalSpace.toLocaleString()} sq.ft total</span>
              </div>
            </div>

            {/* Deck Overview */}
            <div className="space-y-2">
              <CardHeader icon="Ship" title="DECK OVERVIEW" className="px-0 py-2" />
              {selectedVessel && (
                <DeckOverviewHero
                  vesselName={selectedVessel.vessel_name}
                  imageUrl={VESSEL_IMAGE}
                  status={selectedVoyage ? voyageHeroStatus(selectedVoyage.voyage_status) : 'on-schedule'}
                />
              )}
              {selectedVessel && !selectedVoyage && (
                <p className="rounded-lg bg-page p-4 text-sm text-slate" role="note">
                  No upcoming voyage is scheduled for this vessel yet.
                </p>
              )}
            </div>

            {/* Allocated Cargo */}
            <div className="space-y-2">
              <CardHeader
                icon="Truck"
                title="ALLOCATED CARGO"
                className="px-0 py-2"
                action={
                  <Button variant="ghost" size="sm" className="text-gold-link font-semibold" onClick={() => navigate('/waybills')}>
                    View all
                    <Icon name="ChevronRight" size="sm" className="ml-1" aria-hidden="true" />
                  </Button>
                }
              />
              <AllocatedCargoTable
                allocations={allocations}
                loading={allocLoading}
                emptyMessage={selectedVoyage ? 'No cargo allocated to this voyage yet.' : 'Select a vessel with an upcoming voyage.'}
                onWaybillClick={(waybillNo) => navigate(`/waybills?search=${encodeURIComponent(waybillNo)}`)}
                pagination={{
                  currentPage: 1,
                  totalPages: 1,
                  onPageChange: (page) => console.log('Page:', page),
                }}
              />
            </div>
          </>
        )}
      </div>
    </AppPage>
  )
}
