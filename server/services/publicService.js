const pool = require('../db');
const DriverLocationPing = require('../models/DriverLocationPing');

// Service for public (no-auth) tracking — exposes minimal waybill info
const PublicService = {
  // Public lookup by the random tracking code (waybill_id is not exposed —
  // sequential IDs are enumerable). Endpoint contract: /api/public/waybills/:trackingCode
  async getWaybillByNumber(trackingCode) {
    const query = `
      SELECT
        w.waybill_id AS waybill_number,
        ws.status_name AS status,
        c.company_name AS client_name,
        v.voyage_number,
        ves.vessel_name,
        p1.port_name AS origin_port,
        p2.port_name AS destination_port,
        w.cargo_sqft,
        w.booked_rooms,
        v.departure AS etd,
        v.estimated_arrival AS eta
      FROM waybills w
      JOIN clients c ON w.shipper_id = c.client_id
      JOIN waybill_statuses ws ON w.current_status_id = ws.status_id
      JOIN voyages v ON w.voyage_id = v.voyage_id
      JOIN vessels ves ON v.vessel_id = ves.vessel_id
      JOIN ports p1 ON v.origin_port_id = p1.port_id
      JOIN ports p2 ON v.destination_port_id = p2.port_id
      WHERE w.public_tracking_code = $1
    `;
    const result = await pool.query(query, [trackingCode]);
    if (result.rows.length === 0) return null;

    const history = await pool.query(
      `SELECT ws.status_name AS status, sl.location_name, sl.remarks, sl.logged_at
       FROM waybill_status_log sl
       JOIN waybill_statuses ws ON sl.new_status_id = ws.status_id
       WHERE sl.waybill_id = (SELECT waybill_id FROM waybills WHERE public_tracking_code = $1)
       ORDER BY sl.logged_at ASC`,
      [trackingCode]
    );

    return { ...result.rows[0], status_history: history.rows };
  },

  // Driver tracking-link payload behind an expiring gate-check-in token
  async getTrackingInfo(arrival) {
    const info = await pool.query(
      `SELECT w.waybill_id, ws.status_name AS status, v.voyage_number,
              ves.vessel_name, p1.port_name AS origin_port, p2.port_name AS destination_port,
              v.departure AS etd, v.estimated_arrival AS eta
       FROM waybills w
       JOIN waybill_statuses ws ON w.current_status_id = ws.status_id
       JOIN voyages v ON w.voyage_id = v.voyage_id
       JOIN vessels ves ON v.vessel_id = ves.vessel_id
       JOIN ports p1 ON v.origin_port_id = p1.port_id
       JOIN ports p2 ON v.destination_port_id = p2.port_id
       WHERE w.waybill_id = $1`,
      [arrival.waybill_id]
    );

    const lastPing = await DriverLocationPing.latestForArrival(arrival.arrival_id);

    return {
      arrival_id: arrival.arrival_id,
      token_valid_until: arrival.token_expires_at,
      waybill: info.rows[0] || null,
      last_ping: lastPing || null
    };
  }
};

module.exports = PublicService;
