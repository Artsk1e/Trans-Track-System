const pool = require('../db');
const Waybill = require('../models/Waybill');
const WaybillStatusLog = require('../models/WaybillStatusLog');
const TruckArrival = require('../models/TruckArrival');
const Voyage = require('../models/Voyage');

// Service for Gate Clerk Role — orchestrates Waybill and TruckArrival domain objects
const GateClerkService = {
  async getWaybills(status) {
    // Queries the secure view instead of direct table
    let query = 'SELECT * FROM v_gate_clerk_waybills';
    const values = [];
    if (status) {
      query += ' WHERE current_status = $1';
      values.push(status);
    }
    const result = await pool.query(query, values);
    return result.rows;
  },

  async checkInTruck(waybillId, gateClerkId) {
    // Atomic check-in: insert truck_arrivals + update waybill status
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Attribute audit-trigger rows to the acting user (schema/audit_triggers.sql)
      await client.query(`SET LOCAL app.user_id = '${parseInt(gateClerkId, 10) || ''}'`);

      const waybill = await Waybill.findWithStatus(waybillId);
      if (!waybill) {
        throw Object.assign(new Error('Waybill not found'), { statusCode: 404 });
      }
      // Only cargo still awaiting gate processing can check in
      if (waybill.status_code !== 'BOOKED') {
        throw Object.assign(new Error('Only BOOKED waybills can be checked in.'), { statusCode: 409 });
      }

      // Single-entry gate constraint: unique waybill_id in truck_arrivals enforces 1:1
      const arrival = await TruckArrival.create(client, {
        waybill_id: waybill.waybill_id,
        gate_clerk_id: gateClerkId
      });

      const newStatusId = (await client.query(
        'SELECT status_id FROM waybill_statuses WHERE status_code = $1',
        ['GATE_CHECKED_IN']
      )).rows[0]?.status_id;

      if (newStatusId) {
        await waybill.transitionStatus(
          newStatusId, gateClerkId, 'Port Gate', 'Gate check-in completed', client
        );
      }

      await client.query('COMMIT');
      return arrival;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async updateWaybillStatus(waybillId, statusCode, userId) {
    const waybill = await Waybill.findWithStatus(waybillId);
    if (!waybill) {
      throw Object.assign(new Error('Waybill not found'), { statusCode: 404 });
    }

    const normalizedStatus = String(statusCode).toUpperCase();

    // Delivery gate: cargo is never released unless fully paid or on ACCOUNT terms
    if (normalizedStatus === 'DELIVERED') {
      const payment = await pool.query(
        `SELECT ps.payment_code
         FROM waybills w
         JOIN payment_statuses ps ON w.payment_status_id = ps.payment_id
         WHERE w.waybill_id = $1`,
        [waybillId]
      );
      const paymentCode = payment.rows[0]?.payment_code;
      if (paymentCode !== 'PAID' && waybill.payment_mode !== 'ACCOUNT') {
        throw Object.assign(
          new Error('Cannot mark as DELIVERED: payment must be PAID or the waybill must be on ACCOUNT terms.'),
          { statusCode: 409 }
        );
      }
    }

    const statusRes = await pool.query(
      'SELECT status_id FROM waybill_statuses WHERE status_code = $1',
      [normalizedStatus]
    );
    if (statusRes.rows.length === 0) {
      throw Object.assign(new Error('Invalid status code'), { statusCode: 400 });
    }

    if (statusCode === 'LOADED' || statusCode === 'DELIVERED') {
      const payRes = await pool.query(
        'SELECT payment_code FROM payment_statuses WHERE payment_id = $1',
        [waybill.payment_status_id]
      );
      const paymentCode = payRes.rows[0]?.payment_code;
      const isSettled = paymentCode === 'PAID';
      const isAccount = waybill.payment_mode === 'ACCOUNT';

      if (statusCode === 'LOADED' && waybill.payment_mode === 'PREPAID' && !isSettled) {
        throw Object.assign(new Error('Prepaid waybills must be marked PAID before loading.'), { statusCode: 409 });
      }
      if (statusCode === 'DELIVERED' && !isSettled && !isAccount) {
        throw Object.assign(new Error('Waybill must be marked PAID before delivery (unless on ACCOUNT terms).'), { statusCode: 409 });
      }
    }

    await waybill.transitionStatus(
      statusRes.rows[0].status_id, userId, null, `Status updated to ${normalizedStatus}`
    );
    return { waybill_id: waybillId, status: normalizedStatus };
  },

  async updatePaymentStatus(waybillId, paymentStatusCode) {
    const psRes = await pool.query('SELECT payment_id FROM payment_statuses WHERE payment_code = $1', [paymentStatusCode]);
    if (psRes.rows.length === 0) {
      throw Object.assign(new Error('Invalid payment status code'), { statusCode: 400 });
    }
    const paymentId = psRes.rows[0].payment_id;
    const res = await pool.query('UPDATE waybills SET payment_status_id = $1 WHERE waybill_id = $2 RETURNING *', [paymentId, waybillId]);
    if (res.rowCount === 0) {
      throw Object.assign(new Error('Waybill not found'), { statusCode: 404 });
    }
    return res.rows[0];
  }
};

module.exports = GateClerkService;
