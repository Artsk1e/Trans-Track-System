const express = require('express');
const ExecutiveService = require('../services/executiveService');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (value.startsWith('0000')) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// @route   GET /api/executive/summary
// @desc    Executive dashboard summary (read-only)
// @access  EXECUTIVE, ADMIN
router.get(
  '/summary',
  authenticateToken,
  authorizeRoles('EXECUTIVE', 'ADMIN'),
  async (req, res, next) => {
    try {
      const { from = null, to = null } = req.query;
      if (from !== null && !isValidDate(from)) {
        return res.status(400).json({ success: false, error: 'from must be a valid YYYY-MM-DD date.' });
      }
      if (to !== null && !isValidDate(to)) {
        return res.status(400).json({ success: false, error: 'to must be a valid YYYY-MM-DD date.' });
      }
      if (from && to && from > to) {
        return res.status(400).json({ success: false, error: 'from must be on or before to.' });
      }

      const metrics = await ExecutiveService.getOperationalMetrics({ from, to });
      res.json({ success: true, data: metrics });
    } catch (err) {
      next(err);
    }
  }
);

// Legacy alias from previous /api/operations/metrics
router.get(
  '/metrics',
  authenticateToken,
  authorizeRoles('EXECUTIVE', 'ADMIN'),
  async (req, res, next) => {
    try {
      const metrics = await ExecutiveService.getOperationalMetrics();
      res.json({ success: true, data: metrics });
    } catch (err) {
      next(err);
    }
  }
);

// @route   GET /api/executive/voyages/:id/capacity
// @desc    Capacity drill-down per voyage
// @access  EXECUTIVE, ADMIN
router.get(
  '/voyages/:id/capacity',
  authenticateToken,
  authorizeRoles('EXECUTIVE', 'ADMIN'),
  async (req, res, next) => {
    try {
      const capacity = await ExecutiveService.getVoyageCapacity(req.params.id);
      if (!capacity) {
        return res.status(404).json({ success: false, error: 'Voyage not found' });
      }
      res.json({ success: true, data: capacity });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
