const pool = require('../db');

class TruckArrival {
  constructor(row = {}) {
    Object.assign(this, row);
  }

  static async find(arrivalId) {
    const r = await pool.query('SELECT * FROM truck_arrivals WHERE arrival_id = $1', [arrivalId]);
    return r.rows[0] ? new TruckArrival(r.rows[0]) : null;
  }

  // create(client, data) — accepts a transaction client for atomic gate check-in
  static async create(client, { waybill_id, gate_clerk_id, eta_timestamp }) {
    const conn = client || pool;
    const r = await conn.query(
      `INSERT INTO truck_arrivals (waybill_id, gate_clerk_id, eta_timestamp, gate_checkin_time)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       RETURNING *`,
      [waybill_id, gate_clerk_id, eta_timestamp || null]
    );
    return new TruckArrival(r.rows[0]);
  }
}

module.exports = TruckArrival;
