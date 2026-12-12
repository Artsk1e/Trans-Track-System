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
// Per-vessel photos are not available yet; reuse the shared ship backdrop.
const VESSEL_IMAGE = '/assets/icons/boatbg1.png'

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

const LOCKED_VOYAGE_STATUSES = ['DEPARTED', 'IN_TRANSIT', 'ARRIVED']
const VOYAGE_PRIORITY = ['BOARDING', 'SCHEDULED', 'DELAYED', 'DEPARTED', 'IN_TRANSIT', 'ARRIVED']
const VOYAGE_NEXT: Record<string, { code: string; label: string }> = {
  SCHEDULED: { code: 'BOARDING', label: 'Boarding' },
  DELAYED: { code: 'BOARDING', label: 'Boarding' },
  BOARDING: { code: 'DEPARTED', label: 'Departed' },
  DEPARTED: { code: 'ARRIVED', label: 'Arrived' },
  IN_TRANSIT: { code: 'ARRIVED', label: 'Arrived' },
}

function humanizeVoyageStatus(status: string): string {
  return status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (character) => character.toUpperCase())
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
  const [selectedWaybills, setSelectedWaybills] = useState<string[]>([])
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [allocRefreshKey, setAllocRefreshKey] = useState(0)
  const [voyageUpdating, setVoyageUpdating] = useState(false)
  const [voyageError, setVoyageError] = useState('')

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
  // Prefer the active voyage; fall back to the most recent departed/arrived one so the deck can still show a locked view.
  const selectedVoyage = voyages
    .filter((voyage) =>
      voyage.vessel_name === selectedVessel?.vessel_name &&
      VOYAGE_PRIORITY.includes(voyage.voyage_status)
    )
    .sort((a, b) =>
      VOYAGE_PRIORITY.indexOf(a.voyage_status) - VOYAGE_PRIORITY.indexOf(b.voyage_status) ||
      new Date(a.departure).getTime() - new Date(b.departure).getTime()
    )[0]
  const isVoyageLocked = selectedVoyage ? LOCKED_VOYAGE_STATUSES.includes(selectedVoyage.voyage_status) : false
  const nextVoyageStatus = selectedVoyage ? VOYAGE_NEXT[selectedVoyage.voyage_status] : undefined

  useEffect(() => {
    const controller = new AbortController()
    const loadAllocations = async () => {
      setSelectedWaybills([])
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
          status: waybill.status,
        })))
      } catch {
        if (!controller.signal.aborted) setAllocations([])
      } finally {
        if (!controller.signal.aborted) setAllocLoading(false)
      }
    }
    void loadAllocations()
    return () => controller.abort()
  }, [allocRefreshKey, selectedVoyage, token])

  const isLoadable = (status?: string) =>
    !!status && !['Loaded', 'In Transit', 'Delivered'].includes(status)

  const handleLoadSelected = async () => {
    if (!selectedVoyage || !token || selectedWaybills.length === 0) return

    setActionLoading(true)
    setActionError('')
    setActionNotice('')
    try {
      const response = await axios.post<{ success: boolean; data?: { loaded_count: number } }>(
        `${API_BASE_URL}/operations/voyages/${selectedVoyage.voyage_id}/load`,
        { waybill_ids: selectedWaybills },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!response.data?.success) {
        throw new Error('The server did not confirm the loading action.')
      }

      const loadedCount = response.data.data?.loaded_count ?? selectedWaybills.length
      setActionNotice(`${loadedCount} waybill${loadedCount === 1 ? '' : 's'} marked as loaded.`)
      setSelectedWaybills([])
      setAllocRefreshKey((key) => key + 1)
    } catch (err) {
      setActionError(getApiErrorMessage(err))
    } finally {
      setActionLoading(false)
    }
  }

  const handleAdvanceVoyage = async () => {
    if (!selectedVoyage || !nextVoyageStatus || !token) return
    setVoyageUpdating(true)
    setVoyageError('')
    try {
      const response = await axios.patch<{ success: boolean }>(
        `${API_BASE_URL}/master/voyages/${selectedVoyage.voyage_id}`,
        { voyage_status: nextVoyageStatus.code },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!response.data?.success) {
        throw new Error('The server did not confirm the voyage status change.')
      }
      setVoyages((current) =>
        current.map((voyage) =>
          voyage.voyage_id === selectedVoyage.voyage_id
            ? { ...voyage, voyage_status: nextVoyageStatus.code }
            : voyage
        )
      )
    } catch (err) {
      setVoyageError(getApiErrorMessage(err))
    } finally {
      setVoyageUpdating(false)
    }
  }

  const totalSpace = Number(selectedVessel?.total_deck_sqft ?? 0)
  const remainingSpace = selectedVoyage ? Number(selectedVoyage.remaining_sqft) : totalSpace
  const usedSpace = Math.max(0, totalSpace - remainingSpace)
  const usedPercentage = totalSpace > 0 ? Math.round((usedSpace / totalSpace) * 100) : 0
  const isCritical = usedPercentage >= 90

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
            {isVoyageLocked && selectedVoyage && (
              <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm" role="status">
                <p className="font-semibold text-heading">Voyage in transit — deck allocation locked</p>
                <p className="mt-1 text-textMuted">
                  {selectedVoyage.voyage_number} has departed, so cargo can no longer be loaded. The manifest is read-only.
                </p>
              </div>
            )}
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
                  <>
                    <p className="mt-3 text-xs text-textMuted">
                      Voyage: <span className="font-semibold text-navy">{selectedVoyage.voyage_number}</span>
                      {' · '}{selectedVoyage.origin_port} to {selectedVoyage.destination_port}
                      {' · '}{formatDeparture(selectedVoyage.departure)}
                    </p>
                    <div className="mt-3 border-t border-gold-line pt-3">
                      <p className="text-xs text-textMuted">
                        Status: <span className="font-semibold text-navy">{humanizeVoyageStatus(selectedVoyage.voyage_status)}</span>
                      </p>
                      {nextVoyageStatus ? (
                        <Button
                          type="button"
                          size="sm"
                          className="mt-2"
                          onClick={() => void handleAdvanceVoyage()}
                          loading={voyageUpdating}
                          disabled={voyageUpdating}
                        >
                          Mark as {nextVoyageStatus.label}
                        </Button>
                      ) : (
                        <p className="mt-2 text-xs text-textMuted">Final status reached.</p>
                      )}
                      {voyageError && <p className="mt-2 text-xs text-error" role="alert">{voyageError}</p>}
                    </div>
                  </>
                )}
              </div>

              <div className="flex-1 card-base p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                <StatCard
                  icon="Box"
                  label="Remaining Deck Space"
                  value={loading ? '—' : selectedVoyage ? `${remainingSpace.toLocaleString()} sq.ft` : 'No active voyage'}
                  className={isCritical ? 'ring-2 ring-error/40' : undefined}
                />
                <StatCard
                  icon="Ship"
                  label="Total Deck Space"
                  value={loading ? '—' : `${totalSpace.toLocaleString()} sq.ft`}
                />
              </div>
            </div>

            {/* Capacity Progress Bar */}
            <div className="card-base p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="text-sm font-semibold text-slate uppercase tracking-wider">Deck Capacity</h3>
                <div className="flex items-center gap-2">
                  {isCritical && (
                    <span className="rounded-full bg-error/10 px-2 py-0.5 text-xs font-semibold text-error">
                      Capacity critical — {Math.max(0, 100 - usedPercentage)}% left
                    </span>
                  )}
                  <span className={`text-sm font-bold ${isCritical ? 'text-error' : 'text-navy'}`}>{usedPercentage}% Used</span>
                </div>
              </div>
              <div className="w-full h-3 bg-page rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ease-out rounded-full ${isCritical ? 'bg-error' : 'bg-brandYellow'}`}
                  style={{ width: `${Math.min(100, usedPercentage)}%` }}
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
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleLoadSelected()}
                      loading={actionLoading}
                      disabled={actionLoading || isVoyageLocked || selectedWaybills.length === 0}
                    >
                      Load selected ({selectedWaybills.length})
                    </Button>
                    <Button variant="ghost" size="sm" className="text-gold-link font-semibold" onClick={() => navigate('/waybills')}>
                      View all
                      <Icon name="ChevronRight" size="sm" className="ml-1" aria-hidden="true" />
                    </Button>
                  </div>
                }
              />
              {actionError && (
                <p className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
                  {actionError}
                </p>
              )}
              {actionNotice && (
                <p className="rounded-lg border border-success-bg bg-success-bg/20 p-3 text-sm text-success-text" role="status">
                  {actionNotice}
                </p>
              )}
              <AllocatedCargoTable
                allocations={allocations}
                loading={allocLoading}
                emptyMessage={selectedVoyage ? 'No cargo allocated to this voyage yet.' : 'Select a vessel with an upcoming voyage.'}
                onWaybillClick={(waybillNo) => navigate(`/waybills?search=${encodeURIComponent(waybillNo)}`)}
                selection={{
                  selected: selectedWaybills,
                  onToggle: (waybillNo) =>
                    setSelectedWaybills((current) =>
                      current.includes(waybillNo)
                        ? current.filter((id) => id !== waybillNo)
                        : [...current, waybillNo]
                    ),
                  isSelectable: (allocation) => !isVoyageLocked && isLoadable(allocation.status),
                }}
              />
            </div>
          </>
        )}
      </div>
    </AppPage>
  )
}
