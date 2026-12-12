import axios from 'axios'
import type { VesselSchedule } from '@/components/organisms/vessel-schedule-table'

export type { VesselSchedule }

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

// Shape of GET /api/master/voyages rows (joined with vessels and ports).
export interface VoyageRow {
  voyage_id: number
  voyage_number: string
  vessel_name: string
  origin_port: string
  destination_port: string
  departure: string
  estimated_arrival: string
  voyage_status: string
  remaining_sqft: number | string
  remaining_rooms: number | string
}

// CANCELLED voyages are hidden from schedule-style views (returns null for them).
export function scheduleStatus(voyageStatus: string): VesselSchedule['status'] | null {
  if (voyageStatus === 'SCHEDULED' || voyageStatus === 'BOARDING') return 'On schedule'
  if (voyageStatus === 'DELAYED') return 'Delayed'
  if (['DEPARTED', 'IN_TRANSIT', 'ARRIVED'].includes(voyageStatus)) return 'In transit'
  return null
}

export function formatDeparture(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-PH')
}

export async function fetchVoyages(token: string | null, signal?: AbortSignal): Promise<VoyageRow[]> {
  const response = await axios.get<{ data: VoyageRow[] }>(`${API_BASE_URL}/master/voyages`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    signal,
  })
  if (!Array.isArray(response.data?.data)) throw new Error('The server returned an invalid voyage list.')
  return response.data.data
}

export function toSchedules(voyages: VoyageRow[]): VesselSchedule[] {
  return voyages
    .map((voyage): VesselSchedule | null => {
      const status = scheduleStatus(voyage.voyage_status)
      if (!status) return null
      return {
        vessel: voyage.vessel_name,
        origin: voyage.origin_port,
        destination: voyage.destination_port,
        departure: formatDeparture(voyage.departure),
        status,
      }
    })
    .filter((schedule): schedule is VesselSchedule => schedule !== null)
}
