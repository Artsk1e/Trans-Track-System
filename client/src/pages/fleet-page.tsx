import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { TextInput } from '@/components/ui/text-input'
import { StatusBadge } from '@/components/ui/status-badge'
import { useAuth } from '@/contexts/auth-context'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { api } from '@/lib/api'

interface Vessel {
  vessel_id: number
  vessel_name: string
  vessel_type: 'PASSENGER_CARGO' | 'CARGO_ONLY' | 'RORO'
  capacity: number
  total_deck_sqft: number
  max_cargo_weight_tons: number
  total_cabin_rooms: number
  max_teu_capacity: number | null
  status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE'
  is_active: boolean
}

interface Port {
  port_id: number
  port_code: string
  port_name: string
  city: string
  province: string
}

interface Voyage {
  voyage_id: number
  voyage_number: string
  vessel_id: number
  vessel_name: string
  origin_port: string
  origin_port_code: string
  destination_port: string
  destination_port_code: string
  departure: string
  estimated_arrival: string
  voyage_status: 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'ARRIVED' | 'CANCELLED'
  remaining_sqft: number | string
}

interface ClientRow {
  client_id: number
  client_type: 'SHIPPER' | 'CONSIGNEE' | 'BOTH'
  company_name: string | null
  contact_person: string
  phone_number: string
  email: string | null
}

type Tab = 'vessels' | 'voyages' | 'ports' | 'clients'

type VesselForm =
  | { mode: 'create'; vessel_name: string; vessel_type: Vessel['vessel_type']; total_deck_sqft: string; max_cargo_weight_tons: string; max_teu_capacity: string }
  | { mode: 'edit'; vessel_id: number; status: Vessel['status']; is_active: boolean }

type PortForm = { mode: 'create' | 'edit'; port_id?: number; port_code: string; port_name: string; city: string; province: string }

type ClientForm = {
  mode: 'create' | 'edit'
  client_id?: number
  client_type: ClientRow['client_type']
  company_name: string
  contact_person: string
  phone_number: string
  email: string
}

type VoyageForm =
  | {
      mode: 'create'
      vessel_id: string
      origin_port_id: string
      destination_port_id: string
      voyage_number: string
      departure: string
      estimated_arrival: string
    }
  | {
      mode: 'reschedule'
      voyage_id: number
      voyage_number: string
      departure: string
      estimated_arrival: string
    }

const numberValue = (value: number | string | null | undefined) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}
const optionalNumber = (value: number | string | null | undefined) =>
  value == null || value === '' ? '—' : numberValue(value).toLocaleString('en-PH')

const vesselTypeOptions = [
  { value: 'PASSENGER_CARGO', label: 'Passenger and cargo' },
  { value: 'CARGO_ONLY', label: 'Cargo only' },
  { value: 'RORO', label: 'Roll-on / roll-off' },
]

const vesselStatusOptions = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'INACTIVE', label: 'Inactive' },
]

const clientTypeOptions = [
  { value: 'BOTH', label: 'Shipper & Consignee' },
  { value: 'SHIPPER', label: 'Shipper only' },
  { value: 'CONSIGNEE', label: 'Consignee only' },
]

export function FleetPage() {
  const { token } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>((searchParams.get('tab') as Tab) || 'vessels')

  const [vessels, setVessels] = useState<Vessel[]>([])
  const [ports, setPorts] = useState<Port[]>([])
  const [voyages, setVoyages] = useState<Voyage[]>([])
  const [clients, setClients] = useState<ClientRow[]>([])

  const [vesselsLoading, setVesselsLoading] = useState(true)
  const [portsLoading, setPortsLoading] = useState(true)
  const [voyagesLoading, setVoyagesLoading] = useState(true)
  const [clientsLoading, setClientsLoading] = useState(true)

  const [vesselsError, setVesselsError] = useState('')
  const [portsError, setPortsError] = useState('')
  const [voyagesError, setVoyagesError] = useState('')
  const [clientsError, setClientsError] = useState('')

  const [vesselForm, setVesselForm] = useState<VesselForm | null>(null)
  const [portForm, setPortForm] = useState<PortForm | null>(null)
  const [voyageForm, setVoyageForm] = useState<VoyageForm | null>(null)
  const [clientForm, setClientForm] = useState<ClientForm | null>(null)

  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  const loadVessels = useCallback(async () => {
    try {
      const response = await api.get('/master/vessels', { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      setVessels(Array.isArray(response.data?.data) ? response.data.data : [])
    } catch {
      setVesselsError('Could not load vessel data. Try again.')
    } finally {
      setVesselsLoading(false)
    }
  }, [token])

  const loadPorts = useCallback(async () => {
    try {
      const response = await api.get('/master/ports', { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      setPorts(Array.isArray(response.data?.data) ? response.data.data : [])
    } catch {
      setPortsError('Could not load port data. Try again.')
    } finally {
      setPortsLoading(false)
    }
  }, [token])

  const loadVoyages = useCallback(async () => {
    try {
      const response = await api.get('/master/voyages', { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      setVoyages(Array.isArray(response.data?.data) ? response.data.data : [])
    } catch {
      setVoyagesError('Could not load voyage schedule. Try again.')
    } finally {
      setVoyagesLoading(false)
    }
  }, [token])

  const loadClients = useCallback(async () => {
    try {
      const response = await api.get('/master/clients', { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      setClients(Array.isArray(response.data?.data) ? response.data.data : [])
    } catch {
      setClientsError('Could not load client directory. Try again.')
    } finally {
      setClientsLoading(false)
    }
  }, [token])

  useEffect(() => {
    void loadVessels()
    void loadPorts()
    void loadVoyages()
    void loadClients()
  }, [loadClients, loadPorts, loadVessels, loadVoyages])

  const switchTab = (newTab: Tab) => {
    setTab(newTab)
    setSearchParams({ tab: newTab })
    closeForm()
  }

  const startCreateVessel = () => {
    setNotice('')
    setFormError('')
    setVesselForm({
      mode: 'create',
      vessel_name: '',
      vessel_type: 'RORO',
      total_deck_sqft: '',
      max_cargo_weight_tons: '',
      max_teu_capacity: '',
    })
    setPortForm(null)
    setVoyageForm(null)
  }

  const startEditVessel = (vessel: Vessel) => {
    setNotice('')
    setFormError('')
    setVesselForm({ mode: 'edit', vessel_id: vessel.vessel_id, status: vessel.status, is_active: vessel.is_active })
    setPortForm(null)
    setVoyageForm(null)
  }

  const startCreatePort = () => {
    setNotice('')
    setFormError('')
    setPortForm({ mode: 'create', port_code: '', port_name: '', city: '', province: '' })
    setVesselForm(null)
    setVoyageForm(null)
  }

  const startEditPort = (port: Port) => {
    setNotice('')
    setFormError('')
    setPortForm({ mode: 'edit', port_id: port.port_id, port_code: port.port_code, port_name: port.port_name, city: port.city, province: port.province })
    setVesselForm(null)
    setVoyageForm(null)
  }

  const ongoingVoyageByVessel = new Map<number, Voyage>()
  for (const voyage of voyages) {
    if (['SCHEDULED', 'BOARDING', 'DEPARTED'].includes(voyage.voyage_status)) {
      ongoingVoyageByVessel.set(voyage.vessel_id, voyage)
    }
  }

  const isVesselAvailable = (vessel: Vessel) =>
    vessel.is_active && vessel.status === 'ACTIVE' && !ongoingVoyageByVessel.has(vessel.vessel_id)

  const availableVessels = vessels.filter(isVesselAvailable)

  const startCreateVoyage = (preselectedVesselId?: number) => {
    setNotice('')
    setFormError('')
    setTab('voyages')
    const defaultVessel =
      (preselectedVesselId && availableVessels.some((v) => v.vessel_id === preselectedVesselId)
        ? preselectedVesselId
        : availableVessels[0]?.vessel_id) ?? ''
    const iliganPort = ports.find((p) => p.port_code === 'ILG' || p.port_name.toLowerCase().includes('iligan'))
    const defaultOrigin = iliganPort?.port_id || ports[0]?.port_id
    const defaultDest = ports.find((p) => p.port_id !== defaultOrigin)?.port_id || ports[1]?.port_id

    const now = new Date()
    const departure = new Date(now.getTime() + 86400000) // Default: tomorrow
    const arrival = new Date(departure.getTime() + 43200000) // Default: +12 hours

    setVoyageForm({
      mode: 'create',
      voyage_number: `VOY-${now.getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      vessel_id: String(defaultVessel),
      origin_port_id: String(defaultOrigin || ''),
      destination_port_id: String(defaultDest || ''),
      departure: departure.toISOString().slice(0, 16),
      estimated_arrival: arrival.toISOString().slice(0, 16),
    })
    setVesselForm(null)
    setPortForm(null)
  }

  const startRescheduleVoyage = (voyage: Voyage) => {
    if (voyage.voyage_status !== 'CANCELLED') return
    const nextDep = new Date(Date.now() + 86400000)
    const nextArr = new Date(nextDep.getTime() + 12 * 3600000)
    setNotice('')
    setFormError('')
    setVoyageForm({
      mode: 'reschedule',
      voyage_id: voyage.voyage_id,
      voyage_number: voyage.voyage_number,
      departure: nextDep.toISOString().slice(0, 16),
      estimated_arrival: nextArr.toISOString().slice(0, 16),
    })
    setVesselForm(null)
    setPortForm(null)
  }

  const startCreateClient = () => {
    setNotice('')
    setFormError('')
    setClientForm({ mode: 'create', client_type: 'BOTH', company_name: '', contact_person: '', phone_number: '', email: '' })
    setVesselForm(null)
    setPortForm(null)
    setVoyageForm(null)
  }

  const startEditClient = (client: ClientRow) => {
    setNotice('')
    setFormError('')
    setClientForm({
      mode: 'edit',
      client_id: client.client_id,
      client_type: client.client_type,
      company_name: client.company_name ?? '',
      contact_person: client.contact_person,
      phone_number: client.phone_number,
      email: client.email ?? '',
    })
    setVesselForm(null)
    setPortForm(null)
    setVoyageForm(null)
  }

  const closeForm = () => {
    setVesselForm(null)
    setPortForm(null)
    setVoyageForm(null)
    setClientForm(null)
    setFormError('')
  }

  const saveVessel = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!vesselForm) return
    setSaving(true)
    setFormError('')
    try {
      if (vesselForm.mode === 'create') {
        await api.post('/master/vessels', {
          vessel_name: vesselForm.vessel_name.trim(),
          vessel_type: vesselForm.vessel_type,
          total_deck_sqft: Number(vesselForm.total_deck_sqft),
          max_cargo_weight_tons: vesselForm.max_cargo_weight_tons === '' ? 0 : Number(vesselForm.max_cargo_weight_tons),
          max_teu_capacity: vesselForm.max_teu_capacity === '' ? null : Number(vesselForm.max_teu_capacity),
        }, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Vessel added to the registry.')
      } else {
        await api.patch(`/master/vessels/${vesselForm.vessel_id}`, {
          status: vesselForm.status,
          is_active: vesselForm.is_active,
        }, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Vessel operational status updated.')
      }
      setVesselForm(null)
      setVesselsLoading(true)
      await loadVessels()
    } catch (error) {
      setFormError(axios.isAxiosError(error) ? error.response?.data?.error || 'Could not save vessel. Check the details and try again.' : 'Could not save vessel.')
    } finally {
      setSaving(false)
    }
  }

  const savePort = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!portForm) return
    setSaving(true)
    setFormError('')
    try {
      const body = {
        port_code: portForm.port_code.trim().toUpperCase(),
        port_name: portForm.port_name.trim(),
        city: portForm.city.trim(),
        province: portForm.province.trim(),
      }
      if (portForm.mode === 'create') {
        await api.post('/master/ports', body, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Port added to the registry.')
      } else {
        await api.patch(`/master/ports/${portForm.port_id}`, body, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Port details updated.')
      }
      setPortForm(null)
      setPortsLoading(true)
      await loadPorts()
    } catch (error) {
      setFormError(axios.isAxiosError(error) ? error.response?.data?.error || 'Could not save port. Check the details and try again.' : 'Could not save port.')
    } finally {
      setSaving(false)
    }
  }

  const saveVoyage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!voyageForm) return
    setSaving(true)
    setFormError('')
    try {
      if (voyageForm.mode === 'create') {
        // Optimistically check in UI too:
        const ongoing = voyages.find(v => 
          String(v.vessel_id) === voyageForm.vessel_id && 
          ['SCHEDULED', 'BOARDING', 'DEPARTED'].includes(v.voyage_status)
        )
        if (ongoing) {
          throw new Error(`Vessel already has an ongoing voyage (${ongoing.voyage_number} - ${ongoing.voyage_status}).`)
        }

        await api.post('/master/voyages', {
          vessel_id: Number(voyageForm.vessel_id),
          origin_port_id: Number(voyageForm.origin_port_id),
          destination_port_id: Number(voyageForm.destination_port_id),
          voyage_number: voyageForm.voyage_number.trim(),
          departure: new Date(voyageForm.departure).toISOString(),
          estimated_arrival: new Date(voyageForm.estimated_arrival).toISOString(),
        }, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('New voyage scheduled successfully at full vessel capacity.')
      } else {
        await api.patch(`/master/voyages/${voyageForm.voyage_id}`, {
          voyage_status: 'SCHEDULED',
          departure: new Date(voyageForm.departure).toISOString(),
          estimated_arrival: new Date(voyageForm.estimated_arrival).toISOString(),
        }, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Cancelled voyage rescheduled to Scheduled.')
      }
      setVoyageForm(null)
      setVoyagesLoading(true)
      await loadVoyages()
    } catch (error) {
      setFormError(axios.isAxiosError(error) ? error.response?.data?.error || 'Could not save voyage schedule. Check the details and try again.' : (error instanceof Error ? error.message : 'Could not save voyage.'))
    } finally {
      setSaving(false)
    }
  }

  const saveClient = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!clientForm) return
    setSaving(true)
    setFormError('')
    try {
      const body = {
        client_type: clientForm.client_type,
        company_name: clientForm.company_name.trim() || null,
        contact_person: clientForm.contact_person.trim(),
        phone_number: clientForm.phone_number.trim(),
        email: clientForm.email.trim() || null,
      }
      if (clientForm.mode === 'create') {
        await api.post('/master/clients', body, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Client added to the directory.')
      } else {
        await api.patch(`/master/clients/${clientForm.client_id}`, body, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Client details updated.')
      }
      setClientForm(null)
      setClientsLoading(true)
      await loadClients()
    } catch (error) {
      setFormError(axios.isAxiosError(error) ? error.response?.data?.error || 'Could not save client. Check the details and try again.' : 'Could not save client.')
    } finally {
      setSaving(false)
    }
  }

  const formatDateTime = (iso: string) => {
    const d = new Date(iso)
    return isNaN(d.getTime()) ? iso : d.toLocaleString('en-PH', { dateStyle: 'short', timeStyle: 'short' })
  }

  const voyageStatusVariant = (status: string): 'success' | 'warning' | 'info' | 'default' => {
    switch (status) {
      case 'SCHEDULED': return 'success'
      case 'BOARDING': return 'warning'
      case 'DEPARTED': return 'info'
      case 'ARRIVED': return 'success'
      case 'CANCELLED': return 'default'
      default: return 'default'
    }
  }

  return (
    <AppPage>
      <header className="mb-6">
        <p className="text-sm font-semibold text-navy">ADMINISTRATION</p>
        <h2 className="mt-1 text-h1">Fleet Registry</h2>
        <p className="mt-2 text-sm text-slate">Maintain vessels, voyages, ports, and shipper/consignee clients for branch operations.</p>
      </header>

      {notice && <p className="mb-4 rounded-lg border border-success-bg/40 bg-success-bg/10 p-3 text-sm text-success-text" role="status">{notice}</p>}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl bg-white p-1 shadow-sm" role="group" aria-label="Fleet registry sections">
          <button type="button" aria-pressed={tab === 'vessels'} onClick={() => switchTab('vessels')} className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${tab === 'vessels' ? 'bg-navy text-white' : 'text-slate hover:bg-page'}`}>Vessels</button>
          <button type="button" aria-pressed={tab === 'voyages'} onClick={() => switchTab('voyages')} className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${tab === 'voyages' ? 'bg-navy text-white' : 'text-slate hover:bg-page'}`}>Voyages</button>
          <button type="button" aria-pressed={tab === 'ports'} onClick={() => switchTab('ports')} className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${tab === 'ports' ? 'bg-navy text-white' : 'text-slate hover:bg-page'}`}>Ports</button>
          <button type="button" aria-pressed={tab === 'clients'} onClick={() => switchTab('clients')} className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${tab === 'clients' ? 'bg-navy text-white' : 'text-slate hover:bg-page'}`}>Clients</button>
        </div>
        {tab === 'vessels' && <Button type="button" size="sm" onClick={startCreateVessel}>Add vessel</Button>}
        {tab === 'voyages' && <Button type="button" size="sm" onClick={() => startCreateVoyage()}>Schedule voyage</Button>}
        {tab === 'ports' && <Button type="button" size="sm" onClick={startCreatePort}>Add port</Button>}
        {tab === 'clients' && <Button type="button" size="sm" onClick={startCreateClient}>Add client</Button>}
      </div>

      {formError && <p className="mb-4 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">{formError}</p>}

      {vesselForm && tab === 'vessels' && (
        <form onSubmit={saveVessel} className="card-base mb-5 p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h3 className="text-h2">{vesselForm.mode === 'create' ? 'Add vessel' : 'Update vessel status'}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={closeForm}>Cancel</Button>
          </div>
          {vesselForm.mode === 'create' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <TextInput label="Vessel name" value={vesselForm.vessel_name} onChange={(event) => setVesselForm({ ...vesselForm, vessel_name: event.target.value })} required maxLength={100} />
              <Select label="Vessel type" options={vesselTypeOptions} value={vesselForm.vessel_type} onChange={(event) => setVesselForm({ ...vesselForm, vessel_type: event.target.value as Vessel['vessel_type'] })} />
              <TextInput label="Deck capacity (sqft)" type="number" min="0.01" step="0.01" value={vesselForm.total_deck_sqft} onChange={(event) => setVesselForm({ ...vesselForm, total_deck_sqft: event.target.value })} required />
              <TextInput label="Max payload (MT)" type="number" min="0" step="0.01" value={vesselForm.max_cargo_weight_tons} onChange={(event) => setVesselForm({ ...vesselForm, max_cargo_weight_tons: event.target.value })} />
              <TextInput label="Max TEU" type="number" min="0" step="1" value={vesselForm.max_teu_capacity} onChange={(event) => setVesselForm({ ...vesselForm, max_teu_capacity: event.target.value })} />
              <p className="text-xs text-textMuted md:col-span-2">
                Payload and TEU are optional — leave blank if unknown. Passenger capacity and cabin rooms are no longer collected.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Select label="Status" options={vesselStatusOptions} value={vesselForm.status} onChange={(e) => setVesselForm({ ...vesselForm, status: e.target.value as Vessel['status'] })} />
              <Select label="Registry state" options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} value={String(vesselForm.is_active)} onChange={(e) => setVesselForm({ ...vesselForm, is_active: e.target.value === 'true' })} />
            </div>
          )}
          <div className="mt-5 flex justify-end">
            <Button type="submit" loading={saving}>{vesselForm.mode === 'create' ? 'Save vessel' : 'Save changes'}</Button>
          </div>
        </form>
      )}

      {voyageForm && tab === 'voyages' && (
        <form onSubmit={saveVoyage} className="card-base mb-5 p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h3 className="text-h2">{voyageForm.mode === 'create' ? 'Schedule new voyage' : `Reschedule voyage ${voyageForm.voyage_number}`}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={closeForm}>Cancel</Button>
          </div>
          {voyageForm.mode === 'create' ? (
            availableVessels.length === 0 ? (
              <div className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-heading" role="status">
                All active vessels currently have an ongoing voyage (Scheduled, Boarding, or Departed). Mark a voyage <strong>Arrived</strong> or <strong>Cancelled</strong> in Deck Allocation, or register a new vessel first.
              </div>
            ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Select
                label="Available Vessel"
                options={availableVessels.map((v) => ({ value: String(v.vessel_id), label: v.vessel_name }))}
                value={voyageForm.vessel_id}
                onChange={(e) => setVoyageForm({ ...voyageForm, vessel_id: e.target.value })}
                required
              />
              <TextInput label="Voyage number" value={voyageForm.voyage_number} onChange={(e) => setVoyageForm({ ...voyageForm, voyage_number: e.target.value })} required />
              <Select
                label="Origin Port"
                options={ports.map((p) => ({ value: String(p.port_id), label: `${p.port_name} (${p.port_code})` }))}
                value={voyageForm.origin_port_id}
                onChange={(e) => setVoyageForm({ ...voyageForm, origin_port_id: e.target.value })}
                required
              />
              <Select
                label="Destination Port"
                options={ports.map((p) => ({ value: String(p.port_id), label: `${p.port_name} (${p.port_code})` }))}
                value={voyageForm.destination_port_id}
                onChange={(e) => setVoyageForm({ ...voyageForm, destination_port_id: e.target.value })}
                required
              />
              <TextInput label="Scheduled Departure" type="datetime-local" value={voyageForm.departure} onChange={(e) => setVoyageForm({ ...voyageForm, departure: e.target.value })} required />
              <TextInput label="Estimated Arrival" type="datetime-local" value={voyageForm.estimated_arrival} onChange={(e) => setVoyageForm({ ...voyageForm, estimated_arrival: e.target.value })} required />
            </div>
            )
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <TextInput
                label="New Scheduled Departure"
                type="datetime-local"
                value={voyageForm.departure}
                onChange={(e) => setVoyageForm({ ...voyageForm, departure: e.target.value })}
                required
              />
              <TextInput
                label="New Estimated Arrival"
                type="datetime-local"
                value={voyageForm.estimated_arrival}
                onChange={(e) => setVoyageForm({ ...voyageForm, estimated_arrival: e.target.value })}
                required
              />
            </div>
          )}
          <div className="mt-5 flex justify-end">
            <Button
              type="submit"
              loading={saving}
              disabled={voyageForm.mode === 'create' && availableVessels.length === 0}
            >
              {voyageForm.mode === 'create' ? 'Schedule voyage' : 'Reschedule voyage'}
            </Button>
          </div>
        </form>
      )}

      {portForm && tab === 'ports' && (
        <form onSubmit={savePort} className="card-base mb-5 p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h3 className="text-h2">{portForm.mode === 'create' ? 'Add port' : `Edit port ${portForm.port_code}`}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={closeForm}>Cancel</Button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <TextInput label="Port code" value={portForm.port_code} onChange={(e) => setPortForm({ ...portForm, port_code: e.target.value })} required maxLength={10} />
            <TextInput label="Port name" value={portForm.port_name} onChange={(e) => setPortForm({ ...portForm, port_name: e.target.value })} required maxLength={100} />
            <TextInput label="City" value={portForm.city} onChange={(e) => setPortForm({ ...portForm, city: e.target.value })} required />
            <TextInput label="Province" value={portForm.province} onChange={(e) => setPortForm({ ...portForm, province: e.target.value })} required />
          </div>
          <div className="mt-5 flex justify-end">
            <Button type="submit" loading={saving}>{portForm.mode === 'create' ? 'Save port' : 'Save changes'}</Button>
          </div>
        </form>
      )}

      {clientForm && tab === 'clients' && (
        <form onSubmit={saveClient} className="card-base mb-5 p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h3 className="text-h2">{clientForm.mode === 'create' ? 'Add client' : `Edit client ${clientForm.company_name || clientForm.contact_person}`}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={closeForm}>Cancel</Button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Select label="Client type" options={clientTypeOptions} value={clientForm.client_type} onChange={(e) => setClientForm({ ...clientForm, client_type: e.target.value as ClientRow['client_type'] })} required />
            <TextInput label="Company name" value={clientForm.company_name} onChange={(e) => setClientForm({ ...clientForm, company_name: e.target.value })} placeholder="e.g. Luzon Freight Lines" maxLength={150} />
            <TextInput label="Contact person" value={clientForm.contact_person} onChange={(e) => setClientForm({ ...clientForm, contact_person: e.target.value })} required maxLength={100} />
            <TextInput label="Phone number" type="tel" value={clientForm.phone_number} onChange={(e) => setClientForm({ ...clientForm, phone_number: e.target.value })} required maxLength={20} />
            <TextInput label="Email (optional)" type="email" value={clientForm.email} onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })} maxLength={100} />
          </div>
          <div className="mt-5 flex justify-end">
            <Button type="submit" loading={saving}>{clientForm.mode === 'create' ? 'Save client' : 'Save changes'}</Button>
          </div>
        </form>
      )}

      {tab === 'vessels' && (
        <section className="card-base p-5 sm:p-6">
          <CardHeader icon="Ship" title="Vessels" className="px-0 pt-0 pb-5" />
          {vesselsLoading ? <div className="h-36 animate-pulse rounded-lg bg-page" /> : vesselsError ? (
            <div className="rounded-lg border border-error/30 bg-error/5 p-4">
              <p className="text-sm text-textPrimary">{vesselsError}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => { setVesselsLoading(true); setVesselsError(''); void loadVessels() }}>Retry</Button>
            </div>
          ) : vessels.length === 0 ? (
            <div className="rounded-lg bg-page p-5 text-sm text-slate">No vessels found.</div>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label="Vessel registry table" tabIndex={0}>
              <table className="responsive-table w-full text-left text-sm md:min-w-[1120px]">
                <thead>
                  <tr className="border-b border-gold-line text-slate">
                    <th scope="col" className="px-3 py-3">Vessel</th>
                    <th scope="col" className="px-3 py-3">Type</th>
                    <th scope="col" className="px-3 py-3">Deck capacity</th>
                    <th scope="col" className="px-3 py-3">Max payload</th>
                    <th scope="col" className="px-3 py-3">TEU</th>
                    <th scope="col" className="px-3 py-3">Status</th>
                    <th scope="col" className="px-3 py-3">Registry</th>
                    <th scope="col" className="px-3 py-3">Availability</th>
                    <th scope="col" className="px-3 py-3">Current Voyage</th>
                    <th scope="col" className="px-3 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>{vessels.map((vessel) => {
                  const activeVoyage = ongoingVoyageByVessel.get(vessel.vessel_id)
                  const available = isVesselAvailable(vessel)
                  const statusBadgeVariant =
                    vessel.status === 'ACTIVE' ? 'success' : vessel.status === 'MAINTENANCE' ? 'warning' : 'default'
                  return (
                    <tr key={vessel.vessel_id} className="border-b border-gray-100 last:border-0">
                      <td data-label="Vessel" className="px-3 py-4 font-semibold text-heading">{vessel.vessel_name}</td>
                      <td data-label="Type" className="px-3 py-4 text-textPrimary">{vessel.vessel_type.replaceAll('_', ' ')}</td>
                      <td data-label="Deck capacity" className="px-3 py-4 text-textPrimary tabular-nums">{numberValue(vessel.total_deck_sqft).toLocaleString('en-PH')} sqft</td>
                      <td data-label="Max payload" className="px-3 py-4 text-textPrimary tabular-nums">{vessel.max_cargo_weight_tons == null ? '—' : `${optionalNumber(vessel.max_cargo_weight_tons)} MT`}</td>
                      <td data-label="TEU" className="px-3 py-4 text-textPrimary tabular-nums">{optionalNumber(vessel.max_teu_capacity)}</td>
                      <td data-label="Status" className="px-3 py-4">
                        <StatusBadge variant={statusBadgeVariant}>
                          {vessel.status === 'ACTIVE' ? 'Active' : vessel.status === 'MAINTENANCE' ? 'Maintenance' : 'Inactive'}
                        </StatusBadge>
                      </td>
                      <td data-label="Registry" className="px-3 py-4">
                        <span className={vessel.is_active ? 'font-medium text-heading' : 'text-textMuted'}>
                          {vessel.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td data-label="Availability" className="px-3 py-4">
                        {available ? (
                          <StatusBadge variant="success">Available</StatusBadge>
                        ) : activeVoyage ? (
                          <StatusBadge variant="warning">On Voyage</StatusBadge>
                        ) : (
                          <StatusBadge variant="default">Unavailable</StatusBadge>
                        )}
                      </td>
                      <td data-label="Current Voyage" className="px-3 py-4">
                        {activeVoyage ? (
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge variant={activeVoyage.voyage_status === 'DEPARTED' ? 'warning' : 'info'}>
                              {activeVoyage.voyage_status === 'DEPARTED'
                                ? 'Departed'
                                : activeVoyage.voyage_status === 'BOARDING'
                                  ? 'Boarding'
                                  : 'Scheduled'}
                            </StatusBadge>
                            <span className="font-mono text-xs text-textMuted">{activeVoyage.voyage_number}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-textMuted">No active voyage</span>
                        )}
                      </td>
                      <td data-label="Action" className="px-3 py-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {available && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Schedule voyage for ${vessel.vessel_name}`}
                              onClick={() => startCreateVoyage(vessel.vessel_id)}
                            >
                              Book voyage
                            </Button>
                          )}
                          <Button type="button" variant="ghost" size="sm" aria-label={`Edit status for vessel ${vessel.vessel_name}`} onClick={() => startEditVessel(vessel)}>
                            Edit status
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'voyages' && (
        <section className="card-base p-5 sm:p-6">
          <CardHeader icon="Calendar" title="Voyages" className="px-0 pt-0 pb-5" />
          {voyagesLoading ? <div className="h-36 animate-pulse rounded-lg bg-page" /> : voyagesError ? (
            <div className="rounded-lg border border-error/30 bg-error/5 p-4">
              <p className="text-sm text-textPrimary">{voyagesError}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => { setVoyagesLoading(true); setVoyagesError(''); void loadVoyages() }}>Retry</Button>
            </div>
          ) : voyages.length === 0 ? (
            <div className="rounded-lg bg-page p-5 text-sm text-slate">No voyages scheduled.</div>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label="Voyage schedule table" tabIndex={0}>
              <table className="responsive-table w-full text-left text-sm md:min-w-[680px]">
                <thead><tr className="border-b border-gold-line text-slate"><th scope="col" className="px-3 py-3">Voyage</th><th scope="col" className="px-3 py-3">Vessel</th><th scope="col" className="px-3 py-3">Route</th><th scope="col" className="px-3 py-3">Departure</th><th scope="col" className="px-3 py-3">Status</th><th scope="col" className="px-3 py-3 text-right">Action</th></tr></thead>
                <tbody>{voyages.map((v) => (
                  <tr key={v.voyage_id} className="border-b border-gray-100 last:border-0">
                    <td data-label="Voyage" className="px-3 py-4 font-mono font-semibold text-heading">{v.voyage_number}</td>
                    <td data-label="Vessel" className="px-3 py-4 font-medium">{v.vessel_name}</td>
                    <td data-label="Route" className="px-3 py-4 text-xs text-slate">{v.origin_port_code} → {v.destination_port_code}</td>
                    <td data-label="Departure" className="px-3 py-4 text-xs">{formatDateTime(v.departure)}</td>
                    <td data-label="Status" className="px-3 py-4"><StatusBadge variant={voyageStatusVariant(v.voyage_status)}>{v.voyage_status}</StatusBadge></td>
                    <td data-label="Action" className="px-3 py-4 text-right">
                      {v.voyage_status === 'CANCELLED' ? (
                        <Button variant="ghost" size="sm" aria-label={`Reschedule voyage ${v.voyage_number}`} onClick={() => startRescheduleVoyage(v)}>
                          Reschedule
                        </Button>
                      ) : (
                        <span className="text-xs text-slate">—</span>
                      )}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'ports' && (
        <section className="card-base p-5 sm:p-6">
          <CardHeader icon="Home" title="Ports" className="px-0 pt-0 pb-5" />
          {portsLoading ? <div className="h-36 animate-pulse rounded-lg bg-page" /> : portsError ? (
            <div className="rounded-lg border border-error/30 bg-error/5 p-4">
              <p className="text-sm text-textPrimary">{portsError}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => { setPortsLoading(true); setPortsError(''); void loadPorts() }}>Retry</Button>
            </div>
          ) : ports.length === 0 ? (
            <div className="rounded-lg bg-page p-5 text-sm text-slate">No ports found.</div>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label="Port registry table" tabIndex={0}>
              <table className="responsive-table w-full text-left text-sm md:min-w-[600px]">
                <thead><tr className="border-b border-gold-line text-slate"><th scope="col" className="px-3 py-3">Code</th><th scope="col" className="px-3 py-3">Port</th><th scope="col" className="px-3 py-3">Location</th><th scope="col" className="px-3 py-3 text-right">Action</th></tr></thead>
                <tbody>{ports.map((p) => (
                  <tr key={p.port_id} className="border-b border-gray-100 last:border-0">
                    <td data-label="Code" className="px-3 py-4 font-mono font-semibold text-heading">{p.port_code}</td>
                    <td data-label="Port" className="px-3 py-4 font-medium">{p.port_name}</td>
                    <td data-label="Location" className="px-3 py-4 text-xs text-slate">{p.city}, {p.province}</td>
                    <td data-label="Action" className="px-3 py-4 text-right"><Button variant="ghost" size="sm" aria-label={`Edit port ${p.port_code}`} onClick={() => startEditPort(p)}>Edit</Button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {tab === 'clients' && (
        <section className="card-base p-5 sm:p-6">
          <CardHeader icon="Users" title="Clients (Shippers & Consignees)" className="px-0 pt-0 pb-5" />
          {clientsLoading ? <div className="h-36 animate-pulse rounded-lg bg-page" /> : clientsError ? (
            <div className="rounded-lg border border-error/30 bg-error/5 p-4">
              <p className="text-sm text-textPrimary">{clientsError}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => { setClientsLoading(true); setClientsError(''); void loadClients() }}>Retry</Button>
            </div>
          ) : clients.length === 0 ? (
            <div className="rounded-lg bg-page p-5 text-sm text-slate">No clients registered yet. Add a shipper or consignee to enable waybill booking.</div>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label="Client directory table" tabIndex={0}>
              <table className="responsive-table w-full text-left text-sm md:min-w-[680px]">
                <thead><tr className="border-b border-gold-line text-slate"><th scope="col" className="px-3 py-3">Company</th><th scope="col" className="px-3 py-3">Type</th><th scope="col" className="px-3 py-3">Contact</th><th scope="col" className="px-3 py-3">Phone</th><th scope="col" className="px-3 py-3 text-right">Action</th></tr></thead>
                <tbody>{clients.map((c) => (
                  <tr key={c.client_id} className="border-b border-gray-100 last:border-0">
                    <td data-label="Company" className="px-3 py-4 font-semibold text-heading">{c.company_name || '—'}</td>
                    <td data-label="Type" className="px-3 py-4"><StatusBadge variant="info" className="whitespace-nowrap">{c.client_type === 'BOTH' ? 'Shipper & Consignee' : c.client_type}</StatusBadge></td>
                    <td data-label="Contact" className="px-3 py-4 text-textPrimary">{c.contact_person}</td>
                    <td data-label="Phone" className="px-3 py-4 text-xs text-slate">{c.phone_number}</td>
                    <td data-label="Action" className="px-3 py-4 text-right"><Button type="button" variant="ghost" size="sm" aria-label={`Edit client ${c.company_name || c.contact_person}`} onClick={() => startEditClient(c)}>Edit</Button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </AppPage>
  )
}
