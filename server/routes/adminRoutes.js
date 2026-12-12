const express = require('express');
const AdminService = require('../services/adminService');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// @route   GET /api/admin/users
// @desc    List all users
// @access  ADMIN
router.get(
  '/users',
  authenticateToken,
  authorizeRoles('ADMIN'),
  async (req, res, next) => {
    try {
      const users = await AdminService.getUsers();
      res.json({ success: true, count: users.length, data: users });
    } catch (err) {
      next(err);
    }
  }
);

// @route   GET /api/admin/audit-logs
// @desc    Query audit logs (optional ?table= &limit=)
// @access  ADMIN
router.get(
  '/audit-logs',
  authenticateToken,
  authorizeRoles('ADMIN'),
  async (req, res, next) => {
    try {
      const parsedLimit = Number(req.query.limit);
      const safeLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(Math.trunc(parsedLimit), 200) : 50;
      const logs = await AdminService.getAuditLogs(req.query.table, safeLimit);
      res.json({ success: true, count: logs.length, data: logs });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
