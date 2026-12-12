const express = require('express');
const GateClerkService = require('../services/gateClerkService');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// @route   GET /api/gate/waybills
// @desc    Get waybills for gate processing (optional ?status= filter)
// @access  ADMIN (GATE_CLERK kept as legacy alias)
router.get(
  '/waybills',
  authenticateToken,
  authorizeRoles('ADMIN', 'GATE_CLERK'),
  async (req, res, next) => {
    try {
      const waybills = await GateClerkService.getWaybills(req.query.status);
      res.json({ success: true, count: waybills.length, data: waybills });
    } catch (err) {
      next(err);
    }
  }
);

// @route   POST /api/gate/check-in
// @desc    Register a new truck arrival at the gate (single-entry constraint)
// @access  ADMIN (GATE_CLERK kept as legacy alias)
router.post(
  '/check-in',
  authenticateToken,
  authorizeRoles('ADMIN', 'GATE_CLERK'),
  async (req, res, next) => {
    try {
      const { waybill_id, driver_phone } = req.body;
      const gate_clerk_id = req.user.user_id;

      if (!waybill_id) {
        return res.status(400).json({ success: false, error: 'Waybill ID is required.' });
      }

      const normalizedPhone = typeof driver_phone === 'string' && driver_phone.trim() ? driver_phone.trim() : 'N/A';
      const arrival = await GateClerkService.checkInTruck(waybill_id, gate_clerk_id, normalizedPhone);
      res.status(201).json({ success: true, message: 'Truck checked in successfully', data: arrival });
    } catch (err) {
      if (err.code === '23505') {
        // unique_violation: duplicate check-in (single-entry gate constraint)
        return res.status(409).json({ success: false, error: 'Truck already checked in for this waybill.' });
      }
      if (err.statusCode) {
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      next(err);
    }
  }
);

// @route   PATCH /api/gate/waybills/:id/status
// @desc    Update a waybill status
// @access  ADMIN (GATE_CLERK kept as legacy alias)
router.patch(
  '/waybills/:id/status',
  authenticateToken,
  authorizeRoles('ADMIN', 'GATE_CLERK'),
  async (req, res, next) => {
    try {
      const { status } = req.body;
      if (!status) {
        return res.status(400).json({ success: false, error: 'Status is required.' });
      }
      const result = await GateClerkService.updateWaybillStatus(req.params.id, status, req.user.user_id);
      res.json({ success: true, data: result });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      next(err);
    }
  }
);

// @route   PATCH /api/gate/waybills/:id/payment
// @desc    Update waybill payment status
// @access  ADMIN (GATE_CLERK kept as legacy alias)
router.patch(
  '/waybills/:id/payment',
  authenticateToken,
  authorizeRoles('ADMIN', 'GATE_CLERK'),
  async (req, res, next) => {
    try {
      const { payment_status } = req.body;
      if (!payment_status) {
        return res.status(400).json({ success: false, error: 'payment_status is required.' });
      }
      const updated = await GateClerkService.updatePaymentStatus(req.params.id, payment_status);
      res.json({ success: true, message: 'Payment status updated', data: updated });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      next(err);
    }
  }
);

module.exports = router;
