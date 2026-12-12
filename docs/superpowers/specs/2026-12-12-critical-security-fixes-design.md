# Critical Security Fixes Design (2026-12-12)

## Intent
Resolve the two CRITICAL findings from the 2026-12-12 read-only audit without breaking local development convenience:
1. Live staff passwords committed to git and bundled into production client builds.
2. Hardcoded fallback `JWT_SECRET` active whenever `NODE_ENV !== 'production'`.

## Goals
- Prevent any staff password from appearing in production JS bundles or tracked source files.
- Keep Quick Fill working in local `vite dev` via gitignored `client/.env.local`.
- Fail fast on backend startup in **all** environments if `JWT_SECRET` is missing, shorter than 32 characters, or a known placeholder.
- Provide newly generated strong credentials and bcrypt-hashed SQL so the operator can rotate all three accounts in Supabase manually.

## Non-Goals / Anti-Goals
- Do not rewrite git history (`git filter-repo`) — password rotation invalidates leaked values without force-pushing `main`.
- Do not run DDL or mutating queries against the live Supabase database automatically.
- Do not change runtime auth/RBAC semantics for valid tokens.

## Approaches Considered
- **Issue 1 (Live passwords):**
  - **A (Chosen):** Dev-only Quick Fill read from `import.meta.env.VITE_DEV_*` (gitignored `client/.env.local`), e2e creds read from `process.env.E2E_*`, untrack `Docs/test-credentials.md` and `session-ses_daac.md`, rotate passwords in Supabase.
  - **B (Rejected):** Remove Quick Fill completely — loses dev convenience.
  - **C (Rejected):** Rewrite git history — unnecessary force-push risk once passwords are rotated.
- **Issue 2 (JWT fallback):**
  - **Single sensible approach (Chosen):** Explicitly load `server/.env` at the top of `server/server.js`, centralize `JWT_SECRET` validation in `server/config.js` with no fallback, import from `authMiddleware.js` and `authRoutes.js`.

## What's Left to Operator
- Run the provided `UPDATE users SET password_hash = ...` statements in the Supabase SQL editor to activate the rotated passwords.
- Set `E2E_ADMIN_PASSWORD`, `E2E_EXEC_PASSWORD`, `E2E_CLERK_PASSWORD` in the shell (or `client/.env.local`) when running Playwright tests.
- Optionally check whether the GitHub repository is public and rotate Supabase DB password if needed.
