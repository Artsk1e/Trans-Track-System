import type { WaybillResult } from '@/components/organisms/data-table'
import type { VesselSchedule } from '@/components/organisms/vessel-schedule-table'

// TODO(backend): everything in this file is sample data shared by the pages.
// Replace each export with a call to the API, then delete this file.

export interface TrackedWaybill extends WaybillResult {
  shipper: string
  consignee: string
  origin: string
  // 0 booking, 1 documents, 2 cargo ready, 3 loaded, 4 departed, 5 arrived, 6 delivered
  // TODO(backend): replace with the rows of waybill_status_log
  stage: number
  remarks?: string
}

export const vesselSchedules: VesselSchedule[] = [
  { vessel: 'MV Trans Asia 1', route: 'Iligan Port (ILG) → Cebu Base Port (CEB)', departure: '12/08/2026 14:30', status: 'On schedule' },
  { vessel: 'MV Trans Asia 2', route: 'Iligan Port (ILG) → Davao Port (DVO)', departure: '12/08/2026 18:00', status: 'Delayed' },
  { vessel: 'MV Trans Asia 3', route: 'Manila South Harbor (MNL) → Iligan Port (ILG)', departure: '12/09/2026 08:00', status: 'In transit' },
  { vessel: 'MV Trans Asia 4', route: 'Iligan Port (ILG) → Iloilo Port (ILO)', departure: '12/09/2026 12:00', status: 'On schedule' },
  { vessel: 'MV Trans Asia 5', route: 'Iligan Port (ILG) → Ozamiz Port (OZC)', departure: '12/09/2026 16:00', status: 'On schedule' },
  { vessel: 'MV Trans Asia 6', route: 'Cagayan de Oro Port (CGY) → Iligan Port (ILG)', departure: '12/10/2026 10:00', status: 'Delayed' },
  { vessel: 'MV Trans Asia 7', route: 'Iligan Port (ILG) → Cebu Base Port (CEB)', departure: '12/10/2026 14:00', status: 'In transit' },
  { vessel: 'MV Trans Asia 8', route: 'Iligan Port (ILG) → Zamboanga Port (ZAM)', departure: '12/11/2026 08:00', status: 'On schedule' },
]

export const waybills: TrackedWaybill[] = [
  { waybillNo: 'WB-2026-001', vessel: 'MV Trans Asia 1', departure: '12/08/2026 14:30', destination: 'Cebu', status: 'On schedule', cargoType: 'Containers', spaceUsedSqft: 9000, shipper: 'Lopez Trading', consignee: 'Santos Hardware', origin: 'Iligan', stage: 3 },
  { waybillNo: 'WB-2026-002', vessel: 'MV Trans Asia 2', departure: '12/08/2026 18:00', destination: 'Davao', status: 'Delayed', cargoType: 'Vehicles', spaceUsedSqft: 5000, shipper: 'Reyes Motors', consignee: 'Cruz Auto Supply', origin: 'Iligan', stage: 2, remarks: 'Departure moved because of weather.' },
  { waybillNo: 'WB-2026-003', vessel: 'MV Trans Asia 3', departure: '12/09/2026 08:00', destination: 'Iloilo', status: 'In transit', cargoType: 'General Cargo', spaceUsedSqft: 5000, shipper: 'Garcia Furniture', consignee: 'Mendoza Interiors', origin: 'Iligan', stage: 4 },
  { waybillNo: 'WB-2026-004', vessel: 'MV Trans Asia 1', departure: '12/09/2026 14:30', destination: 'Cebu', status: 'Pending', cargoType: 'Containers', spaceUsedSqft: 12000, shipper: 'Dela Cruz Hardware', consignee: 'Ramos Construction', origin: 'Iligan', stage: 0 },
  { waybillNo: 'WB-2026-005', vessel: 'MV Trans Asia 4', departure: '12/10/2026 10:00', destination: 'Zamboanga', status: 'On schedule', cargoType: 'Reefer', spaceUsedSqft: 3500, shipper: 'Pineda Foods', consignee: 'Mabini Grocers', origin: 'Iligan', stage: 1 },
  { waybillNo: 'WB-2026-006', vessel: 'MV Trans Asia 2', departure: '12/10/2026 16:00', destination: 'Davao', status: 'Delayed', cargoType: 'Heavy Equipment', spaceUsedSqft: 8000, shipper: 'Reyes Machinery', consignee: 'Uy Engineering', origin: 'Iligan', stage: 2, remarks: 'Waiting for deck space on the next sailing.' },
  { waybillNo: 'WB-2026-007', vessel: 'MV Trans Asia 5', departure: '12/09/2026 16:00', destination: 'Cebu', status: 'On schedule', cargoType: 'General Cargo', spaceUsedSqft: 6500, shipper: 'Santos Appliances', consignee: 'Lim Trading', origin: 'Iligan', stage: 3 },
  { waybillNo: 'WB-2026-008', vessel: 'MV Trans Asia 3', departure: '12/09/2026 08:00', destination: 'Iloilo', status: 'In transit', cargoType: 'Reefer', spaceUsedSqft: 2800, shipper: 'Pineda Foods', consignee: 'Villanueva Grocers', origin: 'Iligan', stage: 4 },
  { waybillNo: 'WB-2026-009', vessel: 'MV Trans Asia 1', departure: '11/24/2026 10:00', destination: 'Cebu', status: 'On schedule', cargoType: 'Containers', spaceUsedSqft: 10000, shipper: 'Lopez Trading', consignee: 'Tan Electronics', origin: 'Iligan', stage: 6 },
  { waybillNo: 'WB-2026-010', vessel: 'MV Trans Asia 2', departure: '11/26/2026 20:00', destination: 'Davao', status: 'On schedule', cargoType: 'Vehicles', spaceUsedSqft: 7000, shipper: 'Reyes Motors', consignee: 'Aquino Dealership', origin: 'Iligan', stage: 5 },
  { waybillNo: 'WB-2026-011', vessel: 'MV Trans Asia 6', departure: '12/10/2026 10:00', destination: 'Iloilo', status: 'Delayed', cargoType: 'General Cargo', spaceUsedSqft: 4200, shipper: 'Mendoza Interiors', consignee: 'Garcia Furniture', origin: 'Iligan', stage: 1, remarks: 'Documents incomplete. Waiting for the consignee form.' },
  { waybillNo: 'WB-2026-012', vessel: 'MV Trans Asia 7', departure: '11/30/2026 14:00', destination: 'Zamboanga', status: 'In transit', cargoType: 'Containers', spaceUsedSqft: 11000, shipper: 'Ramos Construction', consignee: 'Dela Cruz Hardware', origin: 'Iligan', stage: 4 },
  { waybillNo: 'WB-2026-013', vessel: 'MV Trans Asia 8', departure: '12/11/2026 08:00', destination: 'Cebu', status: 'Pending', cargoType: 'Heavy Equipment', spaceUsedSqft: 9500, shipper: 'Cruz Fabrication', consignee: 'Reyes Machinery', origin: 'Iligan', stage: 0 },
  { waybillNo: 'WB-2026-014', vessel: 'MV Trans Asia 4', departure: '12/11/2026 12:00', destination: 'Davao', status: 'On schedule', cargoType: 'Reefer', spaceUsedSqft: 3000, shipper: 'Villanueva Home Center', consignee: 'Garcia Furniture', origin: 'Iligan', stage: 2 },
]
