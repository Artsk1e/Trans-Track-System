const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const jwt = require('jsonwebtoken');
require('../config');

const TEST_PORT = 5061;
let serverProc;

function rawRequest(method, path, { token, rawBody, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path,
        method,
        headers: {
          ...(rawBody !== undefined
            ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(rawBody) }
            : {}),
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
    if (rawBody !== undefined) req.write(rawBody);
    req.end();
  });
}

function makeAdminToken() {
  return jwt.sign(
    { user_id: 1, username: 'admin', role: 'ADMIN' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

before(async () => {
  serverProc = spawn('node', ['server/server.js'], {
    env: { ...process.env, PORT: String(TEST_PORT), CLIENT_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  for (let i = 0; i < 30; i++) {
    try {
      await rawRequest('GET', '/api/public/voyages');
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

describe('Bugs & Runtime Stability', () => {
  it('returns JSON 404 for unknown /api/* routes instead of HTML', async () => {
    const res = await rawRequest('GET', '/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.json?.success, false);
  });

  it('returns 400 (not 500) on malformed JSON request body', async () => {
    const res = await rawRequest('POST', '/api/auth/login', { rawBody: '{"bad":' });
    assert.equal(res.status, 400);
    assert.equal(res.json?.success, false);
  });

  it('returns 400 (not 500) on invalid integer route parameter (22P02)', async () => {
    const res = await rawRequest('GET', '/api/executive/voyages/not-a-number/capacity', {
      token: makeAdminToken()
    });
    assert.equal(res.status, 400);
    assert.equal(res.json?.success, false);
  });

  it('returns 400 when creating a voyage with origin === destination', async () => {
    const res = await rawRequest('POST', '/api/master/voyages', {
      token: makeAdminToken(),
      rawBody: JSON.stringify({
        vessel_id: 1,
        origin_port_id: 1,
        destination_port_id: 1,
        voyage_number: 'V-TEST-SAME-PORT',
        departure: '2026-12-20T08:00:00Z',
        estimated_arrival: '2026-12-20T18:00:00Z'
      })
    });
    assert.equal(res.status, 400);
    assert.equal(res.json?.success, false);
  });

  it('returns 400 when creating a voyage with estimated_arrival <= departure', async () => {
    const res = await rawRequest('POST', '/api/master/voyages', {
      token: makeAdminToken(),
      rawBody: JSON.stringify({
        vessel_id: 1,
        origin_port_id: 1,
        destination_port_id: 2,
        voyage_number: 'V-TEST-BAD-TIME',
        departure: '2026-12-20T18:00:00Z',
        estimated_arrival: '2026-12-20T08:00:00Z'
      })
    });
    assert.equal(res.status, 400);
    assert.equal(res.json?.success, false);
  });
});
