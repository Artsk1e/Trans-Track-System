# Trans-Track Audit Remediation Summary (2026-12-12)

## 1. What Was Fixed

### Critical Security
- **JWT secret fallback removed:** Added `server/config.js` to load `server/.env` explicitly and fail fast on startup in **all** environments if `JWT_SECRET` is missing, shorter than 32 characters, or a placeholder. Removed hardcoded fallbacks from `server/middleware/authMiddleware.js` and `server/routes/authRoutes.js`.
- **Leaked staff passwords removed from repo & bundle:**
  - Gated Quick Fill on `client/src/pages/login-page.tsx` strictly behind `import.meta.env.DEV` reading from gitignored `client/.env.local`.
  - Moved Playwright credentials in `client/e2e/` to `E2E_ADMIN_PASSWORD`, `E2E_EXEC_PASSWORD`, and `E2E_CLERK_PASSWORD` env vars.
  - Untracked `Docs/test-credentials.md` and `session-ses_daac.md` and added them to `.gitignore`.

### Frontend–Backend Integration
- **Shared Axios client (`client/src/lib/api.ts`):** Centralized `API_BASE_URL` (throws in production if `VITE_API_URL` is missing; dev falls back to `http://localhost:5000/api`), auto-attached `Authorization: Bearer <token>`, moved the 401 session-clear interceptor to `api`, and added `getApiErrorMessage`.
- Migrated all 10 client callers (`auth-context.tsx`, `voyages.ts`, `app-page.tsx`, `users-page.tsx`, `audit-page.tsx`, `track-page.tsx`, `dashboard-page.tsx`, `deck-allocation-page.tsx`, `waybills-page.tsx`, `fleet-page.tsx`).
- Added a production build-time warning in `client/vite.config.ts` when `VITE_API_URL` is unset.

### Bugs & Runtime Stability
- **HTTP status & error handling:** Added JSON `404` for unknown `/api/*` routes, mapped Postgres `22P02` to `400`, preserved `err.statusCode || err.status` in `server/server.js`, and mapped `err.statusCode` in `operationsRoutes.js` and `masterRoutes.js`.
- **Voyage & booking guards:** Validated `origin_port_id !== destination_port_id`, `estimated_arrival > departure`, active vessel + row lock on voyage creation, valid voyage status transitions (`SCHEDULED → BOARDING → DEPARTED → ARRIVED`, `CANCELLED` from `SCHEDULED`/`BOARDING`) with `LOADED → IN_TRANSIT` cascade on `DEPARTED`, and blocked booking onto non-bookable voyages.
- **Concurrency & status integrity:** Serialized `Waybill.generateWaybillId` with `pg_advisory_xact_lock` + `Asia/Manila` year, locked waybill rows in `cancelWaybill` (blocking non-`UNPAID` cancellations), blocked manual `GATE_CHECKED_IN` jumps, required `DEPARTED`/`ARRIVED` voyage for `IN_TRANSIT`/`DELIVERED`, and moved payment checks inside the transaction.
- **Client stability:** Added `AbortController` per panel and cache reset on Refresh in `dashboard-page.tsx`, cleared `error` on retry in `audit-page.tsx`, and joined capacity alerts by `vessel_id` in `app-page.tsx`.

### Security (`3.3–3.10`)
- **Seeded `YYXXXXX` waybill IDs & anti-enumeration:** Added `Waybill.deriveSeededNumber` (HMAC-seeded modular bijection over 5-digit numbers), `30 req / 15m` rate limit on `/api/public/waybills`, and removed `client_name` from public tracking responses.
- **Auth & validation:** Removed unused `POST /api/auth/refresh`, restricted user creation to `ADMIN`/`EXECUTIVE` with 10+ char passwords, added allowlists/range checks on `POST /api/waybills` and `POST /api/master/vessels`, guarded payment transitions + `official_receipt_no` in `gateClerkService.js`, scrubbed `password_hash` from `audit-logs` API responses + clamped `limit <= 200`, and replaced `SET LOCAL` string interpolation with parameterized `set_config('app.user_id', $1, true)` via `pool.withTransaction`.

### Dead Code & Redundancy
- Removed unused routes (`GET /api/executive/metrics`, `GET /api/operations/voyages`, `GET /api/auth/me`, duplicate `POST /api/admin/users`), unused model methods (`Client.updateContact`, `Vessel.hasAvailableCapacity`, `User.verifyPassword`, `User.authorize`, `TruckArrival.find`, `Waybill.find`, `WaybillStatusLog.historyFor`, unused `BaseEntity` getters), and `client/src/lib/mock-data.ts`.

---

## 2. Verification
- `npm test`: **16/16 passing** (`server/tests/security-and-api.test.js` + `server/tests/bugs-and-stability.test.js`).
- `cd client && npm run lint && npm run build`: **0 errors** (17 pre-existing warnings), clean Vite build.
- Production `dist/` scan: **0 passwords** bundled.

---

## 3. Pending Actions (Blocked by Supabase Dashboard Access)
The live DB already has `apply_2026-12-06.sql`, `apply_2026-12-09.sql`, and `apply_2026-12-12.sql` (including Phase 2). When Supabase SQL Editor is reachable, run this once in order:

1. Update `log_audit_event()` (`schema/audit_triggers.sql`) to strip `password_hash` (`to_jsonb(...) - 'password_hash'`).
2. Scrub `password_hash` from the 16 existing `audit_logs` rows.
3. Rotate `admin`, `exec`, and `clerk` password hashes to match `client/.env.local`.

*(Not run / skipped: Playwright e2e suite against live browser, `Docs/` vs `docs/` directory merge, `client/schedule-voyage.mjs` scratch file, and unused `GEMINI_API_KEY` in local `server/.env`.)*
