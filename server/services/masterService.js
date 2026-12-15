const pool = require('../db');
const Port = require('../models/Port');
const Vessel = require('../models/Vessel');
const Voyage = require('../models/Voyage');
const Client = require('../models/Client');
const WaybillStatusLog = require('../models/WaybillStatusLog');

const VOYAGE_TRANSITIONS = {
  SCHEDULED: ['BOARDING', 'CANCELLED'],
  BOARDING: ['DEPARTED', 'CANCELLED'],
  DEPARTED: ['ARRIVED'],
  ARRIVED: [],
  CANCELLED: ['SCHEDULED']
};

// Master data encoding — thin delegation to the domain model classes
const MasterService = {
  // CLIENTS ---------------------------------------------------------------
  listClients: () => Client.all(),
  createClient: (data) => Client.create(data),
  async updateClient(id, fields) {
    const client = await Client.find(id);
    if (!client) return null;
    return await client.updateDetails(fields);
  },

  // VESSELS ---------------------------------------------------------------
  listVessels: () => Vessel.all(),
  createVessel: (data) => Vessel.create(data),
  async updateVessel(id, fields) {
    const vessel = await Vessel.find(id);
    if (!vessel) return null;
    if (fields.is_active !== undefined) await vessel.setActive(fields.is_active);
    if (fields.status !== undefined) await vessel.updateOperationalStatus(fields.status);
    return vessel;
  },

  // PORTS -----------------------------------------------------------------
  listPorts: () => Port.all(),
  createPort: (data) => Port.create(data),
  async updatePort(id, fields) {
    const port = await Port.find(id);
    if (!port) return null;
    return await port.updateDetails(fields);
  },

  // VOYAGES ---------------------------------------------------------------
  listVoyages: () => Voyage.all(),
  async createVoyage(data) {
    return pool.withTransaction(async (client) => {
      const vesselRes = await client.query(
        'SELECT vessel_id, is_active, status FROM vessels WHERE vessel_id = $1 FOR UPDATE',
        [data.vessel_id]
      );
      const vessel = vesselRes.rows[0];
      if (!vessel) return null;
      if (!vessel.is_active || vessel.status !== 'ACTIVE') {
        throw Object.assign(
          new Error(`Vessel is ${vessel.status} and cannot be scheduled for a voyage.`),
          { statusCode: 409 }
        );
      }
      const ongoing = await Voyage.hasOngoingVoyage(data.vessel_id, client);
      if (ongoing) {
        throw Object.assign(
          new Error(`Vessel already has an ongoing voyage (${ongoing.voyage_number} - ${ongoing.voyage_status}). It must be completed (ARRIVED) or cancelled before scheduling a new one.`),
          { statusCode: 409 }
        );
      }
      return Voyage.create(data, client);
    });
  },
  async updateVoyage(id, fields, userId = null) {
    return pool.withTransaction(async (client) => {
      const voyage = await Voyage.find(id, client, true);
      if (!voyage) return null;
      if (fields.voyage_status !== undefined && fields.voyage_status !== voyage.voyage_status) {
        const allowed = VOYAGE_TRANSITIONS[voyage.voyage_status] || [];
        if (!allowed.includes(fields.voyage_status)) {
          throw Object.assign(
            new Error(`Cannot transition voyage from ${voyage.voyage_status} to ${fields.voyage_status}.`),
            { statusCode: 409 }
          );
        }

        // Rescheduling a CANCELLED voyage back to SCHEDULED enforces vessel availability + schedule dates
        if (voyage.voyage_status === 'CANCELLED' && fields.voyage_status === 'SCHEDULED') {
          const vesselRes = await client.query(
            'SELECT vessel_id, is_active, status FROM vessels WHERE vessel_id = $1 FOR UPDATE',
            [voyage.vessel_id]
          );
          const vessel = vesselRes.rows[0];
          if (!vessel || !vessel.is_active || vessel.status !== 'ACTIVE') {
            throw Object.assign(
              new Error('Vessel is inactive or under maintenance and cannot be rescheduled.'),
              { statusCode: 409 }
            );
          }
          const ongoing = await Voyage.hasOngoingVoyage(voyage.vessel_id, client);
          if (ongoing) {
            throw Object.assign(
              new Error(`Cannot reschedule: vessel already has an ongoing voyage (${ongoing.voyage_number} - ${ongoing.voyage_status}).`),
              { statusCode: 409 }
            );
          }

          const nextDep = fields.departure || voyage.departure;
          const nextEta = fields.estimated_arrival || voyage.estimated_arrival;
          const depDate = new Date(nextDep);
          const etaDate = new Date(nextEta);
          if (Number.isNaN(depDate.getTime()) || Number.isNaN(etaDate.getTime()) || etaDate <= depDate) {
            throw Object.assign(
              new Error('estimated_arrival must be a valid date after departure when rescheduling.'),
              { statusCode: 400 }
            );
          }

          const upd = await client.query(
            `UPDATE voyages
             SET voyage_status = 'SCHEDULED', departure = $1, estimated_arrival = $2
             WHERE voyage_id = $3 RETURNING *`,
            [nextDep, nextEta, voyage.voyage_id]
          );
          Object.assign(voyage, upd.rows[0]);
          return voyage;
        }

        await voyage.updateStatus(fields.voyage_status, client);
        if (fields.voyage_status === 'DEPARTED') {
          const statusRows = await client.query(
            `SELECT status_code, status_id FROM waybill_statuses WHERE status_code IN ('LOADED', 'IN_TRANSIT')`
          );
          const statusMap = Object.fromEntries(statusRows.rows.map((r) => [r.status_code, r.status_id]));
          if (statusMap.LOADED && statusMap.IN_TRANSIT) {
            const moved = await client.query(
              `UPDATE waybills
               SET current_status_id = $1
               WHERE voyage_id = $2 AND current_status_id = $3
               RETURNING waybill_id`,
              [statusMap.IN_TRANSIT, voyage.voyage_id, statusMap.LOADED]
            );
            for (const row of moved.rows) {
              await WaybillStatusLog.create(client, {
                waybill_id: row.waybill_id,
                updated_by_user: userId,
                previous_status_id: statusMap.LOADED,
                new_status_id: statusMap.IN_TRANSIT,
                location_name: 'At Sea',
                remarks: `Voyage ${voyage.voyage_number} departed — cargo in transit`
              });
            }
          }
        }
        if (fields.voyage_status === 'ARRIVED') {
          const statusRows = await client.query(
            `SELECT status_code, status_id FROM waybill_statuses WHERE status_code IN ('IN_TRANSIT', 'DELIVERED')`
          );
          const statusMap = Object.fromEntries(statusRows.rows.map((r) => [r.status_code, r.status_id]));
          if (statusMap.IN_TRANSIT && statusMap.DELIVERED) {
            const moved = await client.query(
              `UPDATE waybills
               SET current_status_id = $1
               WHERE voyage_id = $2 AND current_status_id = $3
               RETURNING waybill_id`,
              [statusMap.DELIVERED, voyage.voyage_id, statusMap.IN_TRANSIT]
            );
            for (const row of moved.rows) {
              await WaybillStatusLog.create(client, {
                waybill_id: row.waybill_id,
                updated_by_user: userId,
                previous_status_id: statusMap.IN_TRANSIT,
                new_status_id: statusMap.DELIVERED,
                location_name: 'Destination Port',
                remarks: `Voyage ${voyage.voyage_number} arrived — cargo delivered`
              });
            }
          }
        }
      }
      return voyage;
    }, userId);
  }
};

module.exports = MasterService;
