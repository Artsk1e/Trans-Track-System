const { BaseAuditEntity } = require('./baseEntity');
const crypto = require('crypto');
const pool = require('../db');
const { JWT_SECRET } = require('../config');
const WaybillStatusLog = require('./WaybillStatusLog');

// Freight rates (PHP) — demo domain rule; per sqft except containers (flat per unit)
const FREIGHT_RATES = {
  ROLLING_CARGO: 150,
  LOOSE_CARGO: 120,
  CONTAINER: 15000
};
const ROOM_RATE = 500;

class Waybill extends BaseAuditEntity {
  static async findWithStatus(waybillId, client, forUpdate = false) {
    const conn = client || pool;
    const lock = forUpdate ? ' FOR UPDATE OF w' : '';
    const r = await conn.query(
      `SELECT w.*, ws.status_code, ws.status_id AS status_id_ref,
              ps.payment_code, v.voyage_status
       FROM waybills w
       JOIN waybill_statuses ws ON w.current_status_id = ws.status_id
       JOIN payment_statuses ps ON w.payment_status_id = ps.payment_id
       JOIN voyages v ON w.voyage_id = v.voyage_id
       WHERE w.waybill_id = $1${lock}`,
      [waybillId]
    );
    return r.rows[0] ? new Waybill(r.rows[0]) : null;
  }

  // Deterministic, secret-seeded bijection over 5-digit numbers: YY + 5 digits (e.g. 2613678).
  // Multiplier ends in {1,3,7,9} so gcd(mult, 100000) === 1 (zero collisions across 1..100000).
  static deriveSeededNumber(seq, yy) {
    const seedKey = process.env.WAYBILL_SEED_SECRET || JWT_SECRET;
    const digest = crypto.createHmac('sha256', seedKey).update(`waybill-seed-${yy}`).digest();
    const coprimeLastDigit = [1, 3, 7, 9][digest[2] & 3];
    const mult = ((digest.readUInt16BE(0) % 8999) + 1000) * 10 + coprimeLastDigit;
    const offset = digest.readUInt32BE(4) % 100000;
    const permuted = (Number(seq) * mult + offset) % 100000;
    return `${yy}${String(permuted).padStart(5, '0')}`;
  }

  // Generates a unique seeded 7-digit waybill ID: YYXXXXX (PHT year, serialized per tx)
  static async generateWaybillId(client) {
    await client.query('SELECT pg_advisory_xact_lock(20261212)');
    const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric' }).format(new Date());
    const yy = year.slice(-2);
    const countRes = await client.query(
      'SELECT COUNT(*)::INT AS cnt FROM waybills WHERE waybill_id ~ $1',
      [`^${yy}[0-9]{5}$`]
    );
    let seq = (countRes.rows[0]?.cnt || 0) + 1;
    for (let attempts = 0; attempts < 100000; attempts++) {
      const candidate = Waybill.deriveSeededNumber(seq + attempts, yy);
      const exists = await client.query('SELECT 1 FROM waybills WHERE waybill_id = $1', [candidate]);
      if (exists.rowCount === 0) return candidate;
    }
    throw Object.assign(new Error(`Yearly waybill capacity exhausted for 20${yy}.`), { statusCode: 409 });
  }

  // create(client, data) — accepts a transaction client for atomic booking
  static async create(client, data) {
    const conn = client || pool;
    const waybillId = await Waybill.generateWaybillId(conn);
    // Random code for public tracking — the sequential waybill_id must not be
    // the public-facing key (enumerable). DDL pending: waybills.public_tracking_code
    const publicTrackingCode = crypto.randomBytes(12).toString('hex');
    const r = await conn.query(
      `INSERT INTO waybills (
         waybill_id, public_tracking_code, voyage_id, shipper_id, consignee_id, current_status_id,
         payment_status_id, cargo_description, quantity, total_weight_kg,
         cargo_type, cargo_sqft, booked_rooms, freight_charge, vehicle_plate,
         payment_mode, official_receipt_no
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       RETURNING *`,
      [
        waybillId, publicTrackingCode, data.voyage_id, data.shipper_id, data.consignee_id,
        data.current_status_id, data.payment_status_id, data.cargo_description || null,
        data.quantity || 1, data.total_weight_kg || null, data.cargo_type,
        data.cargo_sqft, data.booked_rooms || 0, data.freight_charge ?? null,
        data.vehicle_plate || null, data.payment_mode, data.official_receipt_no || null
      ]
    );
    return new Waybill(r.rows[0]);
  }

  static async delete(waybillId, client) {
    const conn = client || pool;
    const r = await conn.query('DELETE FROM waybills WHERE waybill_id = $1', [waybillId]);
    return r.rowCount;
  }

  // computeFreight() from the class diagram
  computeFreight() {
    if (this.cargo_type === 'CONTAINER') {
      return FREIGHT_RATES.CONTAINER * (this.quantity || 1);
    }
    return FREIGHT_RATES[this.cargo_type] * Number(this.cargo_sqft || 0) + ROOM_RATE * (this.booked_rooms || 0);
  }

  // transitionStatus(newStatusId, userId, location, remarks) from the class diagram.
  // Locks the row, updates status, writes the log — one atomic transaction.
  // Pass `client` to join an outer transaction (used by gate check-in).
  async transitionStatus(newStatusId, userId, location, remarks, client) {
    const own = !client;
    const conn = client || (await pool.connect());
    try {
      if (own) await conn.query('BEGIN');

      const cur = await conn.query(
        `SELECT w.current_status_id, os.sequence_order AS old_seq
         FROM waybills w
         JOIN waybill_statuses os ON os.status_id = w.current_status_id
         WHERE w.waybill_id = $1 FOR UPDATE OF w`,
        [this.waybill_id]
      );
      if (cur.rows.length === 0) {
        throw Object.assign(new Error('Waybill not found'), { statusCode: 404 });
      }

      // Lifecycle guard: cargo never moves backwards in the lifecycle
      // (check-in/load legitimately skip EN_ROUTE/STAGED, so forward-only, not +1)
      const newSeq = (await conn.query(
        'SELECT sequence_order FROM waybill_statuses WHERE status_id = $1',
        [newStatusId]
      )).rows[0]?.sequence_order;
      if (newSeq == null) {
        throw Object.assign(new Error('Invalid status'), { statusCode: 400 });
      }
      if (Number(newSeq) <= Number(cur.rows[0].old_seq)) {
        throw Object.assign(
          new Error('Status can only move forward in the lifecycle.'), { statusCode: 409 }
        );
      }

      await conn.query(
        'UPDATE waybills SET current_status_id = $1 WHERE waybill_id = $2',
        [newStatusId, this.waybill_id]
      );

      const log = await WaybillStatusLog.create(conn, {
        waybill_id: this.waybill_id,
        updated_by_user: userId,
        previous_status_id: cur.rows[0].current_status_id,
        new_status_id: newStatusId,
        location_name: location,
        remarks
      });

      if (own) await conn.query('COMMIT');
      this.current_status_id = newStatusId;
      return log;
    } catch (err) {
      if (own) await conn.query('ROLLBACK');
      throw err;
    } finally {
      if (own) conn.release();
    }
  }
}

module.exports = Waybill;
