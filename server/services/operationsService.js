const pool = require('../db');
const WaybillStatusLog = require('../models/WaybillStatusLog');

// Service for OIC Loadmaster Role — orchestrates Waybill transitions
const OicService = {
  async getVoyageWaybills(voyageId) {
    // All waybills assigned to a voyage for deck allocation planning
    const query = `
      SELECT
        w.waybill_id AS waybill_number,
        c.company_name AS client_name,
        w.cargo_sqft,
        w.booked_rooms,
        ws.status_name AS status,
        w.payment_mode,
        ps.payment_code AS payment_status_code,
        ps.payment_name AS payment_status,
        w.vehicle_plate AS truck_plate
      FROM waybills w
      JOIN clients c ON w.shipper_id = c.client_id
      JOIN waybill_statuses ws ON w.current_status_id = ws.status_id
      JOIN payment_statuses ps ON w.payment_status_id = ps.payment_id
      WHERE w.voyage_id = $1
      ORDER BY w.created_at ASC
    `;
    const result = await pool.query(query, [voyageId]);
    return result.rows;
  },

  // Load waybills onto vessel: marks LOADED + logs transitions, atomic
  async loadWaybills(voyageId, waybillIds, userId) {
    return pool.withTransaction(async (client) => {
      const voyageRes = await client.query(
        'SELECT voyage_id, voyage_number, voyage_status FROM voyages WHERE voyage_id = $1 FOR UPDATE',
        [voyageId]
      );
      const voyage = voyageRes.rows[0];
      if (!voyage) {
        throw Object.assign(new Error('Voyage not found.'), { statusCode: 404 });
      }
      if (voyage.voyage_status !== 'BOARDING') {
        throw Object.assign(
          new Error(`Cannot load cargo while voyage ${voyage.voyage_number} is ${voyage.voyage_status}. Start boarding first.`),
          { statusCode: 409 }
        );
      }

      // Enforce PREPAID loading gate (CONCERNS_AND_SYSTEM_ANALYSIS §7)
      const unpaidPrepaid = await client.query(
        `SELECT w.waybill_id
         FROM waybills w
         JOIN payment_statuses ps ON w.payment_status_id = ps.payment_id
         WHERE w.voyage_id = $1
           AND w.waybill_id = ANY($2::text[])
           AND w.payment_mode = 'PREPAID'
           AND ps.payment_code <> 'PAID'`,
        [voyageId, waybillIds]
      );
      if (unpaidPrepaid.rows.length > 0) {
        const blockedIds = unpaidPrepaid.rows.map((r) => r.waybill_id).join(', ');
        throw Object.assign(
          new Error(`Prepaid waybills must be marked PAID before loading (${blockedIds}).`),
          { statusCode: 409 }
        );
      }

      const loadedStatus = (await client.query(
        'SELECT status_id, sequence_order FROM waybill_statuses WHERE status_code = $1',
        ['LOADED']
      )).rows[0];
      const loadedStatusId = loadedStatus?.status_id;
      if (!loadedStatusId) {
        throw Object.assign(new Error('LOADED status not found'), { statusCode: 500 });
      }

      const loaded = [];
      for (const wid of waybillIds) {
        // Lifecycle guard: only waybills not already at/past LOADED can be loaded
        const upd = await client.query(
          `UPDATE waybills w SET current_status_id = $1
           FROM waybill_statuses ws
           WHERE w.waybill_id = $2 AND w.voyage_id = $3
             AND w.current_status_id = ws.status_id AND ws.sequence_order < $4
           RETURNING w.waybill_id`,
          [loadedStatusId, wid, voyageId, loadedStatus.sequence_order]
        );
        if (upd.rows.length > 0) {
          await WaybillStatusLog.create(client, {
            waybill_id: wid,
            updated_by_user: userId,
            new_status_id: loadedStatusId,
            remarks: 'Loaded onto vessel'
          });
          loaded.push(upd.rows[0].waybill_id);
        }
      }

      const capacity = await client.query(
        'SELECT remaining_sqft, remaining_rooms FROM voyages WHERE voyage_id = $1',
        [voyageId]
      );

      return {
        loaded_count: loaded.length,
        remaining_sqft: capacity.rows[0]?.remaining_sqft,
        remaining_rooms: capacity.rows[0]?.remaining_rooms,
        loaded_waybills: loaded
      };
    }, userId);
  }
};

module.exports = OicService;
