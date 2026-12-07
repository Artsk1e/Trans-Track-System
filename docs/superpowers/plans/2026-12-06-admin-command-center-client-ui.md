# Admin Command Center Client UI Implementation Plan

> **For agentic workers:** Follow this plan task-by-task. Tests are Playwright E2E tests with mocked API responses; no live writes are allowed.

**Goal:** Build a role-correct, polished Admin command center in the client while preserving existing login behavior and making no server changes.

**Architecture:** Keep the existing React/Tailwind composition and design tokens. Represent the three backend roles distinctly in client navigation/route guards; build Admin dashboard, fleet, users, and audit experiences on the existing API response envelope, with explicit content states and accessible data displays.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind, React Router, Axios, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-admin-command-center-ui-design.md`

## Global Constraints

- Client files only; do not read, edit, or execute anything under `server/`.
- Do not edit `client/src/pages/login-page.tsx`.
- No new dependencies, DDL, API changes, live database writes, commits, or pushes.
- Preserve the existing navy/yellow tokens and Inter typography.
- Use only fields supported by observed client/API contracts; never fabricate operational data.
- Rendered audit details must suppress password hashes, public tracking codes, and temporary GPS tokens.

## Review Focus

- A logged-in Executive must not see or open Admin-only tools; verify exact-role route and navigation behavior.
- Empty, failed, or partial API data must not produce a blank/crashed page; verify each page's recovery message and retry/next action.
- Dashboard labels must distinguish used cargo from remaining capacity and avoid claims unsupported by returned fields; verify with fixtures containing `null` aggregate values and missing capacity fields.
- Audit detail rendering must not display sensitive keys even if present in returned old/new JSON; verify with a fixture containing all three sensitive key names.
- At 390×844, 768×1024, and 1440×900, controls/tables/charts must reflow without horizontal page overflow; verify screenshots and keyboard/accessibility checks.

---

### Task 1: Exact-role navigation and route guards

**Files:**
- Modify: `client/src/types/auth.ts`
- Modify: `client/src/contexts/auth-context.tsx` (role mapping only; do not change login behavior)
- Modify: `client/src/layouts/protected-route.tsx`
- Modify: `client/src/App.tsx`
- Modify: `client/src/components/organisms/sidebar.tsx`
- Modify: `client/src/layouts/app-shell.tsx`
- Modify: `client/src/components/organisms/top-bar.tsx`
- Modify: `client/e2e/admin-console.spec.ts`

**Interfaces:** Frontend route authorization uses `BackendRole` values directly. Home routes: ADMIN→`/dashboard`, EXECUTIVE→`/dashboard`, GATE_CLERK→`/waybills`. Admin-only paths: `/fleet`, `/users`, `/audit`. Dashboard roles: ADMIN and EXECUTIVE. Operational paths: ADMIN and GATE_CLERK.

- [ ] Add Playwright tests for role-specific menus and direct-route redirects using synthetic localStorage user/token values and mocked APIs.
- [ ] Run only `admin-console.spec.ts` on the desktop project and confirm role cases fail against current merged-role behavior.
- [ ] Implement exact-role route guards, role-aware sidebar navigation, and route-specific top-bar titles without touching the login page.
- [ ] Re-run the focused role tests and confirm Admin, Executive, and Clerk expectations pass.

### Task 2: Admin dashboard with real, honest operational summaries

**Files:**
- Modify: `client/src/pages/dashboard-page.tsx`
- Modify: `client/src/components/organisms/donut-chart.tsx`
- Modify: `client/e2e/admin-console.spec.ts`

**Interfaces:** Consume existing `{ success, data }` payloads for dashboard summaries, Admin-visible shipment status rows, voyages, and waybill audit activity. Dashboard Admin-only panels are conditional on the ADMIN role. The existing chart component accepts labeled segments and counts; it has a text legend and summary accessible label. Do not claim a remaining capacity when no total/remaining field is present.

- [ ] Add Playwright tests for accurate KPI labels, lifecycle chart counts, audit activity, and empty/error/partial responses; include null aggregate values and missing capacity fields.
- [ ] Run focused dashboard tests and confirm they fail against current dashboard behavior.
- [ ] Implement the dashboard layout in existing tokens: overview KPIs, accessible lifecycle distribution, voyage capacity list using fields actually returned, and recent waybill audit activity for Admin.
- [ ] Re-run dashboard tests and confirm states remain visible/recoverable without runtime exceptions.

### Task 3: Fleet Registry management

**Files:**
- Modify: `client/src/pages/fleet-page.tsx`
- Modify: `client/e2e/admin-console.spec.ts`

**Interfaces:** Use existing client calls for `/master/vessels` and `/master/ports` list/create/update flows. Keep vessel deactivation soft; do not add hard delete. Tabs/sections separate vessels and ports; voyages remain out of this page unless existing client/API response data is verified without server edits.

- [ ] Add Playwright tests for vessel/port lists, add/edit success, invalid input, API failure, and no hard-delete action using intercepted requests.
- [ ] Run Fleet tests and confirm they fail against the current read-only page.
- [ ] Implement responsive registry sections and forms with inline validation, pending state, success/error messages, and list refresh after successful writes.
- [ ] Re-run Fleet tests and confirm only expected API methods/payloads are issued.

### Task 4: User Management and Audit Explorer finish

**Files:**
- Modify: `client/src/pages/users-page.tsx`
- Modify: `client/src/pages/audit-page.tsx`
- Modify: `client/src/e2e/admin-console.spec.ts`

**Interfaces:** User list/create use existing Admin/auth endpoints and `{ success, data }` envelopes. Audit uses existing table/limit query and renders `changed_by` as actor; detail rendering redacts sensitive keys. Do not introduce user edit/deactivation/reset actions or unsupported audit filters.

- [ ] Add Playwright tests for user list/loading/error/empty, registration validation/success/failure/no duplicate submit, audit filtering/actor/detail/redaction.
- [ ] Run focused tests and confirm they fail against current pages.
- [ ] Implement inline feedback and usable empty/error states; refresh users after registration; render audit details through an explicit sensitive-key redactor.
- [ ] Re-run tests and verify no sensitive key values are rendered.

### Task 5: Client verification and rendered review

**Files:**
- Modify: `client/src/layouts/app-page.tsx` to keep notification UI truthful until a data source exists.
- Modify: `client/e2e/admin-console.spec.ts` only if verification gaps are found.

- [ ] Remove fabricated shell notification rows; keep a zero-count, useful empty state and verify it in Playwright.
- [ ] Run the local frontend-design-direction evidence checker against `client/ui-evidence/admin-command-center/evidence.json`.
- [ ] Run `cd client && npm run build`.
- [ ] Run `cd client && npm run lint`.
- [ ] Run `cd client && npx playwright test e2e/admin-console.spec.ts --project=desktop` with mocked API calls; do not run the existing broad API integration suite because it contains live write tests.
- [ ] Run focused Playwright captures/checks for 390×844, 768×1024, and 1440×900, keyboard interaction, and axe on the Admin surfaces.
- [ ] Confirm `client/src/pages/login-page.tsx` is unchanged and no file under `server/` was modified by this task.
- [ ] Report any live-API checks that could not be safely performed; do not claim Supabase integration passed based on mocked responses.

No commit step is included; wait for explicit user permission before committing or pushing.
