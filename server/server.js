const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();
const pool = require('./db');

// Fail fast in production on a missing/placeholder JWT secret
const isProd = process.env.NODE_ENV === 'production';
if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes('change_this') || process.env.JWT_SECRET.includes('super_secret'))) {
  console.error('FATAL: JWT_SECRET must be set to a strong value in production (openssl rand -hex 32).');
  process.exit(1);
}

const app = express();

// Trust single reverse-proxy hop (Render/Railway/Nginx) so rate limiting buckets per client IP
app.set('trust proxy', 1);

// 1. Security Headers via Helmet
app.use(helmet());

// 2. CORS configuration (explicit allowlist instead of wildcard *)
const allowedOrigins = process.env.CLIENT_URL
  ? process.env.CLIENT_URL.split(',').map((origin) => origin.trim()).filter(Boolean)
  : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173'];

app.use(cors({
  origin: allowedOrigins,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// 3. Rate Limiting (Prevent Brute-Force & DDoS)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Generous for a 6-user office; restart clears the in-memory counter in dev
  skip: (req) => req.path === '/auth/login',
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests from this IP, please try again after 15 minutes.' }
});
app.use('/api/', limiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 25, // Strict brute-force cap on failed login attempts per IP
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many login attempts from this IP, please try again after 15 minutes.' }
});
app.use('/api/auth/login', authLimiter);

// 4. Body parsing middleware
app.use(express.json({ limit: '100kb' }));

const authRoutes = require('./routes/authRoutes');
const gateRoutes = require('./routes/gateRoutes');
const operationsRoutes = require('./routes/operationsRoutes');
const executiveRoutes = require('./routes/executiveRoutes');
const adminRoutes = require('./routes/adminRoutes');
const publicRoutes = require('./routes/publicRoutes');
const waybillRoutes = require('./routes/waybillRoutes');
const masterRoutes = require('./routes/masterRoutes');
// ...
app.use('/api/auth', authRoutes);
app.use('/api/gate', gateRoutes);
app.use('/api/operations', operationsRoutes);
app.use('/api/executive', executiveRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/waybills', waybillRoutes);
app.use('/api/master', masterRoutes);


// Centralized Error Handling Middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    error: process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Trans-Track secure server running on port ${PORT}`);
});
