# Trans-Track Admin Command Center — Client UI Design

**Status:** Approved for client implementation by user on 2026-12-06

## Goal

Give Admin a coherent, role-correct command center with an operational dashboard, fleet management, user management, and audit review, aligned with the behavioral diagrams and existing client design system.

## Roles and workflow

- **ADMIN:** Dashboard, Fleet Registry, User Management, Audit Logs, and the operational screens permitted by the existing application/API.
- **EXECUTIVE:** Read-only Dashboard for metrics; no Admin management links.
- **GATE_CLERK:** Waybill and deck/gate operational screens.
- **CLIENT:** Public tracking and schedule; no staff account.

Admin flow: sign in → assess shipment/voyage state → open the relevant management or operational area → receive clear success/failure feedback. Executive flow remains metrics-focused. Gate Clerk flow follows the BPMD check-in/status-update process.

## Page design

### Dashboard
- Keep the KPI and visual shipment-status summary expected by the existing UI, and add an operational voyage-capacity view.
- Use real current lifecycle statuses, not unsupported “on time/delayed” claims. Group the seven known statuses into five labeled stages: Booked; En route; At gate/yard; Loaded/in transit; Delivered.
- Provide visible counts beside the donut so the chart is not color-only.
- Label the latest audit feed as recent activity, not a complete status timeline.
- Distinguish used cargo from remaining capacity; do not infer missing totals.

### Fleet Registry
- Separate vessels and ports; keep voyage scheduling distinct if included in the existing client routes.
- Show real fields and existing create/edit controls only. Never offer hard deletion for master data.
- Include loading, empty, validation, success, and error states.

### User Management
- Display the actual user list and roles; provide registration with inline feedback and refresh on success.
- Do not invent edit, deactivate, reset-password, or delete actions absent from the existing client/API behavior.

### Audit Logs
- Display time, table, action, record, and actor; bind actor to the API's `changed_by` field.
- Provide a detail view of before/after values, suppressing sensitive fields such as `password_hash`, public tracking codes, and temporary GPS tokens in rendered UI.
- Keep table/limit filters honest to the existing endpoint.

## Design direction

Use the existing Trans-Track navy/yellow tokens, Inter typography, white surfaces, and existing React/Tailwind components. Aim for a restrained, data-dense logistics console: clear hierarchy, readable tables, direct labels, responsive layouts, and subtle interaction feedback. No new dependencies or decorative visual system.

Accessibility requirements: semantic headings/controls, keyboard navigation and visible focus, chart text alternative/table, status meaning not conveyed by color alone, useful announced errors, and mobile/tablet reflow.

## Scope and constraints

- Client files only. Do not read, edit, or execute anything under `server/` during this implementation.
- Do not edit `client/src/pages/login-page.tsx`; user explicitly requested to leave login as-is. Login/security cleanup is deferred.
- No database or API changes, no new dependencies, no production data mutations.
- Preserve user changes and do not commit/push without explicit permission.
- Shared shell notifications must not display fabricated shipment alerts; show a neutral empty state until a real notification source is available.
- Existing API/documentation inconsistencies are handled as a verification risk: use current client integration contracts and report any inability to verify, rather than inventing fields.

## Acceptance criteria

- **AC-001 Role routing:** Given stored users with ADMIN, EXECUTIVE, and GATE_CLERK roles, the client displays only the appropriate navigation and protects the relevant routes. Admin can open Admin screens and permitted operations; Executive can open Dashboard but not Admin pages; Gate Clerk sees operations; public Client pages remain public. Verify with Playwright using synthetic localStorage users and intercepted API calls.
- **AC-002 Dashboard:** Given API responses using the existing `{success, data}` response envelope, Dashboard renders accurate KPI labels, lifecycle distribution counts, voyage capacity fields only when supplied, and recent audit activity without crashing. Failed/empty/partial requests show recoverable, clearly labeled states. Verify with Playwright fixtures for nonempty, empty, and failed API responses.
- **AC-003 Fleet:** Given successful vessel/port list responses, Fleet renders the relevant values; create/edit actions use existing client endpoint contracts and update the displayed rows on success. Invalid inputs and API failures show inline feedback; no hard-delete action is rendered. Verify with mocked Playwright requests; no write requests to a live database.
- **AC-004 Users:** Given an Admin user and API data, the list renders user identity/role without password fields; registration submits the expected fields, prevents duplicate submission while pending, shows success/error inline, and refreshes the list. Verify with mocked Playwright requests; no live account creation.
- **AC-005 Audit:** Given logs with `changed_by`, `old_data`, and `new_data`, the table displays the actor correctly, filters supported fields, and detail content omits sensitive keys. Empty/error states remain usable. Verify with Playwright fixtures.
- **AC-006 Finish:** `npm run build` and `npm run lint` pass in `client/`; responsive and accessibility checks are recorded for 390×844, 768×1024, and 1440×900. Login file remains unchanged, and no server files are modified.
- **AC-007 Shell notifications:** Given no connected notification API, opening Notifications shows a truthful empty state, no unread count, and no sample shipment alerts. Verify with a rendered Playwright test.

## Known limits

- `docs/api/contracts.md` is not fully consistent with the previously inspected runtime routes. This client-only task will not reconcile server code or API documentation. Any response/permission mismatch found during available read-only verification will be reported as a blocker/limitation rather than hidden with mock production data.
- This implementation does not rotate or remove the login credentials previously placed in the frontend because the user explicitly deferred login/security work; this remains a deployment risk until separately addressed.
