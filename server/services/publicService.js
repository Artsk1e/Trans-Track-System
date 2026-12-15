const pool = require('../db');

// Service for public (no-auth) tracking — exposes minimal waybill info
const PublicService = {
  // Public lookup by Waybill Number (case-insensitive) or legacy public_tracking_code.
  async getWaybillByNumber(trackingQuery) {
    const query = `
      SELECT
        w.waybill_id AS waybill_number,
        ws.status_name AS status,
        NULL AS client_name,
        v.voyage_number,
        ves.vessel_name,
        p1.port_name AS origin_port,
        p2.port_name AS destination_port,
        w.cargo_sqft,
        w.booked_rooms,
        w.cargo_type,
        w.cargo_description,
        w.quantity,
        w.total_weight_kg,
        w.payment_mode,
        w.freight_charge,
        w.vehicle_plate,
        w.created_at,
        v.departure AS etd,
        v.estimated_arrival AS eta
      FROM waybills w
      JOIN waybill_statuses ws ON w.current_status_id = ws.status_id
      JOIN voyages v ON w.voyage_id = v.voyage_id
      JOIN vessels ves ON v.vessel_id = ves.vessel_id
      JOIN ports p1 ON v.origin_port_id = p1.port_id
      JOIN ports p2 ON v.destination_port_id = p2.port_id
      WHERE UPPER(w.waybill_id) = UPPER($1) OR w.public_tracking_code = $1
    `;
    const result = await pool.query(query, [trackingQuery]);
    if (result.rows.length === 0) return null;

    const history = await pool.query(
      `SELECT ws.status_name AS status, sl.location_name, sl.remarks, sl.logged_at
       FROM waybill_status_log sl
       JOIN waybill_statuses ws ON sl.new_status_id = ws.status_id
       WHERE sl.waybill_id = $1
       ORDER BY sl.logged_at ASC`,
      [result.rows[0].waybill_number]
    );

    return { ...result.rows[0], status_history: history.rows };
  },

  // Public upcoming/active vessel schedules (no sensitive data, no auth required)
  async getPublicVoyages() {
    const result = await pool.query(
      `SELECT
         v.voyage_id,
         v.voyage_number,
         ves.vessel_name,
         p1.port_name AS origin_port,
         p1.port_code AS origin_port_code,
         p2.port_name AS destination_port,
         p2.port_code AS destination_port_code,
         v.departure,
         v.estimated_arrival,
         v.voyage_status,
         v.remaining_sqft
       FROM voyages v
       JOIN vessels ves ON v.vessel_id = ves.vessel_id
       JOIN ports p1 ON v.origin_port_id = p1.port_id
       JOIN ports p2 ON v.destination_port_id = p2.port_id
       WHERE v.voyage_status <> 'CANCELLED'
       ORDER BY v.departure ASC`
    );
    return result.rows;
  }
};

module.exports = PublicService;
