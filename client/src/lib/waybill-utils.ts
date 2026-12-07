import type { TrackedWaybill } from '@/lib/mock-data'

export type StatusVariant = 'success' | 'warning' | 'info' | 'default'

// "wb 1", "WB2026001", "2026-001" and "1" all become "WB-2026-001".
export function normalizeWaybillNo(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/\s+/g, '')
  if (!cleaned) return ''
  const match = cleaned.match(/^(?:WB-?)?(?:2026-?)?(\d{1,3})$/)
  return match ? `WB-2026-${match[1].padStart(3, '0')}` : cleaned
}

// Next free number, for example WB-2026-015.
export function nextWaybillNo(existing: { waybillNo: string }[]): string {
  const highest = existing.reduce((max, row) => {
    const match = row.waybillNo.match(/(\d+)$/)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return `WB-2026-${String(highest + 1).padStart(3, '0')}`
}

// Matches the waybill number, vessel, destination, cargo type, shipper or consignee.
export function matchesQuery(waybill: TrackedWaybill, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (waybill.waybillNo === normalizeWaybillNo(query)) return true
  return [
    waybill.waybillNo,
    waybill.vessel,
    waybill.destination,
    waybill.cargoType,
    waybill.shipper,
    waybill.consignee,
  ]
    .join(' ')
    .toLowerCase()
    .includes(q)
}

// The status filter uses values like "on-schedule"; rows use labels like "On schedule".
const STATUS_BY_FILTER: Record<string, TrackedWaybill['status']> = {
  'on-schedule': 'On schedule',
  delayed: 'Delayed',
  'in-transit': 'In transit',
}

export function matchesStatus(status: TrackedWaybill['status'], filter: string): boolean {
  return filter === 'all' || STATUS_BY_FILTER[filter] === status
}

export function statusVariant(status: string): StatusVariant {
  if (status === 'On schedule') return 'success'
  if (status === 'Delayed') return 'warning'
  if (status === 'In transit') return 'info'
  return 'default'
}

function parseDateTime(value: string): Date | null {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/)
  return match ? new Date(Number(match[3]), Number(match[1]) - 1, Number(match[2]), Number(match[4]), Number(match[5])) : null
}

function formatDateTime(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(date.getMonth() + 1)}/${p(date.getDate())}/${date.getFullYear()} ${p(date.getHours())}:${p(date.getMinutes())}`
}

export interface TrackingEvent {
  event: string
  time: string
  done: boolean
  status?: string
}

// Step names and when each step happens, in hours before/after departure.
const STEPS: { event: string; hours: number }[] = [
  { event: 'Booking confirmed', hours: -72 },
  { event: 'Documents processed', hours: -60 },
  { event: 'Cargo ready for loading', hours: -36 },
  { event: 'Loading completed', hours: -8 },
  { event: 'Vessel departed', hours: 0 },
  { event: 'Arrived at destination', hours: 20 },
  { event: 'Delivered to consignee', hours: 30 },
]

// TODO(backend): replace with the real status log (waybill_status_log) of the waybill.
export function getTrackingEvents(waybill: TrackedWaybill): TrackingEvent[] {
  const departure = parseDateTime(waybill.departure)
  return STEPS.map((step, index) => {
    const done = index <= waybill.stage
    const when = departure ? new Date(departure.getTime() + step.hours * 3600 * 1000) : null
    return {
      event: step.event,
      time: done && when ? formatDateTime(when) : 'Pending',
      done,
      status: index === waybill.stage ? waybill.status : undefined,
    }
  })
}

// Saves text as a file in the browser, for example a CSV report.
export function downloadTextFile(filename: string, text: string, mimeType = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
