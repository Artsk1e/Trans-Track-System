# Trans-Track Full-Stack Audit — 2026-12-12 (read-only)

**Scope:** `server/` (routes, services, models, middleware), `client/src/` (all API call sites), `schema/`, git-tracked files.
**Method:** full read of every backend file, grep-mapped every client `axios` call, `tsc -b`, `oxlint`, `npm audit` (root + client), secret scan of tracked files.
**No files modified, no DB writes.**

| Check | Result |
|---|---|
| `npm test` (security suite) | 4/4 pass |
| Client `tsc -b` | 0 errors |
| Client `oxlint` | 0 errors, 17 warnings (`set-state-in-effect`) |
| `npm audit --omit=dev` (root + client) | 0 vulnerabilities |
| `.env` ever committed | No (`git log --all` clean) |

## Severity summary

| Severity | Count |
|---|---|
| CRITICAL | 2 |
| HIGH | 6 |
| MEDIUM | 11 |
| LOW | 10 |

---

## 1. Frontend ↔ Backend Integration

### Endpoint map

| Client call site | Method + Path | Server route | Contract |
|---|---|---|---|
| `auth-context.tsx:46` | POST `/auth/login` | `authRoutes.js:67` | OK |
| `users-page.tsx:43` | GET `/admin/users` | `adminRoutes.js:10` | OK |
| `users-page.tsx:67` | POST `/auth/register` | `authRoutes.js:14` | OK (see 4.2 duplicate) |
| `audit-page.tsx:135` | GET `/admin/audit-logs` | `adminRoutes.js:51` | OK |
| `fleet-page.tsx:158-444` | GET/POST/PATCH `/master/{vessels,ports,voyages,clients}` | `masterRoutes.js` | OK |
| `waybills-page.tsx:239` | GET `/gate/waybills?status=` | `gateRoutes.js:10` | OK (status names match `status_name`) |
| `waybills-page.tsx:541` | POST `/waybills` | `waybillRoutes.js:10` | OK |
| `waybills-page.tsx:600` | POST `/gate/check-in` | `gateRoutes.js:27` | OK |
| `waybills-page.tsx:634/679` | PATCH `/gate/waybills/:id/{payment,status}` | `gateRoutes.js:58/82` | OK |
| `waybills-page.tsx:711` | POST `/waybills/:id/cancel` | `waybillRoutes.js:74` | OK |
| `deck-allocation-page.tsx:175/229/261` | GET waybills / PATCH voyage / POST load | `operationsRoutes.js`, `masterRoutes.js:142` | OK |
| `dashboard-page.tsx:278/309` | GET `/executive/summary`, `/executive/voyages/:id/capacity` | `executiveRoutes.js` | OK |
| `track-page.tsx:124`, `voyages.ts:47` | GET `/public/waybills/:q`, `/public/voyages` | `publicRoutes.js` | OK |
| `app-page.tsx:49-87` | Notifications (role-split) | master/gate/executive | OK |

No broken endpoints or HTTP method mismatches. The issues are about configuration and error mapping.

#### 1.1 `[HIGH]` Production build silently targets `localhost`
- **Location:** `API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'`, duplicated in 9 files (`auth-context.tsx:45`, `waybills-page.tsx:24`, `deck-allocation-page.tsx:16`, `fleet-page.tsx:92`, `dashboard-page.tsx:114`, `users-page.tsx:18`, `audit-page.tsx:24`, `track-page.tsx:11`, `app-page.tsx:16`, `voyages.ts:6`). There is no `client/.env` and no Vite proxy.
- **Description:** A `vite build` without `VITE_API_URL` ships a bundle that calls each visitor's own `localhost:5000`, so every request fails once deployed.
- **Fix:** Create one `client/src/lib/api.ts` (an axios instance with `baseURL` and the auth header injected). Make the build fail if `VITE_API_URL` is missing in production, and add `client/.env.example`.

#### 1.2 `[MEDIUM]` Server CORS defaults to localhost only
- **Location:** `server/server.js:24-26`; `server/.env` has `CLIENT_URL=http://localhost:5173`
- **Description:** This is correct for dev. A deployed frontend is blocked until `CLIENT_URL` is set to its origin. Note it in the deployment notes.
- **Fix:** Document `CLIENT_URL` (comma-separated) in `server/.env.example`.

#### 1.3 `[LOW]` Duplicated header and error boilerplate
- **Location:** Every page builds `{ headers: { Authorization: ... } }` and its own `getErrorMessage`.
- **Fix:** Covered by the shared client in 1.1.

---

## 2. Bugs & Runtime Stability

#### 2.1 `[HIGH]` Voyage overlap guard returns 500 instead of 400
- **Location:** `server/services/masterService.js:42-44` sets `err.status = 400`. `server/routes/masterRoutes.js:135-138` only checks `e.code`, and the global handler (`server.js:77-84`) always sends 500.
- **Description:** "Vessel already has an ongoing voyage" reaches the user as a 500. In production the message is replaced by "Internal Server Error", so the Fleet page can't explain why scheduling failed.
- **Fix:** Use `statusCode: 409` (the convention everywhere else) and map `err.statusCode` in the route.

#### 2.2 `[HIGH]` Load-to-vessel business errors become 500
- **Location:** `server/routes/operationsRoutes.js:56-58` (no `err.statusCode` branch). Errors are thrown at `operationsService.js:62-67`.
- **Description:** The PREPAID-unpaid 409 ("must be marked PAID before loading") becomes a 500. In production, Deck Allocation shows a generic error.
- **Fix:** Add the same `if (err.statusCode) return res.status(...)` branch the other routes have.

#### 2.3 `[HIGH]` Waybills can be booked onto departed, arrived or cancelled voyages
- **Location:** `server/services/autoDeductionEngine.js:31-34`, `server/models/Voyage.js:48-65`
- **Description:** `bookWaybill` checks only that the voyage exists and has capacity. It never checks `voyage_status` or vessel `is_active`/`status`. A direct API call can add cargo to a voyage that has already sailed. Only the UI dropdown prevents this today.
- **Fix:** Add `AND voyage_status IN ('SCHEDULED','BOARDING')` to `deductCapacity`'s `WHERE` (also row-locks), and return 409 otherwise.

#### 2.4 `[MEDIUM]` Concurrent bookings can collide on waybill ID
- **Location:** `server/models/Waybill.js:32-41`
- **Description:** `SELECT MAX(waybill_id)+1` runs before the voyage row lock, so two simultaneous bookings can generate the same `WB-YYYY-NNNNNN`. The second gets a PK violation (`23505`), which `waybillRoutes.js:58-67` turns into a 500. The year comes from server-local time, not PHT, so the format is wrong for 8 hours around New Year on a UTC host.
- **Fix:** Use a Postgres sequence, or `pg_advisory_xact_lock` before generating. Derive the year in `Asia/Manila`. This needs DDL, which you would apply manually.

#### 2.5 `[MEDIUM]` Cancel race restores capacity twice, and hard-deletes history
- **Location:** `server/services/autoDeductionEngine.js:85-111`, `server/models/Waybill.js:69-73`
- **Description:** `findWithStatus` reads through `pool` (outside the transaction) without `FOR UPDATE`. Two concurrent cancels both pass the `BOOKED` check and both call `restoreCapacity`, so capacity is inflated. The waybill is then hard-`DELETE`d, which cascades away `waybill_status_log`. Cancelling a **PAID** waybill is allowed with no refund record. If the voyage row is missing, `voyage.restoreCapacity` throws a TypeError (500).
- **Fix:** Lock the row with `SELECT … FOR UPDATE` on the tx client. Soft-cancel instead (a `CANCELLED` status or `cancelled_at`, which needs DDL). Block or flag cancellation when payment is not `UNPAID`.

#### 2.6 `[MEDIUM]` Manual status jumps skip real-world steps
- **Location:** `server/services/gateClerkService.js:87-140`
- **Description:** Forward-only is enforced (`Waybill.js:103-116`), but `PATCH /gate/waybills/:id/status` can jump `BOOKED → GATE_CHECKED_IN` without a `truck_arrivals` row, which bypasses the single-entry gate. It can also mark `IN_TRANSIT`/`DELIVERED` while the voyage is still `SCHEDULED`. The payment check runs outside the transaction (TOCTOU).
- **Fix:** Allowlist the statuses this endpoint may set (route `GATE_CHECKED_IN` through check-in only). Require voyage `DEPARTED`/`ARRIVED` for `IN_TRANSIT`/`DELIVERED`, and move the payment read inside the locked transaction.

#### 2.7 `[MEDIUM]` Voyage status changes are unvalidated and don't cascade
- **Location:** `server/routes/masterRoutes.js:142-151`, `server/models/Voyage.js:86-93`
- **Description:** Any status can go to any status (for example `ARRIVED → SCHEDULED`, or `CANCELLED` with booked cargo still deducted). Moving to `DEPARTED` does not move LOADED waybills to `IN_TRANSIT`, and moving to `ARRIVED` updates nothing.
- **Fix:** Add a server-side transition map (SCHEDULED→BOARDING→DEPARTED→ARRIVED; CANCELLED only from SCHEDULED/BOARDING). Cascade waybill statuses in the same transaction.

#### 2.8 `[MEDIUM]` Voyage creation is under-validated
- **Location:** `server/routes/masterRoutes.js:123-140`, `server/models/Voyage.js:34-43`
- **Description:** It doesn't check `departure < estimated_arrival`, origin ≠ destination, or vessel `is_active`/`MAINTENANCE`. The overlap check (`hasOngoingVoyage`) is not locked, so two concurrent requests can both pass.
- **Fix:** Validate in the route. Check the vessel inside a transaction with `FOR UPDATE` on the vessel row.

#### 2.9 `[MEDIUM]` Error handler turns client errors into 500 and has no JSON 404
- **Location:** `server/server.js:77-84`
- **Description:** Malformed JSON (Express sets `err.status = 400`) and bodies over 100kb (`413`) are returned as 500. Unknown `/api/*` paths get Express's HTML 404. Postgres `22P02` (for example `/master/vessels/abc`) is also a 500.
- **Fix:** Use `res.status(err.status || err.statusCode || 500)`, map `22P02 → 400`, and add `app.use('/api', (req,res)=>res.status(404).json(...))`.

#### 2.10 `[LOW]` Dashboard summary race on fast filter changes
- **Location:** `client/src/pages/dashboard-page.tsx:281-292` (`loadPanel` has no `AbortController`)
- **Description:** A slow earlier response can overwrite a newer filter's data. The Breakdown cache (`capacityPanels`) never invalidates on Refresh.
- **Fix:** Abort the previous request per panel, and clear `capacityPanels` in `refreshDashboard`.

#### 2.11 `[LOW]` Audit page error banner persists after a successful retry
- **Location:** `client/src/pages/audit-page.tsx:131-145`
- **Fix:** Call `setError('')` at the start of `loadLogs`.

#### 2.12 `[LOW]` Notification capacity alert joins on `vessel_name`
- **Location:** `client/src/layouts/app-page.tsx:54-58`
- **Description:** Two vessels with the same name give wrong percentages.
- **Fix:** Join on `vessel_id`, which `/master/voyages` already returns.

#### 2.13 `[LOW]` 17 `set-state-in-effect` lint warnings
- **Location:** `fleet-page.tsx:201`, `dashboard-page.tsx:142`, and others
- **Description:** Cosmetic, but several of these loaders also lack abort signals, so they can set state after unmount.

---

## 3. Security

#### 3.1 `[CRITICAL]` Live staff passwords are committed to git and shipped in the JS bundle
- **Location:**
  - `client/src/pages/login-page.tsx:26-27` (Quick Fill; compiled into the public `dist` bundle)
  - `Docs/test-credentials.md:10-24`
  - `session-ses_daac.md:1150-1151, 1434-1435, 1676-1679` (agent transcript at repo root)
  - `client/e2e/*.spec.ts`, `client/e2e/setup-storage.ts:25-27`
- **Description:** Anyone with the deployed site can read the admin password from the JS bundle. Anyone with repo access can read it from history. These are the **live** Supabase accounts.
- **Fix:**
  1. Gate Quick Fill behind `import.meta.env.DEV`, so it is tree-shaken from production builds.
  2. Move e2e credentials to env vars (`E2E_ADMIN_PASSWORD`, etc.).
  3. Untrack `session-ses_daac.md` and `Docs/test-credentials.md`.
  4. **Rotate all three passwords** after that. Old values stay in git history.

#### 3.2 `[CRITICAL - conditional]` Hardcoded JWT fallback secret
- **Location:** `server/middleware/authMiddleware.js:13`, `server/routes/authRoutes.js:9` (`'super_secret_jwt_key_trans_track'`)
- **Description:** The startup guard (`server.js:9-13`) only fires when `NODE_ENV === 'production'`. If deployed without `NODE_ENV=production` and without `JWT_SECRET`, anyone can forge an ADMIN token with the public default. The local `server/.env` has a 64-char secret, so dev is fine.
- **Fix:** Remove the fallback. Fail at startup whenever `JWT_SECRET` is missing or shorter than 32 chars, regardless of `NODE_ENV`. Read it from one `config.js`.

#### 3.3 `[HIGH]` Public tracking accepts the sequential waybill ID, which is enumerable
- **Location:** `server/services/publicService.js:27` (`WHERE UPPER(w.waybill_id) = UPPER($1) OR w.public_tracking_code = $1`), `server/routes/publicRoutes.js`
- **Description:** `WB-2026-000001…` can be iterated anonymously, and each result reveals shipper company name, route, vessel, cargo size and status history. `Waybill.js:47-49` says the sequential ID "must not be the public-facing key". The only throttle is the global 1000 requests per 15 minutes.
- **Fix:**
  - **Recommended:** require `public_tracking_code`, or waybill ID plus a second factor (for example the last 4 digits of the consignee phone).
  - **Minimum:** add a dedicated public limiter (about 30 per 15 minutes) and drop `client_name` from the public payload.

#### 3.4 `[HIGH]` No way to revoke staff access
- **Location:** `schema/init.sql:95-102` (`users` has no `is_active`), `server/routes/authRoutes.js:131-158` (`/auth/refresh`)
- **Description:** A departed employee can't be deactivated, only hard-deleted. `/auth/refresh` re-signs any unexpired token indefinitely, without checking that the user still exists or their role. A leaked token therefore lives forever.
- **Fix:** Add `users.is_active` (DDL, applied manually). Check it at login and in `authenticateToken` (cache lookup) or in refresh. Cap refresh with an absolute `max session age`, or remove `/auth/refresh`, since the client never calls it (see 4.1).

#### 3.5 `[MEDIUM]` Audit log stores and serves bcrypt password hashes
- **Location:** `schema/audit_triggers.sql:88-90` (trigger on `users` stores `to_jsonb(NEW/OLD)`), served by `server/services/adminService.js:20-37` → `GET /api/admin/audit-logs`
- **Description:** Every user insert or update writes `password_hash` into `audit_logs.new_data`, which the admin UI and API return.
- **Fix:** Strip `password_hash` in the trigger (`to_jsonb(NEW) - 'password_hash'`; DDL, manual), and also filter it in `getAuditLogs`. Clamp `limit` to 1–200 (currently unbounded: `adminRoutes.js:57`).

#### 3.6 `[MEDIUM]` Weak input validation on write endpoints
- **Location:** `server/routes/waybillRoutes.js:16-38`, `masterRoutes.js:53-65` (vessels), `adminRoutes.js:33-37`
- **Description:**
  - `cargo_type`, `payment_mode` and `payment_status_code` are not allowlisted. An invalid `cargo_type` makes `computeFreight` return `NaN`, which produces a DB error (500).
  - Numeric fields (`cargo_sqft`, `quantity`, `total_weight_kg`, `freight_charge`, `total_deck_sqft`) are not type- or range-checked, so `"abc"` gives a 500 and negatives are accepted.
  - A booking can be created already `PAID` with no OR number.
  - `/admin/users` accepts any role string and any password length.
- **Fix:** Add `express-validator` chains (already a dependency) per route, with enum allowlists, `isFloat({gt:0})`, and requiring `official_receipt_no` when the status is `PAID`.

#### 3.7 `[MEDIUM]` Payment status changes are unguarded and unlogged
- **Location:** `server/services/gateClerkService.js:142-176`
- **Description:** It can set `UNPAID` after `DELIVERED`, or `REFUNDED` on active cargo, and it writes no status-log entry or OR number. Only the generic audit trigger captures the change.
- **Fix:** Add a transition allowlist, and require an OR number when marking `PAID`.

#### 3.8 `[LOW]` JWT stored in `localStorage`
- **Location:** `client/src/contexts/auth-context.tsx:53-54`
- **Description:** If an XSS bug ever appears, tokens can be stolen. No `dangerouslySetInnerHTML` or `eval` was found, so the current risk is low.
- **Fix:** Accept for now. Later, move to an httpOnly cookie.

#### 3.9 `[LOW]` Legacy `GATE_CLERK` role still creatable
- **Location:** `server/routes/authRoutes.js:23`
- **Fix:** Restrict `isIn` to `['ADMIN','EXECUTIVE']`, and raise the minimum password length to 10.

#### 3.10 `[LOW]` `SET LOCAL app.user_id` built by string interpolation
- **Location:** `server/db.js:26`, `gateClerkService.js:49,128,156`, `operationsService.js:49`
- **Description:** Safe today because of `parseInt`, but fragile and duplicated four times.
- **Fix:** Use `SELECT set_config('app.user_id', $1, true)` once, inside `pool.withTransaction`, and have all services use `withTransaction`.

**Passed checks:**
- All SQL is parameterized.
- RBAC is enforced server-side on every write: EXECUTIVE has zero write routes.
- Helmet is on, the CORS allowlist and login limiter are in place, and the body limit is 100kb.
- `.env` files are gitignored and never committed.
- 0 npm advisories.

---

## 4. Dead Code & Redundancy

#### 4.1 `[LOW]` Routes with no client caller
- **Location:**
  - `authRoutes.js:131-158` `POST /auth/refresh`
  - `authRoutes.js:163-173` `GET /auth/me`
  - `executiveRoutes.js:43-55` `GET /executive/metrics` ("legacy alias")
  - `operationsRoutes.js:10-22` `GET /operations/voyages` (client uses `/master/voyages`)
  - `adminRoutes.js:27-46` `POST /admin/users`
- **Fix:** Remove `/executive/metrics`, `/operations/voyages` (and `OicService.getVoyages` / view usage), and `/auth/refresh` (or fix it per 3.4). Keep `/auth/me` only if session restore is added.

#### 4.2 `[LOW]` Two "create user" endpoints
- **Location:** `POST /auth/register` (validated, used by `users-page.tsx:67`) vs `POST /admin/users` (unvalidated, unused) → `AdminService.createUser` duplicates the register logic.
- **Fix:** Keep one, preferably `/admin/users` with the validators moved over, and delete the other.

#### 4.3 `[LOW]` Unreferenced model methods
- **Location:**
  - `Client.updateContact` (`Client.js:25-35`)
  - `Vessel.hasAvailableCapacity` (`Vessel.js:28-33`)
  - `User.verifyPassword` / `User.authorize` (`User.js:37-46`); `authorize` also encodes the wrong rule ("ADMIN passes everything" contradicts the read-only EXECUTIVE design)
  - `TruckArrival.find`, `Waybill.find`, `WaybillStatusLog.historyFor`, `BaseEntity`/`BaseAuditEntity` getters
- **Fix:** Delete them. They exist only to mirror the class diagram, so keep them only if the course requires diagram parity.

#### 4.4 `[LOW]` A "dead" import that is actually load-bearing
- **Location:** `server/server.js:6` (`const pool = require('./db')`, never used)
- **Description:** **Do not delete it naively.** `db.js:3` loads `server/.env`, which is what supplies `JWT_SECRET`/`CLIENT_URL` when the server starts from the repo root. Removing this line would silently fall back to the hardcoded JWT secret (3.2).
- **Fix:** Load env once at the top of `server.js` with an explicit path (`path.join(__dirname, '.env')`), then drop the unused binding.

#### 4.5 `[LOW]` Duplicated transaction boilerplate
- **Location:** `gateClerkService.js:45-84, 125-138, 153-175`, `operationsService.js:46-118` use hand-rolled `BEGIN/COMMIT/ROLLBACK` while `db.js:21-37` already provides `withTransaction`.
- **Fix:** Migrate them to `withTransaction`. This also fixes 3.10.

#### 4.6 `[LOW]` Leftover client and repo files
- **Location:**
  - `client/src/lib/mock-data.ts`: only a type import remains (`waybill-utils.ts:1`)
  - `client/schedule-voyage.mjs`: untracked scratch file
  - `session-ses_daac.md` at repo root
  - Both `Docs/` and `docs/` directories are tracked. They collide on case-insensitive filesystems (Windows/macOS clones).
- **Fix:** Move the type to `types/`, delete the mock file, and merge `Docs/` into `docs/`.

#### 4.7 Dependencies
- **Backend (`package.json`):** all 9 runtime dependencies are used. `express-validator` is used only by `/auth/register`, which 3.6 would extend.
- **Unused env var:** `GEMINI_API_KEY` in `server/.env` is referenced nowhere. Remove it.

---

## Recommended fix order (after approval)

1. **Security first:** 3.1 (gate Quick Fill to dev, untrack credential files, then rotate passwords), 3.2, 3.3.
2. **Wrong-status bugs (quick, server-only):** 2.1, 2.2, 2.9.
3. **Business-rule integrity:** 2.3, 2.6, 2.7, 2.8, 3.6, 3.7.
4. **Concurrency:** 2.4, 2.5.
5. **DDL you run manually in Supabase:** waybill ID sequence (2.4), soft-cancel column (2.5), `users.is_active` (3.4), audit trigger hash strip (3.5).
6. **Cleanup:** section 4, plus the shared API client (1.1).
