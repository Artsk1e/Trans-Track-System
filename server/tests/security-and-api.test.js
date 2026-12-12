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

  it('refuses to start in non-production when JWT_SECRET is weak or placeholder', async () => {
    const exitCode = await new Promise((resolve) => {
      const proc = spawn('node', ['server/server.js'], {
        env: {
          ...process.env,
          NODE_ENV: 'development',
          PORT: '5060',
          JWT_SECRET: 'super_secret_jwt_key_trans_track'
        },
        stdio: 'ignore'
      });
      const timer = setTimeout(() => {
        proc.kill();
        resolve(0);
      }, 1500);
      proc.on('exit', (code) => {
        clearTimeout(timer);
        resolve(code ?? 1);
      });
    });
    assert.notEqual(exitCode, 0, 'Server must exit non-zero when JWT_SECRET is a placeholder or < 32 chars');
  });

  it('enforces a dedicated rate limit (<= 30 req / 15m) on GET /api/public/waybills/:id (3.3)', async () => {
    const res = await request('GET', '/api/public/waybills/2600000', {
      headers: { 'X-Forwarded-For': '203.0.113.55' }
    });
    const limit = Number(res.headers['ratelimit-limit']);
    assert.ok(Number.isFinite(limit) && limit > 0 && limit <= 30, `Expected public tracking rate limit <= 30, got ${res.headers['ratelimit-limit']}`);
  });

  it('generates seeded non-sequential YYXXXXX waybill numbers with zero collisions (3.3)', () => {
    const Waybill = require('../models/Waybill');
    assert.equal(typeof Waybill.deriveSeededNumber, 'function');
    const seen = new Set();
    for (let seq = 1; seq <= 2000; seq++) {
      const id = Waybill.deriveSeededNumber(seq, '26');
      assert.match(id, /^26\d{5}$/);
      assert.ok(!seen.has(id), `Collision at seq ${seq}: ${id}`);
      seen.add(id);
    }
    const first = Number(Waybill.deriveSeededNumber(1, '26'));
    const second = Number(Waybill.deriveSeededNumber(2, '26'));
    assert.notEqual(second - first, 1, 'Seeded waybill IDs must not increment sequentially by 1');
  });

  it('removes POST /api/auth/refresh so tokens cannot be refreshed indefinitely (3.4)', async () => {
    const res = await request('POST', '/api/auth/refresh', { body: { token: 'anything' } });
    assert.equal(res.status, 404);
  });

  it('strips password_hash from audit logs and clamps limit <= 200 (3.5)', async () => {
    require('../config');
    const adminToken = jwt.sign({ user_id: 1, username: 'admin', role: 'ADMIN' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const res = await request('GET', '/api/admin/audit-logs?table=users&limit=5000', { token: adminToken });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json?.data));
    assert.ok(res.json.data.length <= 200);
    for (const row of res.json.data) {
      assert.equal(row.new_data?.password_hash, undefined);
      assert.equal(row.old_data?.password_hash, undefined);
    }
  });

  it('rejects invalid cargo_type and non-numeric cargo_sqft on POST /api/waybills with 400 (3.6)', async () => {
    require('../config');
    const adminToken = jwt.sign({ user_id: 1, username: 'admin', role: 'ADMIN' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const res = await request('POST', '/api/waybills', {
      token: adminToken,
      body: {
        voyage_id: 1,
        shipper_id: 1,
        consignee_id: 2,
        cargo_type: 'INVALID_TYPE',
        cargo_sqft: 'abc'
      }
    });
    assert.equal(res.status, 400);
  });

  it('rejects legacy GATE_CLERK role and <10 char passwords on POST /api/auth/register (3.9)', async () => {
    require('../config');
    const adminToken = jwt.sign({ user_id: 1, username: 'admin', role: 'ADMIN' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const roleRes = await request('POST', '/api/auth/register', {
      token: adminToken,
      body: { username: 'tmpclerk', password: 'StrongPassword123!', first_name: 'T', last_name: 'C', role: 'GATE_CLERK' }
    });
    assert.equal(roleRes.status, 400);

    const shortPwRes = await request('POST', '/api/auth/register', {
      token: adminToken,
      body: { username: 'tmpadmin', password: 'short12', first_name: 'T', last_name: 'A', role: 'ADMIN' }
    });
    assert.equal(shortPwRes.status, 400);
  });
});
