const pool = require('../db');
const Waybill = require('../models/Waybill');
const WaybillStatusLog = require('../models/WaybillStatusLog');

// Service for OIC Loadmaster Role — orchestrates Waybill transitions
const OicService = {
  async getVoyages(status) {
    // Queries the secure view instead of direct table
    let query = 'SELECT * FROM v_voyage_operations';
    const values = [];
    if (status) {
      query += ' WHERE voyage_status = $1';
      values.push(status);
    }
    query += ' ORDER BY departure ASC';
    const result = await pool.query(query, values);
    return result.rows;
  },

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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL app.user_id = '${parseInt(userId, 10) || ''}'`);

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

      await client.query('COMMIT');
      return {
        loaded_count: loaded.length,
        remaining_sqft: capacity.rows[0]?.remaining_sqft,
        remaining_rooms: capacity.rows[0]?.remaining_rooms,
        loaded_waybills: loaded
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
};

module.exports = OicService;
