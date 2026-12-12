const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const TEST_PORT = 5059;
let serverProc;

function request(method, path, { token, body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path,
        method,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          Origin: 'http://localhost:5173',
          ...headers
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(raw); } catch {}
          resolve({ status: res.statusCode, headers: res.headers, json, raw });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

before(async () => {
  serverProc = spawn('node', ['server/server.js'], {
    env: { ...process.env, PORT: String(TEST_PORT), CLIENT_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  for (let i = 0; i < 30; i++) {
    try {
      await request('GET', '/api/public/voyages');
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error('Test server failed to start');
});

after(() => {
  if (serverProc) serverProc.kill();
});

describe('Security, Rate Limiting & API Contracts', () => {
  it('returns 401 (not 403) when JWT is expired or invalid so client clears stale session', async () => {
    const res = await request('GET', '/api/gate/waybills', { token: 'invalid.jwt.token' });
    assert.equal(res.status, 401);
  });

  it('enforces a dedicated stricter rate limit (<= 30 req / 15m) on POST /api/auth/login', async () => {
    const res = await request('POST', '/api/auth/login', { body: { username: '', password: '' } });
    const limit = Number(res.headers['ratelimit-limit']);
    assert.ok(Number.isFinite(limit) && limit > 0 && limit <= 30, `Expected login rate limit <= 30, got ${res.headers['ratelimit-limit']}`);
  });

  it('restricts CORS allow-origin instead of wildcard * when origin matches local dev client', async () => {
    const res = await request('GET', '/api/public/voyages');
    assert.notEqual(res.headers['access-control-allow-origin'], '*');
    assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5173');
  });

  it('respects X-Forwarded-For behind a single reverse proxy (trust proxy = 1) for rate limiting', async () => {
    const ipA = await request('GET', '/api/public/voyages', { headers: { 'X-Forwarded-For': '203.0.113.10' } });
    const ipB = await request('GET', '/api/public/voyages', { headers: { 'X-Forwarded-For': '203.0.113.11' } });
    assert.equal(ipA.status, 200);
    assert.equal(ipB.status, 200);
    // Fresh IP B should have full remaining quota (limit - 1), independent of earlier test requests
    const limit = Number(ipB.headers['ratelimit-limit']);
    const remaining = Number(ipB.headers['ratelimit-remaining']);
    assert.equal(remaining, limit - 1);
  });
});
