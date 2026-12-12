const pool = require('../db');
const Waybill = require('../models/Waybill');
const WaybillStatusLog = require('../models/WaybillStatusLog');
const TruckArrival = require('../models/TruckArrival');
const Voyage = require('../models/Voyage');

// Service for Admin Operations (and legacy Gate Clerk alias) — orchestrates Waybill and TruckArrival
const GateClerkService = {
  async getWaybills(status) {
    // Queries the secure view and resolves shipper/consignee company names
    let query = `
      SELECT
        vw.waybill_id,
        vw.voyage_number,
        vw.departure,
        vw.shipper_id,
        vw.consignee_id,
        vw.current_status,
        vw.payment_status,
        vw.payment_status_code,
        vw.payment_mode,
        vw.cargo_type,
        vw.cargo_sqft,
        vw.freight_charge,
        vw.vehicle_plate,
        vw.gate_checkin_time,
        COALESCE(sc.company_name, sc.contact_person) AS shipper_name,
        COALESCE(cc.company_name, cc.contact_person) AS consignee_name
      FROM v_gate_clerk_waybills vw
      LEFT JOIN clients sc ON vw.shipper_id = sc.client_id
      LEFT JOIN clients cc ON vw.consignee_id = cc.client_id
    `;
    const values = [];
    if (status) {
      query += ' WHERE vw.current_status = $1';
      values.push(status);
    }
    query += ' ORDER BY vw.waybill_id DESC';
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
    const statusRes = await pool.query(
      'SELECT status_id FROM waybill_statuses WHERE status_code = $1',
      [normalizedStatus]
    );
    if (statusRes.rows.length === 0) {
      throw Object.assign(new Error('Invalid status code'), { statusCode: 400 });
    }

    // Payment lifecycle rules (CONCERNS_AND_SYSTEM_ANALYSIS §7):
    // - PREPAID must be PAID before LOADED
    // - DELIVERED requires PAID unless payment_mode is ACCOUNT
    if (normalizedStatus === 'LOADED' || normalizedStatus === 'DELIVERED') {
      const payRes = await pool.query(
        'SELECT payment_code FROM payment_statuses WHERE payment_id = $1',
        [waybill.payment_status_id]
      );
      const paymentCode = payRes.rows[0]?.payment_code;
      const isSettled = paymentCode === 'PAID';
      const isAccount = waybill.payment_mode === 'ACCOUNT';

      if (normalizedStatus === 'LOADED' && waybill.payment_mode === 'PREPAID' && !isSettled) {
        throw Object.assign(new Error('Prepaid waybills must be marked PAID before loading.'), { statusCode: 409 });
      }
      if (normalizedStatus === 'DELIVERED' && !isSettled && !isAccount) {
        throw Object.assign(
          new Error('Cannot mark as DELIVERED: payment must be PAID or the waybill must be on ACCOUNT terms.'),
          { statusCode: 409 }
        );
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL app.user_id = '${parseInt(userId, 10) || ''}'`);
      await waybill.transitionStatus(
        statusRes.rows[0].status_id, userId, null, `Status updated to ${normalizedStatus}`, client
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return { waybill_id: waybillId, status: normalizedStatus };
  },

  async updatePaymentStatus(waybillId, paymentStatusCode, userId) {
    const normalizedCode = String(paymentStatusCode).toUpperCase();
    const psRes = await pool.query(
      'SELECT payment_id, payment_name FROM payment_statuses WHERE payment_code = $1',
      [normalizedCode]
    );
    if (psRes.rows.length === 0) {
      throw Object.assign(new Error('Invalid payment status code'), { statusCode: 400 });
    }
    const { payment_id: paymentId, payment_name: paymentName } = psRes.rows[0];

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL app.user_id = '${parseInt(userId, 10) || ''}'`);
      const res = await client.query(
        'UPDATE waybills SET payment_status_id = $1 WHERE waybill_id = $2 RETURNING *',
        [paymentId, waybillId]
      );
      if (res.rowCount === 0) {
        throw Object.assign(new Error('Waybill not found'), { statusCode: 404 });
      }
      await client.query('COMMIT');
      return {
        ...res.rows[0],
        payment_status: paymentName,
        payment_status_code: normalizedCode
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
};

module.exports = GateClerkService;
