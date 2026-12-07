const express = require('express');
const PublicService = require('../services/publicService');
const TruckArrival = require('../models/TruckArrival');
const DriverLocationPing = require('../models/DriverLocationPing');

const router = express.Router();

// @route   GET /api/public/waybills/:trackingCode
// @desc    Public client tracking (no auth) — code issued at booking, not the sequential waybill ID
// @access  Public
router.get('/waybills/:trackingCode', async (req, res, next) => {
  try {
    const waybill = await PublicService.getWaybillByNumber(req.params.trackingCode);
    if (!waybill) {
      return res.status(404).json({ success: false, error: 'Waybill not found' });
    }
    res.json({ success: true, data: waybill });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/public/track/:token
// @desc    Driver tracking link target (expiring temp token from gate check-in)
// @access  Public (token-gated)
router.get('/track/:token', async (req, res, next) => {
  try {
    const arrival = await TruckArrival.findByValidToken(req.params.token);
    if (!arrival) {
      return res.status(404).json({ success: false, error: 'Tracking link is invalid or has expired.' });
    }

    const data = await PublicService.getTrackingInfo(arrival);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/public/track/:token/pings
// @desc    Ingest driver telemetry: browser GPS ({latitude, longitude}) or SMS reply ({sms_text})
// @access  Public (token-gated)
router.post('/track/:token/pings', async (req, res, next) => {
  try {
    const arrival = await TruckArrival.findByValidToken(req.params.token);
    if (!arrival) {
      return res.status(404).json({ success: false, error: 'Tracking link is invalid or has expired.' });
    }

    const { latitude, longitude, sms_text: smsText } = req.body;
    let pingType;
    let lat = latitude;
    let lng = longitude;
    let raw = null;

    if (smsText !== undefined) {
      // 2-way SMS fallback: parse the reply text into coordinates
      const parsed = DriverLocationPing.processSmsReply(smsText);
      if (!parsed) {
        return res.status(400).json({ success: false, error: 'Could not parse coordinates from SMS reply. Send: "LAT <value> LNG <value>"' });
      }
      pingType = 'SMS_FALLBACK';
      lat = parsed.latitude;
      lng = parsed.longitude;
      raw = smsText;
    } else {
      if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return res.status(400).json({ success: false, error: 'Numeric latitude (-90..90) and longitude (-180..180) are required.' });
      }
      pingType = 'GPS_LINK';
    }

    // BASE telemetry: single insert, no transaction, failures are non-fatal to core tables
    const ping = await DriverLocationPing.create(null, {
      arrival_id: arrival.arrival_id,
      ping_type: pingType,
      latitude: lat,
      longitude: lng,
      raw_sms_text: raw
    });

    res.status(201).json({ success: true, data: { ping_id: ping.ping_id, ping_type: ping.ping_type }, message: 'Location received' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
