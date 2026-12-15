import { AppPage } from '@/layouts/app-page'
import { VesselSelect } from '@/components/molecules/vessel-select'
import { DeckOverviewHero } from '@/components/organisms/deck-overview-hero'
import { AllocatedCargoTable, type AllocatedCargo } from '@/components/organisms/allocated-cargo-table'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getFrontendRole, useAuth } from '@/contexts/auth-context'
import axios from 'axios'
import { api } from '@/lib/api'
import { fetchVoyages, formatDeparture, type VoyageRow } from '@/lib/voyages'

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
  payment_mode?: string
  payment_status?: string
  payment_status_code?: string
}

type VoyageStatus = 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'ARRIVED'

const VOYAGE_TRANSITIONS: Record<string, { next: VoyageStatus; label: string }> = {
  SCHEDULED: { next: 'BOARDING', label: 'Start boarding' },
  BOARDING: { next: 'DEPARTED', label: 'Mark departed' },
  DEPARTED: { next: 'ARRIVED', label: 'Mark arrived' },
}

function normalizeStatus(status: string): string {
  return status.trim().replace(/[\s-]+/g, '_').toUpperCase()
}

function formatStatus(status: string): string {
  return normalizeStatus(status)
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

function statusBadgeVariant(status: string): 'success' | 'warning' | 'info' | 'default' {
  switch (normalizeStatus(status)) {
    case 'SCHEDULED':
    case 'ARRIVED':
      return 'success'
    case 'BOARDING':
    case 'DELAYED':
      return 'warning'
    case 'DEPARTED':
    case 'IN_TRANSIT':
      return 'info'
    default:
      return 'default'
  }
}

function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ error?: string; message?: string }>(error)) {
    return error.response?.data?.error || error.response?.data?.message || error.message
  }
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

function voyageHeroStatus(voyageStatus: string): 'on-schedule' | 'boarding' | 'delayed' | 'in-transit' | 'arrived' {
  const status = normalizeStatus(voyageStatus)
  if (status === 'BOARDING') return 'boarding'
  if (status === 'DELAYED') return 'delayed'
  if (status === 'ARRIVED') return 'arrived'
  if (['DEPARTED', 'IN_TRANSIT'].includes(status)) return 'in-transit'
  return 'on-schedule'
}

export function DeckAllocationPage() {
  const navigate = useNavigate()
  const { token, user } = useAuth()
  const [vessels, setVessels] = useState<VesselRow[]>([])
  const [voyages, setVoyages] = useState<VoyageRow[]>([])
  const [selectedVesselId, setSelectedVesselId] = useState('')
  const [selectedVoyageId, setSelectedVoyageId] = useState('')
  const [allocations, setAllocations] = useState<AllocatedCargo[]>([])
  const [loading, setLoading] = useState(true)
  const [allocLoading, setAllocLoading] = useState(false)
  const [allocError, setAllocError] = useState('')
  const [error, setError] = useState('')
  const [selectedWaybills, setSelectedWaybills] = useState<string[]>([])
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [statusUpdateLoading, setStatusUpdateLoading] = useState(false)
  const [confirmCancelVoyage, setConfirmCancelVoyage] = useState(false)
  const [statusUpdateError, setStatusUpdateError] = useState('')
  const [statusUpdateNotice, setStatusUpdateNotice] = useState('')
  const [allocRefreshKey, setAllocRefreshKey] = useState(0)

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
        api.get<{ data: VesselRow[] }>('/master/vessels', config),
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
  const vesselVoyages = voyages.filter((voyage) => voyage.vessel_name === selectedVessel?.vessel_name)
  const defaultVoyage =
    vesselVoyages.find((voyage) =>
      ['SCHEDULED', 'BOARDING', 'DELAYED'].includes(normalizeStatus(voyage.voyage_status))
    ) ??
    [...vesselVoyages].reverse().find((voyage) =>
      ['DEPARTED', 'IN_TRANSIT', 'ARRIVED'].includes(normalizeStatus(voyage.voyage_status))
    )
  const selectedVoyage =
    vesselVoyages.find((voyage) => String(voyage.voyage_id) === selectedVoyageId) ?? defaultVoyage
  const selectedVoyageStatus = selectedVoyage ? normalizeStatus(selectedVoyage.voyage_status) : ''
  const voyageAllowsLoading = selectedVoyageStatus === 'BOARDING'
  const voyageAwaitingBoarding = selectedVoyageStatus === 'SCHEDULED'
  const voyageIsLocked = Boolean(selectedVoyage && !['SCHEDULED', 'BOARDING'].includes(selectedVoyageStatus))
  const canManageVoyage = user ? getFrontendRole(user.role) === 'ADMIN' : false
  const nextVoyageTransition = VOYAGE_TRANSITIONS[selectedVoyageStatus]
  const canCancelVoyage = ['SCHEDULED', 'BOARDING'].includes(selectedVoyageStatus)

  useEffect(() => {
    const controller = new AbortController()
    const loadAllocations = async () => {
      setSelectedWaybills([])
      if (!selectedVoyage || !token) {
        setAllocations([])
        setAllocError('')
        setAllocLoading(false)
        return
      }
      setAllocLoading(true)
      setAllocError('')
      try {
        const response = await api.get<{ data: VoyageWaybill[] }>(
          `/operations/voyages/${selectedVoyage.voyage_id}/waybills`,
          { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
        )
        setAllocations((response.data?.data ?? []).map((waybill) => ({
          waybillNo: waybill.waybill_number,
          clientName: waybill.client_name,
          spaceUsedSqft: Number(waybill.cargo_sqft) || 0,
          status: waybill.status,
          paymentMode: waybill.payment_mode,
          paymentStatus: waybill.payment_status,
          paymentStatusCode: waybill.payment_status_code,
        })))
      } catch (err) {
        if (!controller.signal.aborted) {
          setAllocations([])
          setAllocError(getApiErrorMessage(err))
        }
      } finally {
        if (!controller.signal.aborted) setAllocLoading(false)
      }
    }
    void loadAllocations()
    return () => controller.abort()
  }, [allocRefreshKey, selectedVoyage, token])

  const isPrepaidUnpaid = (allocation: AllocatedCargo) =>
    allocation.paymentMode === 'PREPAID' && allocation.paymentStatusCode !== 'PAID'

  const isLoadable = (allocation: AllocatedCargo) =>
    voyageAllowsLoading &&
    !!allocation.status &&
    !['LOADED', 'IN_TRANSIT', 'DELIVERED'].includes(normalizeStatus(allocation.status)) &&
    !isPrepaidUnpaid(allocation)

  const hasBlockedPrepaid = allocations.some(
    (allocation) =>
      voyageAllowsLoading &&
      !!allocation.status &&
      !['LOADED', 'IN_TRANSIT', 'DELIVERED'].includes(normalizeStatus(allocation.status)) &&
      isPrepaidUnpaid(allocation)
  )

  const handleUpdateVoyageStatus = async (targetStatus: string) => {
    if (!selectedVoyage || !token) return

    setStatusUpdateLoading(true)
    setStatusUpdateError('')
    setStatusUpdateNotice('')
    try {
      const response = await api.patch<{
        success: boolean
        data?: { voyage_status?: string }
      }>(
        `/master/voyages/${selectedVoyage.voyage_id}`,
        { voyage_status: targetStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      const updatedStatus = response.data?.data?.voyage_status
      if (!response.data?.success || !updatedStatus || normalizeStatus(updatedStatus) !== targetStatus) {
        throw new Error('The server did not confirm the voyage status update.')
      }

      setVoyages((current) => current.map((voyage) =>
        voyage.voyage_id === selectedVoyage.voyage_id
          ? { ...voyage, voyage_status: updatedStatus }
          : voyage
      ))
      setSelectedWaybills([])
      setConfirmCancelVoyage(false)
      setStatusUpdateNotice(`${selectedVoyage.voyage_number} is now ${formatStatus(updatedStatus)}.`)
      setAllocRefreshKey((key) => key + 1)
    } catch (err) {
      setStatusUpdateError(getApiErrorMessage(err))
    } finally {
      setStatusUpdateLoading(false)
    }
  }

  const handleLoadSelected = async () => {
    if (!selectedVoyage || !voyageAllowsLoading || !canManageVoyage || !token || selectedWaybills.length === 0) return

    setActionLoading(true)
    setActionError('')
    setActionNotice('')
    try {
      const response = await api.post<{ success: boolean; data?: { loaded_count: number } }>(
        `/operations/voyages/${selectedVoyage.voyage_id}/load`,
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

  const totalSpace = Math.max(0, Number(selectedVessel?.total_deck_sqft ?? 0) || 0)
  const reportedRemainingSpace = Number(selectedVoyage?.remaining_sqft ?? 0)
  const remainingSpace = selectedVoyage && Number.isFinite(reportedRemainingSpace)
    ? Math.max(0, Math.min(totalSpace, reportedRemainingSpace))
    : 0
  const usedSpace = selectedVoyage
    ? Math.max(0, Math.min(totalSpace, totalSpace - remainingSpace))
    : 0
  const usedPercentage = selectedVoyage && totalSpace > 0
    ? Math.round((usedSpace / totalSpace) * 100)
    : 0
  const capacityAlert = Boolean(selectedVoyage && voyageAllowsLoading && usedPercentage > 90)
  const capacityCritical = usedPercentage >= 100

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
            {voyageIsLocked && selectedVoyage && (
              <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm" role="status">
                <p className="font-semibold text-heading">
                  {selectedVoyageStatus === 'CANCELLED'
                    ? 'Voyage cancelled — deck allocation locked'
                    : selectedVoyageStatus === 'ARRIVED'
                      ? 'Voyage arrived — deck allocation locked'
                      : 'Voyage in transit — deck allocation locked'}
                </p>
                <p className="mt-1 text-textMuted">
                  {selectedVoyageStatus === 'CANCELLED'
                    ? `${selectedVoyage.voyage_number} has been cancelled. Reschedule it in Fleet Registry if needed.`
                    : selectedVoyageStatus === 'ARRIVED'
                      ? `${selectedVoyage.voyage_number} has arrived. The manifest is now read-only.`
                      : `${selectedVoyage.voyage_number} has departed, so cargo can no longer be loaded. The manifest is read-only.`}
                </p>
              </div>
            )}
            {/* Top Row: Vessel Select + Summary Stats */}
            <div className="flex flex-col lg:flex-row gap-4">
              <div className="card-base p-6 lg:w-[280px] flex flex-col justify-center">
                <VesselSelect
                  value={selectedVesselId}
                  onChange={(vesselId) => {
                    setSelectedVesselId(vesselId)
                    setSelectedVoyageId('')
                    setConfirmCancelVoyage(false)
                    setStatusUpdateError('')
                    setStatusUpdateNotice('')
                  }}
                  options={vessels
                    .filter((vessel) => vessel.is_active)
                    .map((vessel) => ({ value: String(vessel.vessel_id), label: vessel.vessel_name }))}
                  disabled={loading || allocLoading}
                  className="w-full"
                />
                {vesselVoyages.length > 1 && (
                  <div className="mt-3">
                    <Select
                      label="Select Voyage"
                      id="deck-voyage-select"
                      value={selectedVoyage ? String(selectedVoyage.voyage_id) : ''}
                      onChange={(event) => {
                        setSelectedVoyageId(event.target.value)
                        setConfirmCancelVoyage(false)
                        setStatusUpdateError('')
                        setStatusUpdateNotice('')
                      }}
                      options={vesselVoyages.map((voyage) => ({
                        value: String(voyage.voyage_id),
                        label: `${voyage.voyage_number} (${formatStatus(normalizeStatus(voyage.voyage_status))})`,
                      }))}
                      disabled={loading || allocLoading}
                    />
                  </div>
                )}
                {selectedVoyage && (
                  <p className="mt-3 text-xs text-textMuted">
                    {voyageAllowsLoading ? 'Next voyage: ' : 'Voyage: '}
                    <span className="font-semibold text-navy">{selectedVoyage.voyage_number}</span>
                    {' · '}{selectedVoyage.origin_port} to {selectedVoyage.destination_port}
                    {' · '}{formatDeparture(selectedVoyage.departure)}
                  </p>
                )}
              </div>

              <div className="flex-1 card-base p-5 sm:p-6">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="min-w-0 rounded-xl border border-success-bg/30 bg-success-bg/10 p-4 sm:p-5">
                    <p className="text-sm font-semibold text-slate">Remaining Deck Space</p>
                    <p className="mt-2 text-3xl font-bold leading-tight text-navy sm:text-4xl" aria-live="polite">
                      {loading ? '—' : selectedVoyage ? `${remainingSpace.toLocaleString('en-PH')} sq.ft` : 'No active voyage'}
                    </p>
                    <p className="mt-2 text-sm text-textMuted">
                      {selectedVoyage
                        ? voyageIsLocked
                          ? 'Loading is locked for this voyage.'
                          : 'Available for this voyage.'
                        : 'Schedule a voyage to make deck space available.'}
                    </p>
                  </div>

                  <div className="min-w-0 rounded-xl bg-page p-4 sm:p-5">
                    <p className="text-sm font-semibold text-slate">Deck Utilization</p>
                    <p className="mt-2 text-2xl font-bold text-heading">
                      {loading || !selectedVoyage ? '—' : `${usedPercentage}% Used`}
                    </p>
                    <p className="mt-1 text-sm text-textMuted">
                      {selectedVoyage
                        ? `${usedSpace.toLocaleString('en-PH')} / ${totalSpace.toLocaleString('en-PH')} sq.ft used`
                        : `Total vessel capacity: ${totalSpace.toLocaleString('en-PH')} sq.ft`}
                    </p>
                  </div>
                </div>

                <div className="mt-5">
                  <div
                    className="h-3 w-full overflow-hidden rounded-full bg-page"
                    role="progressbar"
                    aria-label="Deck space utilization"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={selectedVoyage ? usedPercentage : 0}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-500 ease-out ${capacityAlert ? capacityCritical ? 'bg-error' : 'bg-warning' : 'bg-brandYellow'}`}
                      style={{ width: `${selectedVoyage ? usedPercentage : 0}%` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-textMuted">
                    <span>{usedSpace.toLocaleString('en-PH')} sq.ft used</span>
                    <span>{totalSpace.toLocaleString('en-PH')} sq.ft total</span>
                    {capacityAlert && (
                      <StatusBadge
                        variant={capacityCritical ? 'default' : 'warning'}
                        className={capacityCritical ? 'bg-error text-white' : ''}
                      >
                        Capacity Critical
                      </StatusBadge>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {selectedVoyage && (
              <div className="card-base flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate">Voyage lifecycle</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <StatusBadge variant={statusBadgeVariant(selectedVoyageStatus)}>
                      {formatStatus(selectedVoyageStatus)}
                    </StatusBadge>
                    <span className="text-sm text-textMuted">
                      {selectedVoyage.voyage_number}: {selectedVoyage.origin_port} to {selectedVoyage.destination_port}
                    </span>
                  </div>
                </div>
                {canManageVoyage && (nextVoyageTransition || canCancelVoyage) && (
                  <div className="flex flex-wrap items-center gap-3">
                    {nextVoyageTransition && !confirmCancelVoyage && (
                      <Button
                        type="button"
                        loading={statusUpdateLoading}
                        disabled={statusUpdateLoading}
                        onClick={() => void handleUpdateVoyageStatus(nextVoyageTransition.next)}
                      >
                        {nextVoyageTransition.label}
                      </Button>
                    )}
                    {canCancelVoyage && !confirmCancelVoyage && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={statusUpdateLoading}
                        aria-label={`Cancel voyage ${selectedVoyage.voyage_number}`}
                        className="border-error/40 text-error hover:border-error hover:bg-error/10"
                        onClick={() => setConfirmCancelVoyage(true)}
                      >
                        Cancel Voyage
                      </Button>
                    )}
                    {canCancelVoyage && confirmCancelVoyage && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-error/30 bg-error/5 px-3 py-2" role="alert">
                        <span className="text-xs font-medium text-error">Cancel {selectedVoyage.voyage_number}?</span>
                        <Button
                          type="button"
                          size="sm"
                          loading={statusUpdateLoading}
                          disabled={statusUpdateLoading}
                          className="bg-error text-white hover:bg-error/90"
                          onClick={() => void handleUpdateVoyageStatus('CANCELLED')}
                        >
                          Confirm Cancel
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={statusUpdateLoading}
                          onClick={() => setConfirmCancelVoyage(false)}
                        >
                          Keep Voyage
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {statusUpdateError && (
              <div className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
                {statusUpdateError}
              </div>
            )}
            {statusUpdateNotice && (
              <p className="rounded-lg border border-success-bg bg-success-bg/20 p-3 text-sm text-success-text" role="status">
                {statusUpdateNotice}
              </p>
            )}

            {voyageAwaitingBoarding && selectedVoyage && (
              <p className="rounded-lg border border-info/30 bg-info/5 p-3.5 text-sm text-heading" role="status">
                <strong>{selectedVoyage.voyage_number}</strong> is still Scheduled. Click <strong>Start Boarding</strong> above before loading cargo onto the vessel.
              </p>
            )}

            {voyageIsLocked && (
              <p className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-heading" role="status">
                {selectedVoyageStatus === 'DEPARTED' || selectedVoyageStatus === 'IN_TRANSIT'
                  ? 'This voyage is in transit. Cargo loading is locked; the next scheduled voyage starts at full vessel capacity.'
                  : selectedVoyageStatus === 'ARRIVED'
                    ? 'This voyage has arrived. Cargo loading is locked; schedule a new voyage to start at full vessel capacity.'
                    : 'This voyage is cancelled. Cargo loading is locked.'}
              </p>
            )}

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
                className="flex-col items-start gap-3 px-0 py-2 sm:flex-row sm:items-center sm:justify-between"
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    {canManageVoyage && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleLoadSelected()}
                        loading={actionLoading}
                        disabled={actionLoading || !voyageAllowsLoading || selectedWaybills.length === 0}
                      >
                        Load selected ({selectedWaybills.length})
                      </Button>
                    )}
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
              {hasBlockedPrepaid && (
                <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-heading" role="note">
                  Prepaid cargo marked Unpaid/Partial cannot be selected for loading until settled on the Waybills page.
                </p>
              )}
              {allocError ? (
                <div className="rounded-xl border border-error/30 bg-error/5 p-5" role="alert">
                  <p className="text-sm text-textPrimary">Could not load cargo allocations: {allocError}</p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                    onClick={() => setAllocRefreshKey((key) => key + 1)}
                  >
                    Retry
                  </Button>
                </div>
              ) : (
                <AllocatedCargoTable
                  allocations={allocations}
                  loading={allocLoading}
                  emptyMessage={selectedVoyage ? 'No cargo allocated to this voyage yet.' : 'Select a vessel with an upcoming voyage.'}
                  onWaybillClick={(waybillNo) => navigate(`/waybills?search=${encodeURIComponent(waybillNo)}`)}
                  selection={canManageVoyage ? {
                    selected: selectedWaybills,
                    onToggle: (waybillNo) =>
                      setSelectedWaybills((current) =>
                        current.includes(waybillNo)
                          ? current.filter((id) => id !== waybillNo)
                          : [...current, waybillNo]
                      ),
                    isSelectable: (allocation) => isLoadable(allocation),
                  } : undefined}
                />
              )}
            </div>
          </>
        )}
      </div>
    </AppPage>
  )
}
