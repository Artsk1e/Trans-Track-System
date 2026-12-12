const express = require('express');
const engine = require('../services/autoDeductionEngine');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// @route   POST /api/waybills
// @desc    Generate a waybill: auto-deducts voyage capacity atomically
// @access  ADMIN (legacy GATE_CLERK aliased in authMiddleware)
router.post(
  '/',
  authenticateToken,
  authorizeRoles('ADMIN'),
  async (req, res, next) => {
    try {
      const {
        voyage_id, shipper_id, consignee_id, cargo_description,
        quantity, total_weight_kg, cargo_type, cargo_sqft, booked_rooms,
        freight_charge, vehicle_plate, payment_mode, official_receipt_no,
        payment_status_code, location_name
      } = req.body;

      // Trust-boundary validation
      if (!voyage_id || !shipper_id || !consignee_id || !cargo_type || cargo_sqft == null) {
        return res.status(400).json({
          success: false,
          error: 'voyage_id, shipper_id, consignee_id, cargo_type and cargo_sqft are required.'
        });
      }
      if (!['ROLLING_CARGO', 'LOOSE_CARGO', 'CONTAINER'].includes(cargo_type)) {
        return res.status(400).json({
          success: false,
          error: 'cargo_type must be ROLLING_CARGO, LOOSE_CARGO or CONTAINER.'
        });
      }
      const sqftNum = Number(cargo_sqft);
      if (!Number.isFinite(sqftNum) || sqftNum <= 0) {
        return res.status(400).json({ success: false, error: 'cargo_sqft must be a positive number.' });
      }
      if (String(shipper_id) === String(consignee_id)) {
        return res.status(400).json({ success: false, error: 'Shipper and consignee must be different companies.' });
      }
      if (booked_rooms != null && (!Number.isFinite(Number(booked_rooms)) || Number(booked_rooms) < 0)) {
        return res.status(400).json({ success: false, error: 'booked_rooms must be a non-negative number.' });
      }
      if (quantity != null && (!Number.isInteger(Number(quantity)) || Number(quantity) < 1)) {
        return res.status(400).json({ success: false, error: 'quantity must be a positive integer.' });
      }
      if (total_weight_kg != null && (!Number.isFinite(Number(total_weight_kg)) || Number(total_weight_kg) < 0)) {
        return res.status(400).json({ success: false, error: 'total_weight_kg must be a non-negative number.' });
      }
      if (freight_charge != null && (!Number.isFinite(Number(freight_charge)) || Number(freight_charge) < 0)) {
        return res.status(400).json({ success: false, error: 'freight_charge must be a non-negative number.' });
      }
      if (payment_mode != null && !['PREPAID', 'COLLECT', 'ACCOUNT'].includes(payment_mode)) {
        return res.status(400).json({ success: false, error: 'payment_mode must be PREPAID, COLLECT or ACCOUNT.' });
      }
      if (payment_status_code != null && !['UNPAID', 'PARTIAL', 'PAID'].includes(payment_status_code)) {
        return res.status(400).json({ success: false, error: 'payment_status_code must be UNPAID, PARTIAL or PAID.' });
      }
      if (payment_status_code === 'PAID' && (!official_receipt_no || !String(official_receipt_no).trim())) {
        return res.status(400).json({ success: false, error: 'official_receipt_no is required when booking as PAID.' });
      }

      const result = await engine.bookWaybill({
        voyage_id, shipper_id, consignee_id, cargo_description,
        quantity, total_weight_kg, cargo_type, cargo_sqft, booked_rooms: booked_rooms || 0,
        freight_charge, vehicle_plate, payment_mode: payment_mode || 'COLLECT', official_receipt_no,
        payment_status_code, location_name, created_by_user: req.user.user_id
      });

      res.status(201).json({
        success: true,
        message: 'Waybill generated and capacity deducted',
        data: {
          waybill_id: result.waybill.waybill_id,
          status: 'BOOKED',
          public_tracking_code: result.waybill.public_tracking_code,
          remaining_sqft: result.remaining_voyage_capacity.remaining_sqft,
          remaining_rooms: result.remaining_voyage_capacity.remaining_rooms
        }
      });
    } catch (err) {
      if (err.code === '23503') {
        // FK violation: voyage/shipper/consignee does not exist
        return res.status(400).json({ success: false, error: 'Referenced voyage or client does not exist.' });
      }
      if (err.statusCode) {
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      next(err);
    }
  }
);

// @route   POST /api/waybills/:id/cancel
// @desc    Cancel a BOOKED waybill: restores voyage capacity atomically
// @access  ADMIN (legacy GATE_CLERK aliased in authMiddleware)
router.post(
  '/:id/cancel',
  authenticateToken,
  authorizeRoles('ADMIN'),
  async (req, res, next) => {
    try {
      const result = await engine.cancelWaybill(req.params.id, req.user.user_id);
      res.json({
        success: true,
        message: 'Waybill cancelled and capacity restored',
        data: result
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      next(err);
    }
  }
);

module.exports = router;
