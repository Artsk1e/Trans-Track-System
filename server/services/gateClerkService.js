const pool = require('../db');
const Waybill = require('../models/Waybill');
const TruckArrival = require('../models/TruckArrival');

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
    return pool.withTransaction(async (client) => {
      const waybill = await Waybill.findWithStatus(waybillId, client, true);
      if (!waybill) {
        throw Object.assign(new Error('Waybill not found'), { statusCode: 404 });
      }
      // Only cargo awaiting gate arrival (BOOKED or EN_ROUTE) can check in
      if (!['BOOKED', 'EN_ROUTE'].includes(waybill.status_code)) {
        throw Object.assign(new Error('Only BOOKED or EN_ROUTE waybills can be checked in.'), { statusCode: 409 });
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

      return arrival;
    }, gateClerkId);
  },

  async updateWaybillStatus(waybillId, statusCode, userId) {
    const normalizedStatus = String(statusCode).toUpperCase();
    if (normalizedStatus === 'GATE_CHECKED_IN') {
      throw Object.assign(
        new Error('Gate check-in must be recorded via POST /api/gate/check-in.'),
        { statusCode: 400 }
      );
    }

    return pool.withTransaction(async (client) => {
      const waybill = await Waybill.findWithStatus(waybillId, client, true);
      if (!waybill) {
        throw Object.assign(new Error('Waybill not found'), { statusCode: 404 });
      }

      const statusRes = await client.query(
        'SELECT status_id FROM waybill_statuses WHERE status_code = $1',
        [normalizedStatus]
      );
      if (statusRes.rows.length === 0) {
        throw Object.assign(new Error('Invalid status code'), { statusCode: 400 });
      }

      if (
        (normalizedStatus === 'IN_TRANSIT' || normalizedStatus === 'DELIVERED') &&
        !['DEPARTED', 'ARRIVED'].includes(waybill.voyage_status)
      ) {
        throw Object.assign(
          new Error(`Cannot mark as ${normalizedStatus} while voyage is ${waybill.voyage_status}.`),
          { statusCode: 409 }
        );
      }

      // Payment lifecycle rules (CONCERNS_AND_SYSTEM_ANALYSIS §7):
      // - PREPAID must be PAID before LOADED
      // - DELIVERED requires PAID unless payment_mode is ACCOUNT
      const isSettled = waybill.payment_code === 'PAID';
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

      await waybill.transitionStatus(
        statusRes.rows[0].status_id, userId, null, `Status updated to ${normalizedStatus}`, client
      );
      return { waybill_id: waybillId, status: normalizedStatus };
    }, userId);
  },

  async updatePaymentStatus(waybillId, paymentStatusCode, userId, officialReceiptNo) {
    const normalizedCode = String(paymentStatusCode).toUpperCase();
    const PAYMENT_TRANSITIONS = {
      UNPAID: ['PARTIAL', 'PAID'],
      PARTIAL: ['PAID', 'REFUNDED'],
      PAID: ['REFUNDED'],
      REFUNDED: []
    };

    return pool.withTransaction(async (client) => {
      const psRes = await client.query(
        'SELECT payment_id, payment_name FROM payment_statuses WHERE payment_code = $1',
        [normalizedCode]
      );
      if (psRes.rows.length === 0) {
        throw Object.assign(new Error('Invalid payment status code'), { statusCode: 400 });
      }
      const { payment_id: paymentId, payment_name: paymentName } = psRes.rows[0];

      const waybill = await Waybill.findWithStatus(waybillId, client, true);
      if (!waybill) {
        throw Object.assign(new Error('Waybill not found'), { statusCode: 404 });
      }
      if (waybill.payment_code !== normalizedCode) {
        const allowed = PAYMENT_TRANSITIONS[waybill.payment_code] || [];
        if (!allowed.includes(normalizedCode)) {
          throw Object.assign(
            new Error(`Cannot transition payment status from ${waybill.payment_code} to ${normalizedCode}.`),
            { statusCode: 409 }
          );
        }
        if (normalizedCode === 'REFUNDED' && waybill.status_code === 'DELIVERED') {
          throw Object.assign(
            new Error('Cannot refund payment after cargo has been DELIVERED.'),
            { statusCode: 409 }
          );
        }
      }

      const trimmedOr = officialReceiptNo ? String(officialReceiptNo).trim() : null;
      const res = await client.query(
        `UPDATE waybills
         SET payment_status_id = $1,
             official_receipt_no = COALESCE($2, official_receipt_no)
         WHERE waybill_id = $3
         RETURNING *`,
        [paymentId, trimmedOr, waybillId]
      );
      return {
        ...res.rows[0],
        payment_status: paymentName,
        payment_status_code: normalizedCode
      };
    }, userId);
  }
};

module.exports = GateClerkService;
