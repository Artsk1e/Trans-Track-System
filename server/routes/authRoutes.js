const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const { JWT_SECRET } = require('../config');

const router = express.Router();

// @route   POST /api/auth/register
// @desc    Register a new user (ADMIN only — bootstrap users come from schema seeds)
// @access  Private (ADMIN)
router.post(
  '/register',
  authenticateToken,
  authorizeRoles('ADMIN'),
  [
    body('username', 'Username is required').trim().notEmpty().isLength({ max: 50 }),
    body('password', 'Password must be at least 10 characters long').isLength({ min: 10 }),
    body('first_name', 'First name is required').trim().notEmpty().isLength({ max: 50 }),
    body('last_name', 'Last name is required').trim().notEmpty().isLength({ max: 50 }),
    body('role', 'Role must be ADMIN or EXECUTIVE').isIn(['EXECUTIVE', 'ADMIN'])
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg, errors: errors.array() });
    }

    try {
      const { username, password, first_name, last_name, role } = req.body;

      // Check if user already exists
      const existingUser = await User.findByUsername(username);
      if (existingUser) {
        return res.status(400).json({ success: false, error: 'Username is already taken.' });
      }

      // Hash password securely
      const saltRounds = 10;
      const password_hash = await bcrypt.hash(password, saltRounds);

      // Create user
      const newUser = await User.create({
        username,
        password_hash,
        first_name,
        last_name,
        role
      });

      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: newUser
      });
    } catch (err) {
      next(err);
    }
  }
);

// @route   POST /api/auth/login
// @desc    Authenticate user & get token
// @access  Public
router.post(
  '/login',
  async (req, res, next) => {
    try {
      // Support username param (clients authenticate via waybill tracking codes, not login)
      const identifier = req.body.username;
      const { password } = req.body;

      if (!identifier || !password) {
        return res.status(400).json({ success: false, error: 'Username and password are required.' });
      }

      // Find user by username
      const user = await User.findByUsername(identifier);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Invalid credentials.' });
      }

      // Verify password
      const isMatch = await bcrypt.compare(password, user.password_hash);
      if (!isMatch) {
        return res.status(401).json({ success: false, error: 'Invalid credentials.' });
      }

      // Create JWT Payload
      const payload = {
        user_id: user.user_id,
        username: user.username,
        role: user.role
      };

      // Sign Token (Expires in 8 hours for shift convenience)
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });

      res.json({
        success: true,
        message: 'Login successful',
        token,
        data: {
          accessToken: token,
          user: {
            id: user.user_id,
            user_id: user.user_id,
            username: user.username,
            first_name: user.first_name,
            last_name: user.last_name,
            full_name: `${user.first_name} ${user.last_name}`,
            role: user.role
          }
        },
        user: {
          user_id: user.user_id,
          username: user.username,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
