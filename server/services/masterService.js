const pool = require('../db');
const Port = require('../models/Port');
const Vessel = require('../models/Vessel');
const Voyage = require('../models/Voyage');
const Client = require('../models/Client');

const VOYAGE_TRANSITIONS = {
  SCHEDULED: ['BOARDING', 'CANCELLED'],
  BOARDING: ['DEPARTED', 'CANCELLED'],
  DEPARTED: ['ARRIVED'],
  ARRIVED: [],
  CANCELLED: []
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
  async updateVoyage(id, fields) {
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
        await voyage.updateStatus(fields.voyage_status, client);
        if (fields.voyage_status === 'DEPARTED') {
          await client.query(
            `UPDATE waybills w
             SET current_status_id = (SELECT status_id FROM waybill_statuses WHERE status_code = 'IN_TRANSIT')
             WHERE w.voyage_id = $1
               AND w.current_status_id = (SELECT status_id FROM waybill_statuses WHERE status_code = 'LOADED')`,
            [voyage.voyage_id]
          );
        }
      }
      return voyage;
    });
  }
};

module.exports = MasterService;
