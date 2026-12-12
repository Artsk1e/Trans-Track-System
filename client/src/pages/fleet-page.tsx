import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { TextInput } from '@/components/ui/text-input'
import { useAuth } from '@/contexts/auth-context'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import axios from 'axios'

interface Vessel {
  vessel_id: number
  vessel_name: string
  vessel_type: 'PASSENGER_CARGO' | 'CARGO_ONLY' | 'RORO'
  capacity: number
  total_deck_sqft: number
  total_cabin_rooms: number
  max_cargo_weight_tonnage: number | null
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

type Tab = 'vessels' | 'ports'
type VesselForm =
  | { mode: 'create'; vessel_name: string; vessel_type: Vessel['vessel_type']; total_deck_sqft: string; max_cargo_weight_tonnage: string; max_teu_capacity: string }
  | { mode: 'edit'; vessel_id: number; status: Vessel['status']; is_active: boolean }
type PortForm = { mode: 'create' | 'edit'; port_id?: number; port_code: string; port_name: string; city: string; province: string }

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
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

export function FleetPage() {
  const { token } = useAuth()
  const [tab, setTab] = useState<Tab>('vessels')
  const [vessels, setVessels] = useState<Vessel[]>([])
  const [ports, setPorts] = useState<Port[]>([])
  const [vesselsLoading, setVesselsLoading] = useState(true)
  const [portsLoading, setPortsLoading] = useState(true)
  const [vesselsError, setVesselsError] = useState('')
  const [portsError, setPortsError] = useState('')
  const [vesselForm, setVesselForm] = useState<VesselForm | null>(null)
  const [portForm, setPortForm] = useState<PortForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  const loadVessels = useCallback(async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/master/vessels`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      setVessels(Array.isArray(response.data?.data) ? response.data.data : [])
    } catch {
      setVesselsError('Could not load vessel data. Try again.')
    } finally {
      setVesselsLoading(false)
    }
  }, [token])

  const loadPorts = useCallback(async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/master/ports`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      setPorts(Array.isArray(response.data?.data) ? response.data.data : [])
    } catch {
      setPortsError('Could not load port data. Try again.')
    } finally {
      setPortsLoading(false)
    }
  }, [token])

  useEffect(() => {
    void loadVessels()
    void loadPorts()
  }, [loadPorts, loadVessels])

  const startCreateVessel = () => {
    setNotice('')
    setFormError('')
    setVesselForm({
      mode: 'create',
      vessel_name: '',
      vessel_type: 'RORO',
      total_deck_sqft: '',
      max_cargo_weight_tonnage: '',
      max_teu_capacity: '',
    })
    setPortForm(null)
  }

  const startEditVessel = (vessel: Vessel) => {
    setNotice('')
    setFormError('')
    setVesselForm({ mode: 'edit', vessel_id: vessel.vessel_id, status: vessel.status, is_active: vessel.is_active })
    setPortForm(null)
  }

  const startCreatePort = () => {
    setNotice('')
    setFormError('')
    setPortForm({ mode: 'create', port_code: '', port_name: '', city: '', province: '' })
    setVesselForm(null)
  }

  const startEditPort = (port: Port) => {
    setNotice('')
    setFormError('')
    setPortForm({ mode: 'edit', port_id: port.port_id, port_code: port.port_code, port_name: port.port_name, city: port.city, province: port.province })
    setVesselForm(null)
  }

  const closeForm = () => {
    setVesselForm(null)
    setPortForm(null)
    setFormError('')
  }

  const saveVessel = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!vesselForm) return
    setSaving(true)
    setFormError('')
    try {
      if (vesselForm.mode === 'create') {
        await axios.post(`${API_BASE_URL}/master/vessels`, {
          vessel_name: vesselForm.vessel_name.trim(),
          vessel_type: vesselForm.vessel_type,
          capacity: 0,
          total_deck_sqft: Number(vesselForm.total_deck_sqft),
          total_cabin_rooms: 0,
          max_cargo_weight_tonnage: vesselForm.max_cargo_weight_tonnage === '' ? null : Number(vesselForm.max_cargo_weight_tonnage),
          max_teu_capacity: vesselForm.max_teu_capacity === '' ? null : Number(vesselForm.max_teu_capacity),
        }, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Vessel added to the registry.')
      } else {
        await axios.patch(`${API_BASE_URL}/master/vessels/${vesselForm.vessel_id}`, {
          status: vesselForm.status,
          is_active: vesselForm.is_active,
        }, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Vessel details updated.')
      }
      setVesselForm(null)
      setVesselsLoading(true)
      setVesselsError('')
      await loadVessels()
    } catch (error) {
      setFormError(axios.isAxiosError(error) ? error.response?.data?.error || 'Could not save vessel. Check the details and try again.' : 'Could not save vessel. Try again.')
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
        await axios.post(`${API_BASE_URL}/master/ports`, body, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Port added to the registry.')
      } else {
        await axios.patch(`${API_BASE_URL}/master/ports/${portForm.port_id}`, body, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        setNotice('Port details updated.')
      }
      setPortForm(null)
      setPortsLoading(true)
      setPortsError('')
      await loadPorts()
    } catch (error) {
      setFormError(axios.isAxiosError(error) ? error.response?.data?.error || 'Could not save port. Check the details and try again.' : 'Could not save port. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppPage>
      <header className="mb-6">
        <p className="text-sm font-semibold text-navy">ADMINISTRATION</p>
        <h2 className="mt-1 text-h1">Vessels and ports</h2>
        <p className="mt-2 text-sm text-slate">Maintain the vessels and ports used by branch voyages.</p>
      </header>

      {notice && <p className="mb-4 rounded-lg border border-success-bg/40 bg-success-bg/10 p-3 text-sm text-success-text" role="status">{notice}</p>}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white p-1 shadow-sm" role="group" aria-label="Fleet registry sections">
          <button type="button" aria-pressed={tab === 'vessels'} onClick={() => { setTab('vessels'); closeForm() }} className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${tab === 'vessels' ? 'bg-navy text-white' : 'text-slate hover:bg-page'}`}>Vessels</button>
          <button type="button" aria-pressed={tab === 'ports'} onClick={() => { setTab('ports'); closeForm() }} className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${tab === 'ports' ? 'bg-navy text-white' : 'text-slate hover:bg-page'}`}>Ports</button>
        </div>
        {tab === 'vessels' ? (
          <Button type="button" size="sm" onClick={startCreateVessel}>Add vessel</Button>
        ) : (
          <Button type="button" size="sm" onClick={startCreatePort}>Add port</Button>
        )}
      </div>

      {formError && <p className="mb-4 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">{formError}</p>}

      {vesselForm && tab === 'vessels' && (
        <form onSubmit={saveVessel} className="card-base mb-5 p-5 sm:p-6" aria-label={vesselForm.mode === 'create' ? 'Add vessel form' : 'Edit vessel form'}>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h3 className="text-h2">{vesselForm.mode === 'create' ? 'Add vessel' : 'Update vessel status'}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={closeForm}>Cancel</Button>
          </div>
          {vesselForm.mode === 'create' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <TextInput label="Vessel name" value={vesselForm.vessel_name} onChange={(event) => setVesselForm({ ...vesselForm, vessel_name: event.target.value })} required maxLength={100} />
              <Select label="Vessel type" options={vesselTypeOptions} value={vesselForm.vessel_type} onChange={(event) => setVesselForm({ ...vesselForm, vessel_type: event.target.value as Vessel['vessel_type'] })} />
              <TextInput label="Deck capacity (sqft)" type="number" min="0.01" step="0.01" value={vesselForm.total_deck_sqft} onChange={(event) => setVesselForm({ ...vesselForm, total_deck_sqft: event.target.value })} required />
              <TextInput label="Max payload (MT)" type="number" min="0" step="0.01" value={vesselForm.max_cargo_weight_tonnage} onChange={(event) => setVesselForm({ ...vesselForm, max_cargo_weight_tonnage: event.target.value })} />
              <TextInput label="Max TEU" type="number" min="0" step="1" value={vesselForm.max_teu_capacity} onChange={(event) => setVesselForm({ ...vesselForm, max_teu_capacity: event.target.value })} />
              <p className="text-xs text-textMuted md:col-span-2">
                Payload and TEU are optional — leave blank if unknown. Passenger capacity and cabin rooms are no longer collected.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Select label="Operational status" options={vesselStatusOptions} value={vesselForm.status} onChange={(event) => setVesselForm({ ...vesselForm, status: event.target.value as Vessel['status'] })} />
              <Select label="Registry state" options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive (soft-deactivated)' }]} value={String(vesselForm.is_active)} onChange={(event) => setVesselForm({ ...vesselForm, is_active: event.target.value === 'true' })} />
            </div>
          )}
          <div className="mt-5 flex justify-end">
            <Button type="submit" loading={saving} disabled={saving}>{vesselForm.mode === 'create' ? 'Save vessel' : 'Save status'}</Button>
          </div>
        </form>
      )}

      {portForm && tab === 'ports' && (
        <form onSubmit={savePort} className="card-base mb-5 p-5 sm:p-6" aria-label={portForm.mode === 'create' ? 'Add port form' : 'Edit port form'}>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h3 className="text-h2">{portForm.mode === 'create' ? 'Add port' : `Edit port ${portForm.port_code}`}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={closeForm}>Cancel</Button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <TextInput label="Port code" value={portForm.port_code} onChange={(event) => setPortForm({ ...portForm, port_code: event.target.value })} required maxLength={10} />
            <TextInput label="Port name" value={portForm.port_name} onChange={(event) => setPortForm({ ...portForm, port_name: event.target.value })} required maxLength={100} />
            <TextInput label="City" value={portForm.city} onChange={(event) => setPortForm({ ...portForm, city: event.target.value })} required />
            <TextInput label="Province" value={portForm.province} onChange={(event) => setPortForm({ ...portForm, province: event.target.value })} required />
          </div>
          <div className="mt-5 flex justify-end">
            <Button type="submit" loading={saving} disabled={saving}>{portForm.mode === 'create' ? 'Save port' : 'Save changes'}</Button>
          </div>
        </form>
      )}

      {tab === 'vessels' ? (
        <section className="card-base p-5 sm:p-6" aria-label="Vessel registry">
          <CardHeader icon="Ship" title="Vessels" className="px-0 pt-0 pb-5" />
          {vesselsLoading ? <div className="h-36 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading vessels" /> : vesselsError ? (
            <div className="rounded-lg border border-error/30 bg-error/5 p-4" role="alert">
              <p className="text-sm text-textPrimary">{vesselsError}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-3" aria-label="Retry fleet data" onClick={() => { setVesselsLoading(true); setVesselsError(''); void loadVessels() }}>Retry</Button>
            </div>
          ) : vessels.length === 0 ? (
            <div className="rounded-lg bg-page p-5 text-sm text-slate">No vessels in the registry yet. Add a vessel to make it available for voyage planning.</div>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label="Vessel registry table" tabIndex={0}>
              <table className="responsive-table w-full text-left text-sm md:min-w-[900px]">
                <thead><tr className="border-b border-gold-line text-slate"><th scope="col" className="px-3 py-3">Vessel</th><th scope="col" className="px-3 py-3">Type</th><th scope="col" className="px-3 py-3">Deck capacity</th><th scope="col" className="px-3 py-3">Max payload</th><th scope="col" className="px-3 py-3">TEU</th><th scope="col" className="px-3 py-3">Status</th><th scope="col" className="px-3 py-3">Registry</th><th scope="col" className="px-3 py-3 text-right">Action</th></tr></thead>
                <tbody>{vessels.map((vessel) => (
                  <tr key={vessel.vessel_id} className="border-b border-gray-100 last:border-0">
                    <td data-label="Vessel" className="px-3 py-4 font-semibold text-heading">{vessel.vessel_name}</td>
                    <td data-label="Type" className="px-3 py-4 text-textPrimary">{vessel.vessel_type.replaceAll('_', ' ')}</td>
                    <td data-label="Deck capacity" className="px-3 py-4 text-textPrimary">{numberValue(vessel.total_deck_sqft).toLocaleString('en-PH')} sqft</td>
                    <td data-label="Max payload" className="px-3 py-4 text-textPrimary">{vessel.max_cargo_weight_tonnage == null ? '—' : `${optionalNumber(vessel.max_cargo_weight_tonnage)} MT`}</td>
                    <td data-label="TEU" className="px-3 py-4 text-textPrimary">{optionalNumber(vessel.max_teu_capacity)}</td>
                    <td data-label="Status" className="px-3 py-4 text-textPrimary">{vessel.status}</td>
                    <td data-label="Registry" className="px-3 py-4 text-textPrimary">{vessel.is_active ? 'Active' : 'Inactive'}</td>
                    <td data-label="Action" className="px-3 py-4 text-right"><Button type="button" variant="ghost" size="sm" aria-label={`Edit status for vessel ${vessel.vessel_name}`} onClick={() => startEditVessel(vessel)}>Edit status</Button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="card-base p-5 sm:p-6" aria-label="Port registry">
          <CardHeader icon="Home" title="Ports" className="px-0 pt-0 pb-5" />
          {portsLoading ? <div className="h-36 animate-pulse rounded-lg bg-page" role="status" aria-label="Loading ports" /> : portsError ? (
            <div className="rounded-lg border border-error/30 bg-error/5 p-4" role="alert">
              <p className="text-sm text-textPrimary">{portsError}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-3" aria-label="Retry port data" onClick={() => { setPortsLoading(true); setPortsError(''); void loadPorts() }}>Retry</Button>
            </div>
          ) : ports.length === 0 ? (
            <div className="rounded-lg bg-page p-5 text-sm text-slate">No ports in the registry yet. Add a port to make it available for route planning.</div>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label="Port registry table" tabIndex={0}>
              <table className="responsive-table w-full text-left text-sm md:min-w-[600px]">
                <thead><tr className="border-b border-gold-line text-slate"><th scope="col" className="px-3 py-3">Code</th><th scope="col" className="px-3 py-3">Port</th><th scope="col" className="px-3 py-3">City</th><th scope="col" className="px-3 py-3">Province</th><th scope="col" className="px-3 py-3 text-right">Action</th></tr></thead>
                <tbody>{ports.map((port) => (
                  <tr key={port.port_id} className="border-b border-gray-100 last:border-0">
                    <td data-label="Code" className="px-3 py-4 font-mono font-semibold text-heading">{port.port_code}</td>
                    <td data-label="Port" className="px-3 py-4 font-medium text-textPrimary">{port.port_name}</td>
                    <td data-label="City" className="px-3 py-4 text-textPrimary">{port.city}</td>
                    <td data-label="Province" className="px-3 py-4 text-textPrimary">{port.province}</td>
                    <td data-label="Action" className="px-3 py-4 text-right"><Button type="button" variant="ghost" size="sm" aria-label={`Edit port ${port.port_code}`} onClick={() => startEditPort(port)}>Edit</Button></td>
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
