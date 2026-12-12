const express = require('express');
const PublicService = require('../services/publicService');

const router = express.Router();

// @route   GET /api/public/waybills/:query
// @desc    Public client tracking (no auth) — accepts either the waybill number
//          (WB-YYYY-NNNNNN) or the 24-hex tracking code issued at booking
// @access  Public
router.get('/waybills/:query', async (req, res, next) => {
  try {
    const waybill = await PublicService.getWaybillByNumber(req.params.query);
    if (!waybill) {
      return res.status(404).json({ success: false, error: 'Waybill not found' });
    }
    res.json({ success: true, data: waybill });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/public/voyages
// @desc    Public upcoming and active vessel schedules (no auth)
// @access  Public
router.get('/voyages', async (req, res, next) => {
  try {
    const voyages = await PublicService.getPublicVoyages();
    res.json({ success: true, count: voyages.length, data: voyages });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
