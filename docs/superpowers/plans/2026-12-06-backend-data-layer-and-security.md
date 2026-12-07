# Backend Data-Layer Tidy + Security Gaps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tidy the existing `models/`-as-repository layer (no new folder) and close the four security/RBAC holes found in the backend audit.

**Architecture:** CommonJS Express backend, layering `routes → services → models → pool`. All new SQL lives in models or services; routes stop touching `pool` directly. One transaction helper centralizes BEGIN/COMMIT/ROLLBACK.

**Tech Stack:** Node.js/Express 5, pg, jsonwebtoken, bcrypt. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-06-backend-data-layer-and-security-design.md`

## Global Constraints

- No DDL against any live database; schema files under `schema/` are edited manually only (CLAUDE.md).
- Roles are exactly `GATE_CLERK`, `EXECUTIVE`, `ADMIN` — never introduce others.
- CommonJS, one file per concern, errors via `next(err)` / `statusCode` property.
- No new npm dependencies.
- API contract changes must be reflected in `docs/api/contracts.md` (Task 6).
- Backend has no automated test suite: verify with `node --check` and curl per CLAUDE.md.

## Review Focus

- Expired token posted to `/api/auth/refresh` → expect 401, not a new token.
- Unauthenticated `POST /api/auth/register` → expect 401; authenticated non-ADMIN → 403; ADMIN → 201.
- Server with `NODE_ENV=production` and no/placeholder `JWT_SECRET` → refuses to start with a clear message.
- `GET /api/test-db` → 404 (route deleted).
- Booking a waybill still rolls back fully when capacity is insufficient (transaction helper preserves engine semantics).
- `GET /api/public/waybills/:waybillNumber` response shape unchanged after the query moves into a service.

---

### Task 1: `withTransaction` helper in `db.js`

**Files:**
- Modify: `server/db.js`

**Interfaces:**
- Produces: `module.exports = pool;` unchanged, plus `module.exports.withTransaction = async (fn) => fn` runs `fn(client)` inside BEGIN/COMMIT; ROLLBACK + rethrow on error; always releases. Signature: `withTransaction(fn: (client: pg.Client) => Promise<T>) => Promise<T>`.

- [ ] **Step 1: Implement `withTransaction` in `server/db.js`**

```js
// Runs fn(client) inside a single transaction; rolls back and rethrows on error.
pool.withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
```

placed before `module.exports`.

- [ ] **Step 2: Syntax check**

Run: `node --check server/db.js`
Expected: no output (pass).

- [ ] **Step 3: Commit**

```bash
git add server/db.js
git commit -m "feat: add withTransaction helper to db pool"
```

### Task 2: Refactor auto-deduction engine onto the helper; DELETE via Waybill model

**Files:**
- Modify: `server/services/autoDeductionEngine.js`
- Modify: `server/models/Waybill.js`

**Interfaces:**
- Consumes: `pool.withTransaction` (Task 1).
- Produces: `Waybill.delete(waybillId, client)` — static, `client` optional (falls back to pool), returns row count deleted. Engine's public API (`bookWaybill`, `cancelWaybill`) and return shapes unchanged.

- [ ] **Step 1: Add `Waybill.delete` in `server/models/Waybill.js`** (after `create`)

```js
  static async delete(waybillId, client) {
    const conn = client || pool;
    const r = await conn.query('DELETE FROM waybills WHERE waybill_id = $1', [waybillId]);
    return r.rowCount;
  }
```

- [ ] **Step 2: Refactor `bookWaybill` and `cancelWaybill` in `server/services/autoDeductionEngine.js`**

Replace each hand-rolled `connect/BEGIN/COMMIT/ROLLBACK/release` block with `this.pool.withTransaction(async (client) => { ... })` keeping the exact same body logic, status codes, and return values. Replace the raw `DELETE FROM waybills` (line ~117) with `await Waybill.delete(waybillId, client);`. Remove the now-unused `client.release()` boilerplate. Keep the class constructor taking `pool`.

- [ ] **Step 3: Syntax check**

Run: `node --check server/services/autoDeductionEngine.js && node --check server/models/Waybill.js`
Expected: no output.

- [ ] **Step 4: Behavior check (needs local DB + server running)**

Run: `npm run dev` (root), then per `docs/api/contracts.md`:
1. `POST /api/waybills` booking on a voyage with insufficient capacity → 409, and a follow-up `GET` on the voyage shows capacity unchanged (rollback worked).
2. `DELETE`/cancel a BOOKED waybill → success; capacity restored.

- [ ] **Step 5: Commit**

```bash
git add server/services/autoDeductionEngine.js server/models/Waybill.js
git commit -m "refactor: engine uses withTransaction; waybill delete via model"
```

### Task 3: Move public route's inline SQL into PublicService

**Files:**
- Modify: `server/services/publicService.js`
- Modify: `server/routes/publicRoutes.js`

**Interfaces:**
- Produces: `PublicService.getTrackingInfo(arrival)` — same SELECT the route had (waybill + voyage + vessel + ports + last ping shape `{ arrival_id, token_valid_until, waybill, last_ping }`), returns exactly what the route currently returns in `data`. Route keeps token validation via `TruckArrival.findByValidToken` and 404 handling.

- [ ] **Step 1: Add `getTrackingInfo(arrival)` to `PublicService`** — move the `pool.query` SELECT block (publicRoutes.js:34-46) and the `DriverLocationPing.latestForArrival` call into it verbatim; return `{ arrival_id: arrival.arrival_id, token_valid_until: arrival.token_expires_at, waybill, last_ping }`.

- [ ] **Step 2: Slim the route** — `GET /api/public/track/:token` handler becomes: find valid arrival (404 if none) → `const data = await PublicService.getTrackingInfo(arrival)` → `res.json({ success: true, data })`. Remove the now-unused `pool` require from `publicRoutes.js`.

- [ ] **Step 3: Syntax + shape check**

Run: `node --check server/routes/publicRoutes.js && node --check server/services/publicService.js`
Then with server running: `curl -s http://localhost:5000/api/public/waybills/WB-2026-001 | head -c 400` — response shape identical to before (`status_history` present, no extra fields).

- [ ] **Step 4: Commit**

```bash
git add server/services/publicService.js server/routes/publicRoutes.js
git commit -m "refactor: move driver tracking query out of route into service"
```

### Task 4: Security fixes (register, refresh, JWT fail-fast, test-db)

**Files:**
- Modify: `server/routes/authRoutes.js` (register middleware line 14, refresh line 132-155)
- Modify: `server/server.js` (fail-fast + delete test-db route lines 54-62)

**Interfaces:**
- `POST /api/auth/register`: `authenticateToken, authorizeRoles('ADMIN')` before the validators. Request/response shapes unchanged otherwise.
- `POST /api/auth/refresh`: drop `{ ignoreExpiration: true }` — `jwt.verify(currentToken, JWT_SECRET)` only.
- `server.js` startup guard, placed immediately after `require('dotenv').config()`:

```js
const isProd = process.env.NODE_ENV === 'production';
if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes('change_this') || process.env.JWT_SECRET.includes('super_secret'))) {
  console.error('FATAL: JWT_SECRET must be set to a strong value in production (openssl rand -hex 32).');
  process.exit(1);
}
```

Keep the dev fallback in `authMiddleware.js`/`authRoutes.js` as-is.
- Delete the entire `app.get('/api/test-db', ...)` route.

- [ ] **Step 1: Apply the three changes above.**

- [ ] **Step 2: Syntax check**

Run: `node --check server/routes/authRoutes.js && node --check server/server.js`
Expected: no output.

- [ ] **Step 3: Behavior check (server running, `NODE_ENV` unset)**

Per `docs/api/contracts.md`:
1. `curl -s -X POST localhost:5000/api/auth/register -H 'Content-Type: application/json' -d '{...}'` without token → 401.
2. Login as `admin_user` (seed password) → register with token → 201.
3. `curl -s -X POST localhost:5000/api/auth/refresh -d '{"token":"<garbage>"}'` → 401; refresh with a *valid* token → 200 with new token.
4. `curl -s -o /dev/null -w "%{http_code}" localhost:5000/api/test-db` → 404.
5. `NODE_ENV=production node server/server.js` with placeholder secret → exits with FATAL message.

- [ ] **Step 4: Commit**

```bash
git add server/routes/authRoutes.js server/server.js
git commit -m "fix: admin-only register, strict refresh, prod JWT guard, drop test-db"
```

### Task 5: `.env.example` top-up

**Files:**
- Modify: `server/.env.example`

**Interfaces:** none.

- [ ] **Step 1: Append (with comments):**

```
# Server environment: leave unset for local dev; set to "production" in deployment
NODE_ENV=

# Frontend origin for CORS (no trailing slash)
CLIENT_URL=http://localhost:5173

# Set to "true" for Supabase/remote Postgres (TLS); leave false for local dev
DB_SSL=false
```

- [ ] **Step 2: Commit**

```bash
git add server/.env.example
git commit -m "docs: document NODE_ENV, CLIENT_URL, DB_SSL in env example"
```

### Task 6: Update API contracts doc

**Files:**
- Modify: `docs/api/contracts.md`

**Interfaces:** none.

- [ ] **Step 1: Update three entries:** `POST /api/auth/register` → access ADMIN (token required); `POST /api/auth/refresh` → expired tokens are rejected (401), re-login required; remove `GET /api/test-db` if documented.

- [ ] **Step 2: Commit**

```bash
git add docs/api/contracts.md
git commit -m "docs: update contracts for register/refresh/test-db changes"
```
