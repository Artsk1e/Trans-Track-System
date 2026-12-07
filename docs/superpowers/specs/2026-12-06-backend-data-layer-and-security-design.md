# Backend Data-Layer Tidy + Security Gaps — Short Design

Date: 2026-12-06
Status: Pending approval

## Intent
Close the backend's real gaps without adding a layer it doesn't need:
(A) tidy the existing `models/`-as-repository layer, and (B) fix the
security/RBAC holes found in the backend audit. Audit logging stays a
simple transactional table (`audit_logs` + triggers) — no OLAP.

## Approaches considered
- **A (chosen):** Keep `models/` as the data layer; move stray inline SQL
  into entity classes; add one transaction helper. Matches the documented
  architecture (`routes → services → models → pool`) and touches ~5 files.
- **B (rejected):** New `server/repositories/` folder with SQL extracted
  from models. Textbook-clean but rewrites 10 models + 7 services and
  contradicts CLAUDE.md / the class diagram.

## Changes

### A — data-layer tidy
1. `server/db.js`: add `withTransaction(fn)` — gets a client, BEGIN,
   runs `fn(client)`, COMMIT / ROLLBACK / release. The auto-deduction
   engine refactors onto it (drops its hand-rolled boilerplate).
2. `publicRoutes.js`: move the raw 10-line waybill-detail query into
   `PublicService` (or `Waybill`) as one method; route just calls it.
3. `autoDeductionEngine.js:117`: route the cancel DELETE through
   `Waybill` (e.g. `Waybill.delete(waybillId, client)`) so no service
   touches `pool` directly.

### B — security / RBAC fixes
1. `POST /api/auth/register` → `authenticateToken, authorizeRoles('ADMIN')`
   (bootstrap users come from seeds).
2. `POST /api/auth/refresh` → remove `ignoreExpiration: true`; an expired
   token must be re-logged-in. (Response shape unchanged.)
3. Production fail-fast: server refuses to start if `NODE_ENV=production`
   and `JWT_SECRET` is unset/placeholder. Remove the hardcoded fallback
   default (dev keeps a dev fallback).
4. Delete `GET /api/test-db` (dev-only, unused by the frontend).
5. `server/.env.example` += `NODE_ENV`, `CLIENT_URL`, `DB_SSL` (with comments).

## Contracts
Update `docs/api/contracts.md` for: register auth requirement, refresh
expiry behavior, test-db removal.

## Non-goals
- No repositories folder, no new dependencies, no schema changes.
- Seeds stay two files (drift cleanup is a separate ask).
- Public waybill enumeration stays as-is (demo-stage acceptable).

## Verification
`node --check` each touched file; restart server, curl: register without
token → 401/403; refresh with expired token → 401; test-db → 404;
login + protected route still works.
