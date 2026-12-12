# 📋 Trans-Track System: Comprehensive Concerns, Q&A Analysis & Implementation Blueprint

> **System Scope & Background**:  
> Trans-Track is a PERN-stack logistics and waybill management system designed specifically for **Trans-Asia Shipping Lines (Iligan City Branch)**. The system serves the Iligan City branch operations, managing maritime freight moving through Iligan Port (e.g., *Iligan ↔ Cebu*, *Iligan ↔ Ozamiz*, *Iligan ↔ Manila*).

---

## 📑 Table of Contents
0. [Master Issues, Decisions & Status Summary Table](#0-master-issues-decisions--status-summary-table)
0.1 [Progress Update (2026-12-12)](#01-progress-update-2026-12-12)
1. [Core Roles & Access Control: Admin vs. Clerk vs. Exec](#1-core-roles--access-control-admin-vs-clerk-vs-exec)
2. [Driver Phone, GPS Telemetry & SMS Tracking Removal](#2-driver-phone-gps-telemetry--sms-tracking-removal)
3. [Public Tracking: Waybill Number vs. 24-Hex Tracking Code](#3-public-tracking-waybill-number-vs-24-hex-tracking-code)
4. [Deck Capacity, Vessel Lifecycles & Iligan Port Operations](#4-deck-capacity-vessel-lifecycles--iligan-port-operations)
5. [Vessel Master Data: Removing Passenger & Cabin Fields](#5-vessel-master-data-removing-passenger--cabin-fields)
6. [Waybill Concepts: Shippers, Consignees, Payment Modes & Statuses](#6-waybill-concepts-shippers-consignees-payment-modes--statuses)
7. [The "Unpaid" Waybill Problem: Can It Book, Check In, or Load?](#7-the-unpaid-waybill-problem-can-it-book-check-in-or-load)
8. [Waybill Display Deficiencies (Freight, Cargo Type, Sq.Ft, Names)](#8-waybill-display-deficiencies-freight-cargo-type-sqft-names)
9. [Deck Allocation View: Remaining Space vs. Used Space](#9-deck-allocation-view-remaining-space-vs-used-space)
10. [Vessel Schedules: Route Context & The Iligan Focus](#10-vessel-schedules-route-context--the-iligan-focus)
11. [Audit Logs Overhaul: Activity History & Diff Views](#11-audit-logs-overhaul-activity-history--diff-views)
12. [UI/UX Cleanup: Redundant Close Buttons & Modal Layouts](#12-uiux-cleanup-redundant-close-buttons--modal-layouts)
13. [Group Member Task Allocation Matrix (4 Members)](#13-group-member-task-allocation-matrix-4-members)

---

## 0. 📊 Master Issues, Decisions & Status Summary Table

| # | Concern / Meeting Question | Root Cause / Domain Context | Architectural Decision & Solution | Primary Affected Files | Priority |
|---|---|---|---|---|---|
| **1** | *"Admin & clerk are one? Why two roles?"* | Branch Admin physically performs desk booking, gate check-in, cashiering, and loading. Separate clerk role created artificial locks. | Consolidate to **2 authenticated roles (`ADMIN`, `EXECUTIVE`)**. Admin has full operational read/write authority across the system. Public tracks without login. | `auth-context.tsx`<br>`protected-route.tsx`<br>`authMiddleware.js` | 🔴 High |
| **2** | *"Remove GPS stuff and driver ping? Driver phone what for?"* | Independent truck drivers do not install shipping line apps or carry telemetry beacons. SMS/GPS was dead complexity. | **Remove all driver GPS & phone inputs**. Replaced by 1-click **Staff Milestone Gate Check-In** (`BOOKED` ➔ `GATE_CHECKED_IN`). | `waybills-page.tsx`<br>`gateRoutes.js`<br>`TruckArrival.js` | 🔴 High |
| **3** | *"Client side tracking: Waybill Number, not tracking code"* | Customers hold paper receipts with **Waybill Number** (`WB-2026-000001`). Expecting a 24-character hex hash broke customer usability. | Change public search on `/track` to query by **Waybill Number** directly (`WHERE waybill_id = $1`). | `track-page.tsx`<br>`publicRoutes.js`<br>`publicService.js` | 🔴 High |
| **4** | *"Deck capacity: what for? How to reset if full or vessel arrives in Iligan?"* | Capacity belongs to a **Voyage**, not the physical vessel. Ships arriving in Iligan unload cargo (`DELIVERED`); next scheduled trip starts with 100% fresh capacity. | Enforce voyage state machine (`SCHEDULED` ➔ `BOARDING` ➔ `DEPARTED` ➔ `ARRIVED`). Scheduling a new voyage automatically resets deck space. | `deck-allocation-page.tsx`<br>`operationsRoutes.js`<br>`autoDeductionEngine.js` | 🔴 High |
| **5** | *"Add Vessel modal has passenger & cabin rooms on a cargo system"* | Passenger ferry fields were mistakenly included. Trans-Track focuses exclusively on commercial cargo & RORO vehicles. | **Remove passenger capacity & cabin rooms**. Add **Total Deck Area (sq.ft)** and **Max Payload (Metric Tons)**. | `fleet-page.tsx`<br>`masterRoutes.js`<br>`Vessel.js` | 🟡 Medium |
| **6** | *"What are Shipper & Consignee? Payment Mode vs Payment Status?"* | Unclear logistics terminology. Shippers send goods from Iligan; Consignees receive goods at destination. Modes are contract terms; Status is cashier balance. | Add field tooltips and explicit labels. Display Company Names (not IDs). Support `PREPAID`, `COLLECT`, `ACCOUNT` modes and `UNPAID`, `PARTIAL`, `PAID` statuses. | `waybills-page.tsx`<br>`waybillRoutes.js`<br>`Waybill.js` | 🔴 High |
| **7** | *"If unpaid can it book? Can it check in or load or deliver?"* | Shippers reserve space before paying. Prepaid must pay before loading. Collect pays at destination. Delivered strictly requires payment or Account credit. | Allow booking and gate check-in while `UNPAID`. Disallow final `DELIVERED` status if payment is still `UNPAID` (unless on corporate `ACCOUNT` terms). | `gateClerkService.js`<br>`waybills-page.tsx`<br>`Waybill.js` | 🔴 High |
| **8** | *"Waybill doesn't show freight charge (₱), cargo type, or space used"* | Backend view had the data, but frontend table and details modal omitted the columns and formatted them poorly. | Update table and modal to display **Company Names**, **Cargo Type**, **Deck Space (sq.ft)**, and **Freight Charge (₱)**. | `waybills-page.tsx`<br>`v_gate_clerk_waybills` | 🔴 High |
| **9** | *"Deck Allocation only shows sq.ft used; should show remaining space"* | Operations managers need to immediately see sellable remaining capacity, not mental math from total minus used. | Reconfigure hero stat card on `/deck-allocation` to prominently feature **Available Remaining Deck Space (sq.ft)**. | `deck-allocation-page.tsx`<br>`deck-overview-hero.tsx` | 🔴 High |
| **10** | *"Vessel schedules in waybills tab missing route context; must show Iligan"* | Schedules omitted origin/destination ports. The branch is Iligan, so all trips must clearly show Iligan as origin or destination. | Format route column explicitly as `Iligan Port (ILG) ➔ [Destination Port]` or `[Origin Port] ➔ Iligan Port (ILG)`. | `vessel-schedule-table.tsx`<br>`waybills-page.tsx` | 🟡 Medium |
| **11** | *"Audit logs very confusing; can't view details of actions or deck changes"* | Audit page showed raw database trigger table names (`INSERT on waybills`) with no inspection modal or plain-English description. | Transform trigger logs into **Human-Readable Business Events** with a click-to-open **Audit Detail slide-over** showing before/after diffs. | `audit-page.tsx`<br>`adminRoutes.js`<br>`adminService.js` | 🟡 Medium |
| **12** | *"Waybill modal has duplicate 'X' and 'Close' button"* | Redundant close buttons clutter vertical dialog space and push primary action buttons off the bottom of laptop screens. | **Remove footer Close button** and standardize on the dialog top-right `X` icon button. | `waybills-page.tsx` | 🟢 Low |

---

## 0.1 Progress Update (2026-12-12)

> **Last updated:** 2026-12-12 · Branch `frontend-interactive-v2`
>
> This section records what has been completed, what changed in the codebase, and what remains open from the 12 concerns above. Keep it updated after each work package.

### ✅ Completed since this analysis

| Item | What was done | Source |
|---|---|---|
| Payment tracking (Concerns 6/7) | Payment Mode selector in the booking modal, Payment column + status badge in the waybill table, "Mark as Partial / Paid" actions calling `PATCH /api/gate/waybills/:id/payment`, extended `NEXT_STATUS` progression | `2f52c61` |
| Profile & password reset (new) | Profile dropdown shows username + role; "Reset Password" opens a Contact Administrator modal (no self-service email reset); quiet "Staff sign in" back-link; `Key` icon | `3d485c5` |
| Frontend responsiveness (cross-cutting) | Data tables (waybills, allocated cargo, users, fleet, audit) collapse to stacked cards below 768px; dialog side margins on phones; deck-allocation hero uses local ship photo; page title/meta set | this session |
| Server support | Waybill payment status endpoint/fields, API rate-limit ceiling to 1000/15min, legacy route alias cleanup | `b1ac534`, `fb0708c`, `832c67b` |
| Waybill/schedule display pass (Concerns 3, 6, 8, 9, 10, 12) | Waybill-number tracking labels; shipper/consignee company names + cargo type/space/freight in details; Cargo + Freight list columns; remaining-space-first deck card with >90% "Capacity critical" warning; route column on schedules; redundant footer Close removed | this session |
| Voyage lifecycle + guards (Concerns 4, 7, 11) | Voyage status advance (SCHEDULED→BOARDING→DEPARTED→ARRIVED) with locked "in transit" deck view; Delivered blocked while unpaid unless ACCOUNT; audit logs human-readable with changed-field chips and a before/after slide-over drawer | this session |
| Vessel/tracking pre-backend shims (Concerns 3, 5) | Tracking input accepts a waybill number **or** the old tracking code; fleet form/table hide passenger & cabin and send `0` on create, so no schema change is needed just to keep the UI consistent | this session |
| Driver GPS/phone removal (Concern 2) | Removed driver-phone input, GPS tracking link/state, the `/track/:token` route, and `driver-track-page.tsx`; gate check-in is now 1-click | this session |
| Backend hardening (Concerns 1, 2, 3, 5, 7) | Public lookup accepts waybill number or tracking code; check-in no longer needs `driver_phone`; GPS/SMS ping routes/model/service removed; `DELIVERED` blocked unless PAID/ACCOUNT; `GATE_CLERK` treated as ADMIN; vessel tonnage/TEU columns added | this session |
| Client consolidation (Concerns 1, 5) | `GATE_CLERK` maps to `ADMIN` in routing/nav; staff creation offers only ADMIN/EXECUTIVE; fleet form/table now show Max Payload (MT) and TEU | this session |

### 📌 Remaining work (status as of 2026-12-12)

| # | Concern | Status | Scope | Next step |
|---|---|---|---|---|
| 1 | Consolidate to 2 roles (ADMIN + EXECUTIVE) | ✅ Done | Client + server | `authorizeRoles` maps legacy `GATE_CLERK` → `ADMIN`; UI routes/nav and staff-role options now use ADMIN/EXECUTIVE only. |
| 2 | Remove driver phone / GPS / `/track/:token` | ✅ Done (code; migration required) | Client + backend | 1-click check-in persists; ping routes/model/service removed. Apply `schema/apply_2026-12-12.sql` (driver_phone → nullable) with the deploy. |
| 3 | Public tracking by Waybill Number | ✅ Done | Client + backend | `publicService` matches `waybill_id` **or** `public_tracking_code`. |
| 4 | Voyage state machine + capacity UX | ✅ Done (client) | Client (+ operations route) | Status advance via `PATCH /master/voyages/:id`; "in transit" locked banner and disabled loading once departed. |
| 5 | Vessel master: remove passenger/cabin, add tonnage/TEU | ✅ Done (code + schema; legacy columns retained) | Client + backend | Migration adds `max_cargo_weight_tonnage` / `max_teu_capacity`; form/table collect and show Max Payload (MT) + TEU. Old `capacity`/`total_cabin_rooms` kept to avoid the rooms ripple. |
| 6 | Payment modes/statuses + company names | ✅ Done (client) | Client (+ view) | Payment UI done; shipper/consignee now resolved to company names via `/master/clients`. |
| 7 | Unpaid rules (block DELIVERED unless ACCOUNT) | ✅ Done | Client + backend | UI guard plus server rejects `DELIVERED` unless `PAID` or `ACCOUNT`. |
| 8 | Waybill display: freight ₱, cargo type, sq.ft, names | ✅ Done (client) | Client (+ view) | Cargo + Freight columns and full details (names, cargo type, space, freight) added. |
| 9 | Deck allocation: remaining primary + >90% warning | ✅ Done (client) | Client | Remaining space is now the primary card; amber/red "Capacity critical" warning above 90%. |
| 10 | Schedules show Iligan route context | ✅ Done (client) | Client | Route column (origin → destination) added to all schedule tables. |
| 11 | Audit logs human-readable + slide-over | ✅ Done (client) | Client (+ admin mapping) | Human-readable record/action labels, changed-field chips, and a before/after slide-over drawer. |
| 12 | Remove redundant modal "Close" footer | ✅ Done (client) | Client | Footer Close removed; top-right X remains. |

**Legend:** ❌ Not started · 🟡 Partial · ✅ Done

> **Verified:** `npm run build` (Vite, 533.26 kB) and `npm run lint` (0 errors, 19 warnings) on 2026-12-12. Backend files pass `node --check` (v26.13.1).

### 🧭 Client-only vs needs-backend

- **Completed end-to-end:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12.
- **Remaining actions (deploy, not code):** apply `schema/apply_2026-12-12.sql` with the backend deploy; optional Phase 2 drop of legacy `driver_phone`/token columns; optional server-side audit mapping (11).

### 🛠️ Remaining work by owner (handoff)

> **Env:** the backend runs on the existing variables — `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`, `JWT_SECRET`, `PORT` (optional `CLIENT_URL`, `NODE_ENV`). **No new env vars are required for any task below.** `.env` is gitignored — use the team/Supabase credentials.

> ⚠️ **#2 rollout order:** run `schema/apply_2026-12-12.sql` (it makes `driver_phone` nullable and drops the ping table) **before/with** deploying this backend. The new check-in omits `driver_phone`; without the migration the insert violates `NOT NULL`. Run the file's commented **Phase 2** only after check-in is verified live.

#### Backend (Art/Ash) — implemented 2026-12-12 (migration + deploy required)

| # | Task | Files / endpoint | Done when | Unblocks |
|---|---|---|---|---|
| 3 | Match by waybill number | `server/services/publicService.js` (`GET /api/public/waybills/:query`) | Both a waybill number **and** the old tracking code return the shipment | Public tracking (client already accepts both) |
| 2 | Gate check-in without driver phone + remove driver ping | `server/routes/gateRoutes.js`, `server/services/gateClerkService.js` (`POST /api/gate/check-in`); removed `server/routes/publicRoutes.js` (`/public/track/:token`), `server/models/DriverLocationPing.js`, `TruckArrival` token generation; migration drops telemetry | `driver_phone` no longer sent; no temp token; 1-click check-in persists; ping routes/model gone. **Apply `schema/apply_2026-12-12.sql` with the deploy** | Gate check-in + removal of GPS/SMS telemetry |
| 7 | Enforce Delivered-unpaid rule | `server/services/gateClerkService.js` (status update) | `DELIVERED` rejected when unpaid and mode ≠ ACCOUNT | Airtight #7 (client guard already added) |
| 1 | Consolidate roles | `server/middleware/authMiddleware.js`, `schema/*.sql` | Staff land on ADMIN/EXECUTIVE; `GATE_CLERK` tolerated as alias; admin endpoints reachable | Removing `GATE_CLERK` from client routing/nav |
| 5 | Vessel schema | `schema/init.sql`, `server/models/Vessel.js`, `server/routes/masterRoutes.js` | `max_cargo_weight_tonnage` / `max_teu_capacity` added; legacy columns retained for now | Tonnage/TEU fields in fleet form |

#### Client (this side) — implemented 2026-12-12

| # | Task | Where |
|---|---|---|
| 1 | `GATE_CLERK` → `ADMIN` alias; routes/nav and staff options consolidated | `App.tsx`, `layouts/protected-route.tsx`, `components/organisms/sidebar.tsx`, `contexts/auth-context.tsx`, `pages/users-page.tsx` |
| 5 | Max Payload / TEU in the fleet form and table | `pages/fleet-page.tsx` |

> **Maintenance rule:** after each task, update this section's status and add a row to "Completed since this analysis" with the commit hash.

---

## 1. 👥 Core Roles & Access Control: Admin vs. Clerk vs. Exec

### ❓ Question from Meeting:
> *"Admin and clerk are one. Please take note of that. There is no other staff for this system. There should only be two roles (for login) which is admin and exec. So I don't think we need more users for this. What do you think? What's the staff for? What's the clerk for? Why is admin and clerk one?"*

### 💡 Detailed Explanation & Analysis:
In the real-world branch office of Trans-Asia Shipping Lines in Iligan City:
* **The Branch Operations Admin** is the central person on site. They answer phone inquiries from shippers, book cargo waybills into the computer, verify trucks arriving at the port gate, oversee stevedores/deck loading on the pier, and collect cash or confirm corporate credit terms.
* Having separate `GATE_CLERK` and `ADMIN` logins created unnecessary friction, where an admin had to pretend to be a clerk or vice-versa. 
* Consolidating to **2 authenticated roles** simplifies the architecture:

```
┌────────────────────────────────────────────────────────────────────────┐
│                          AUTHENTICATION MODEL                          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
          ┌─────────────────────────┴─────────────────────────┐
          ▼                                                   ▼
┌──────────────────────────────────┐        ┌──────────────────────────────────┐
│              ADMIN               │        │            EXECUTIVE             │
│        (Operational Role)        │        │         (Management Role)        │
├──────────────────────────────────┤        ├──────────────────────────────────┤
│ • Full read/write across app     │        │ • Read-only dashboard & reports  │
│ • Waybill Booking & Cancellation │        │ • Revenue & collection analytics │
│ • Gate Check-in & Loading        │        │ • Deck utilization percentages   │
│ • Vessel & Port Master Data      │        │ • Export voyage reports (PDF/CSV)│
│ • User Accounts & Audit Logs     │        │ • No operational data entry      │
└──────────────────────────────────┘        └──────────────────────────────────┘
```

* **Public Users (Shippers/Consignees)** have **no login accounts**. They simply navigate to the public tracking URL and look up their cargo status using their Waybill Number.

### 🛠️ Implementation Instructions:
1. Update `client/src/layouts/protected-route.tsx` and `client/src/contexts/auth-context.tsx` so that `ADMIN` has universal access to all routes (`/waybills`, `/deck-allocation`, `/fleet`, `/users`, `/audit`, `/dashboard`).
2. Update backend `authMiddleware.js` so route authorizations use `authorizeRoles('ADMIN')` for operational endpoints.
3. Keep `GATE_CLERK` as a backward-compatible alias in the database enum, but all operational users default to `ADMIN`.

---

## 2. 🚛 Driver Phone, GPS Telemetry & SMS Tracking Removal

### ❓ Question from Meeting:
> *"Remove GPS stuff and driver ping. That's out of the equation since we remove driver users for this system. Driver phone??? What for??"*

### 💡 Detailed Explanation & Analysis:
* **Why this existed previously**: The codebase had prototype code for an automated driver tracking system where a gate clerk typed a driver's mobile phone number, sent an SMS link, and the driver's phone transmitted browser geolocation pings back to the server (`driver_location_pings`).
* **Why it's out of scope**: In Philippine domestic inter-island shipping (especially at Iligan Port), truck drivers are independent contractors hired by the shipper. They do not log into shipping line software or install custom tracking apps. Expecting clerks to record driver phones and drivers to maintain active GPS browser sessions is completely unrealistic.
* **The Real Workflow**: The system relies on **Staff Milestone Updates**:
  1. A truck reaches the Iligan terminal gate.
  2. The Admin clicks **"Check In at Gate"** on the waybill.
  3. Status immediately advances from `BOOKED` ➔ `GATE_CHECKED_IN`.
  4. No phone number or GPS link is required.

### 🛠️ Implementation Instructions:
1. In `client/src/pages/waybills-page.tsx`, remove the `<TextInput label="Driver phone" />` input form from the Waybill Details dialog. Replace the check-in form with a single button: **"Check In at Gate"**.
2. Remove any modal dialogs that display *"Driver link copied"* or generate `/track/:token` URLs.
3. In `server/routes/gateRoutes.js`, update `POST /api/gate/check-in` so `driver_phone` is optional or defaults to `'N/A'`.
4. Deprecate client route `/track/:token` (`client/src/pages/driver-track-page.tsx`) or redirect it to `/track`.

---

## 3. 🔎 Public Tracking: Waybill Number vs. 24-Hex Tracking Code

### ❓ Question from Meeting:
> *"Client side it should not be tracking code rather it should be waybill number."*

### 💡 Detailed Explanation & Analysis:
* **The Problem**: Previously, tracking required a random 24-character hexadecimal token (e.g. `fefe53674cd29e39f6f1853c`). A shipper or consignee holding a physical printed bill of lading / waybill paper has a human-readable **Waybill Number** (e.g., `WB-2026-000001`). They will never know or have access to a random database hash.
* **The Solution**: Public tracking must query directly by the **Waybill Number**:
  ```
  Customer Enters: [ WB-2026-000001 ] ──► GET /api/public/waybills/WB-2026-000001
  ```
* **Security Consideration**: Domestic freight waybill status is non-confidential public operational data (vessel, route, status, timestamp). Searching by Waybill Number is standard across all major domestic carriers (2GO, Trans-Asia, Cokaliong).

### 🛠️ Implementation Instructions:
1. In `server/routes/publicRoutes.js`, update `GET /waybills/:trackingCode` so it matches **either** `public_tracking_code` OR `waybill_id` (case-insensitive `UPPER(waybill_id) = UPPER($1)`).
2. In `client/src/pages/track-page.tsx`:
   - Change input placeholder from *"Enter 24-character tracking code..."* to *"Enter Waybill Number (e.g. WB-2026-000001)"*.
   - Update validation logic so standard waybill formats are accepted directly.

---

## 4. ⚓ Deck Capacity, Vessel Lifecycles & Iligan Port Operations

### ❓ Questions from Meeting:
> 1. *"How to reset remaining space on vessel if it is done?"*  
> 2. *"How can the admin know the vessel capacity, and it would change if it like arrived here on Iligan?? Since you see this system is for Iligan City admin and exec. When a vessel arrives here, the cargo would be unloaded. So yeah that's a design question."*  
> 3. *"How would the admin update the system if the vessel leaves the port and if it leaves the port would deck allocation be empty or show like 'waiting another cargo' and what should happen if the new vessel comes and if other vessel comes back?"*  
> 4. *"Deck capacity for? If it gets full?? How to reset it??"*

### 💡 Detailed Conceptual Design & Answers:

#### A. Vessel vs. Voyage: Why Capacity is NOT Attached to the Vessel Directly
* A ship (*DEMO RORO Vessel 1*) has a permanent physical deck area (e.g., `6,500 sq.ft`).
* However, space does not reset on the *vessel*; it resets on each **Voyage**.
* A **Voyage** represents a specific scheduled trip:
  - *Voyage VOY-001*: Departs Iligan Dec 20 ➔ Arrives Cebu Dec 22.
  - *Voyage VOY-002*: Departs Cebu Dec 23 ➔ Arrives Iligan Dec 25.
  - *Voyage VOY-003*: Departs Iligan Dec 26 ➔ Arrives Cebu Dec 28.

#### B. The Voyage Status State Machine

```
┌──────────────┐      ┌──────────────┐      ┌──────────────┐      ┌──────────────┐
│  SCHEDULED   │  ──► │   BOARDING   │  ──► │   DEPARTED   │  ──► │   ARRIVED    │
└──────┬───────┘      └──────┬───────┘      └──────┬───────┘      └──────┬───────┘
       │                     │                     │                     │
       ▼                     ▼                     ▼                     ▼
Voyage on calendar;   Vessel at pier;       Vessel has sailed     Vessel docked;
Waybills can be       Deck cargo being      out of Iligan Port;   Cargo is unloaded;
booked & reserved.    loaded into deck.     En route at sea.      Voyage complete.
```

#### C. Answers to Each Scenario:
1. **How to reset remaining space when a voyage is done?**
   - When a vessel finishes its trip, Admin sets voyage status to `ARRIVED`. All cargo on that voyage is marked `DELIVERED`.
   - When Admin schedules the **Next Voyage** for that vessel, the database automatically initializes `remaining_sqft = vessel.total_deck_sqft` (100% capacity restored).
2. **What happens when a vessel arrives in Iligan from another port (e.g. Cebu ➔ Iligan)?**
   - The incoming voyage arrives at Iligan pier. Admin clicks **"Mark Arrived & Discharge Cargo"**.
   - The inbound cargo is discharged/unloaded (`DELIVERED`).
   - The vessel is now physically empty at Iligan Port, ready for its outbound voyage.
3. **What does the Deck Allocation page show when a vessel leaves the port (`DEPARTED`)?**
   - It displays an informative status banner:  
     `"Vessel is currently In Transit / Departed. Deck allocation is locked. Select an upcoming scheduled voyage to allocate next outgoing cargo."`
4. **What if deck capacity gets full (`remaining_sqft <= 0`)?**
   - The database transaction raises an error: `"Insufficient voyage capacity for this booking."`
   - The frontend disables booking for that voyage and displays: *"Voyage fully booked."*
   - If a booking is cancelled before departure, capacity is **automatically refunded** back to the voyage in real time.

### 🛠️ Implementation Instructions:
1. In `server/routes/operationsRoutes.js`, ensure an endpoint exists to update voyage status (`PATCH /api/operations/voyages/:id/status`).
2. In `client/src/pages/deck-allocation-page.tsx`, if the selected voyage is `DEPARTED` or `ARRIVED`, show a clear badge and message stating that loading is locked for this trip.

---

## 5. 🚢 Vessel Master Data: Removing Passenger & Cabin Fields

### ❓ Question from Meeting:
> *"On add vessel modal, since this system is focused on cargo, why the fuck does it need passenger capacity and cabin rooms?? It's also missing more input to describe the vessel properly. I think we should remove the passenger capacity and cabin rooms input and other necessary data inputs to describe the vessel."*

### 💡 Detailed Explanation & Analysis:
* The system was originally seeded with passenger ferry concepts (`cabin_rooms`, `passenger_capacity`).
* Trans-Track's stated purpose is **commercial freight and RORO logistics**. Managing bunks, cabins, or passenger manifests is irrelevant and clutters the UI with useless inputs.
* Replacing passenger fields with industrial freight specifications gives the Admin what they actually need to manage deck space.

### Updated Vessel Entity Structure:

| Field Name | Type | Description |
|---|---|---|
| `vessel_name` | `VARCHAR(100)` | Name of vessel (e.g. *Trans-Asia 10*) |
| `vessel_type` | `ENUM` | `RORO_PASSENGER_CARGO`, `CARGO_ONLY`, `CONTAINER_CARRIER` |
| `total_deck_sqft` | `NUMERIC(10,2)` | Total usable cargo deck surface area in sq.ft |
| `max_cargo_weight_tonnage` | `NUMERIC(10,2)` | Maximum cargo payload in Metric Tons |
| `max_teu_capacity` | `INTEGER` | Optional: 20ft container equivalents (TEU) |
| `is_active` | `BOOLEAN` | Operational availability toggle |

### 🛠️ Implementation Instructions:
1. In `client/src/pages/fleet-page.tsx`, remove inputs for `passenger_capacity` and `total_cabin_rooms`.
2. Add fields for **Total Deck Space (sq.ft)** and **Max Cargo Weight (Metric Tons)**.
3. Update `server/routes/masterRoutes.js` and `server/models/Vessel.js` to omit cabin calculations.

---

## 6. 📄 Waybill Concepts: Shippers, Consignees, Payment Modes & Statuses

### ❓ Question from Meeting:
> *"Adding a new waybill modal. What's the shipper and consignee? Who are they and what's the difference? Payment mode I'm confused. What for?? Payment status for this also??"*

### 💡 Detailed Explanation & Analysis:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        THE WAYBILL CONTRACT                            │
├──────────────────────────────────┬─────────────────────────────────────┤
│ SHIPPER (The Sender)             │ CONSIGNEE (The Receiver)            │
│ Company in Iligan dropping off   │ Company in Cebu/Manila picking up   │
│ cargo at the terminal.           │ cargo at the destination terminal.  │
│ Example: "Luzon Freight Lines"   │ Example: "Visayan Fresh Wholesale"  │
└──────────────────────────────────┴─────────────────────────────────────┘
```

#### What is Payment Mode?
Payment Mode is the **contractual billing terms** agreed upon when the booking is created:
1. **`PREPAID`**: Shipper pays at the Iligan Port counter *before* the cargo is loaded onto the ship.
2. **`COLLECT`**: Consignee pays at the destination port cashier *before* taking delivery of cargo.
3. **`ACCOUNT`**: Corporate client with an approved monthly credit line (e.g., Nestle Philippines, San Miguel Corp). They are billed on account at the end of the month—no cash at the gate.

#### What is Payment Status?
Payment Status is the **real-time cashier payment state**:
* **`UNPAID`**: Payment has not yet been received.
* **`PARTIAL`**: Partial downpayment received at the counter.
* **`PAID`**: Freight charge fully settled and cleared.

---

## 7. 💳 The "Unpaid" Waybill Problem: Can It Book, Check In, or Load?

### ❓ Question from Meeting:
> *"I'm confused on the unpaid?? If unpaid? Can it be booked or check in or loaded? Who updates payment?"*

### 💡 Detailed Rules & Operational Matrix:

| Operational Stage | Can it be `UNPAID`? | Real-World Maritime Logistics Reason |
|---|---|---|
| **Booking (`BOOKED`)** | ✅ **YES** | Shippers book space days in advance by phone/desk before paying cash. |
| **Gate Check-In (`GATE_CHECKED_IN`)** | ✅ **YES** | Truck arrives at gate; driver parks in yard while processing papers with cashier. |
| **Yard Staging (`STAGED`)** | ✅ **YES** | Cargo waits in queue in the port terminal yard. |
| **Vessel Loading (`LOADED`)** | ⚠️ **CONDITIONAL** | • `PREPAID`: Must be marked `PAID` before loading.<br>• `COLLECT`: Allowed to load (paid at destination).<br>• `ACCOUNT`: Allowed to load (corporate billing). |
| **Delivery (`DELIVERED`)** | ❌ **NO (Strict Gate)** | Cargo is **never** released to consignee unless payment status is `PAID` (or `ACCOUNT`). |

#### Who Updates Payment?
The **Admin (acting as Terminal Cashier)**. When money is handed over the counter:
1. Admin clicks the waybill in `/waybills`.
2. Admin clicks **"Mark as Paid"** (or Partial).
3. The system changes `payment_status` to `PAID` and logs the action to `audit_logs`.

---

## 8. 🔍 Waybill Display Deficiencies (Freight, Cargo Type, Sq.Ft, Names)

### ❓ Question from Meeting:
> *"Waybill doesn't show freight charge, cargo type, and space used. It only shows IDs for shipper and consignee."*

### 💡 Detailed Explanation & Analysis:
* The current UI was displaying raw foreign key integers (e.g. `Shipper ID: 3`, `Consignee ID: 2`) instead of client company names.
* Crucial cargo attributes—`cargo_type` (`ROLLING_CARGO`, `LOOSE_CARGO`, `CONTAINER`), `cargo_sqft`, and `freight_charge` (₱)—were returned by the database view but not formatted into the table or modal.

### Table & Modal Upgrades:

```
┌────────────────────────────────────────────────────────────────────────┐
│ WAYBILL ROW DISPLAY                                                    │
├─────────────┬───────────┬──────────────┬─────────────┬─────────┬───────┤
│ Waybill No  │ Voyage    │ Shipper      │ Cargo Type  │ Space   │ ₱ Due │
├─────────────┼───────────┼──────────────┼─────────────┼─────────┼───────┤
│ WB-2026-001 │ VOY-001   │ Luzon Freight│ Rolling     │ 1,200 sf│₱180,00│
└─────────────┴───────────┴──────────────┴─────────────┴─────────┴───────┘
```

### 🛠️ Implementation Instructions:
1. In `client/src/pages/waybills-page.tsx`, update table columns and dialog `<dl>` items to display:
   - `Shipper: Demo Logistics Corp` (resolved from client list).
   - `Consignee: Fresh Distributors Inc` (resolved from client list).
   - `Cargo Type: Rolling Cargo`.
   - `Space Used: 1,200.00 sq.ft`.
   - `Freight Charge: ₱ 180,000.00` (formatted with `Intl.NumberFormat('en-PH')`).

---

## 9. 📊 Deck Allocation View: Remaining Space vs. Used Space

### ❓ Question from Meeting:
> *"Allocation deck we can only see the sqft used, it should be sqft remaining space."*

### 💡 Detailed Explanation & Analysis:
* In marine deck operations, the most critical question the operations manager asks is:  
  **"How much space do I have left to sell before this vessel sails?"**
* Highlighting *used space* requires mental math. Highlighting **Remaining Deck Space (sq.ft)** directly answers whether the vessel can accept another 10-wheeler truck (approx. 400 sq.ft) or 40ft container (approx. 320 sq.ft).

### UI Layout Solution for `/deck-allocation`:
* **Hero Stat 1 (Primary Highlight)**:  
  `Remaining Deck Space: 4,200.00 sq.ft Available` (Rendered in large, bold Navy text with a green indicator).
* **Hero Stat 2 (Secondary Context)**:  
  `Deck Utilization: 35% Used (2,300 / 6,500 sq.ft)`.
* **Utilization Alert**:  
  When utilization exceeds **90%**, a red/amber warning badge appears: `Capacity Critical`.

---

## 10. 🗓️ Vessel Schedules: Route Context & The Iligan Focus

### ❓ Question from Meeting:
> *"On vessel in waybills tab, it only shows departure and status. Okay??? It feels like a lot is missing. Since the system is for Iligan City admin and exec, waybills should show always Iligan if it is from or to."*

### 💡 Detailed Explanation & Analysis:
* The schedules table on the `/waybills` page was only showing `departure` and `voyage_status`.
* In an Iligan City maritime office, staff must immediately know if a ship is an **Outbound Departure from Iligan** or an **Inbound Arrival into Iligan**.
* Showing `Iligan Port (ILG) ➔ Cebu Base Port (CEB)` provides immediate geographical context.

### Required Table Columns:
1. **Voyage Number**: `VOY-TEST-001`
2. **Vessel**: `DEMO RORO Vessel 1`
3. **Route**: `Iligan Port (ILG) ➔ Cebu Base Port (CEB)`
4. **ETD (Departure)**: `Dec 20, 2026 08:00 AM`
5. **ETA (Arrival)**: `Dec 25, 2026 06:00 PM`
6. **Deck Capacity**: `5,000 / 6,500 sq.ft Available`
7. **Status**: `SCHEDULED` | `BOARDING` | `DEPARTED` | `ARRIVED`

---

## 11. 📜 Audit Logs Overhaul: Activity History & Diff Views

### ❓ Question from Meeting:
> *"Audit logs is very confusing. Audit logs should show history and I can't even view the details at the moment. It should show the audit of the other things that we will implement such as the deck allocation, allocated cargo if it is loaded, etc."*

### 💡 Detailed Explanation & Analysis:
* The `/audit` page currently displays raw SQL database triggers (`action: INSERT, table_name: waybills`).
* Non-technical managers and executives cannot understand database table names and JSON blobs.
* Audit logs must display **Human-Readable Business Events**:
  - `Waybill Booked (WB-2026-000001 reserved 1,200 sq.ft)`
  - `Gate Check-In Completed (Truck ABC-1234 arrived at Iligan Gate)`
  - `Cargo Loaded to Deck (Loaded onto DEMO RORO Vessel 1)`
  - `Payment Updated (Marked PAID by admin)`
  - `Voyage Departed (VOY-TEST-001 departed Iligan for Cebu)`

### Slide-Over Audit Detail Modal:
Clicking any audit log row should open a clean drawer/modal displaying:
* **Who did it**: `admin` (Operations Manager)
* **When**: Timestamp with exact date and time
* **What changed**: Clean key-value comparison:
  ```
  Status: STAGED ──► LOADED
  Updated By: Admin User #1
  Location: Iligan Port Deck 1
  ```

---

## 12. 🎨 UI/UX Cleanup: Redundant Close Buttons & Modal Layouts

### ❓ Question from Meeting:
> *"On the waybill modal, there's duplicate 'X' or 'Close' button. Remove close button and retain the 'X'."*

### 💡 Detailed Explanation & Analysis:
* Radix UI Dialog components provide an `X` icon button in the top-right corner by default.
* Having an additional `Close` button at the bottom footer is redundant, takes up valuable vertical screen space, and pushes primary action buttons (like *"Move to Loaded"* or *"Cancel Waybill"*) off-screen on smaller laptop displays.

### Rule:
* Retain the top-right `X` icon button.
* Remove redundant `<Button variant="secondary">Close</Button>` from modal footers.

---

## 13. ──────── Group Member Task Allocation Matrix (4 Members) ────────

The 12 architectural and UI areas are organized into **4 comprehensive work packages** for your 4-person development team (including yourself):

```
┌────────────────────────────────────────────────────────────────────────┐
│                   TEAM WORK PACKAGE RESPONSIBILITY                     │
├───────────────────┬───────────────────┬────────────────────────────────┤
│ Member 1 (Lead)   │ Operations & Auth │ Waybill UI, Payments, Roles    │
│ Member 2          │ Marine Operations │ Deck Allocation, Voyages, Cap  │
│ Member 3          │ Public Services   │ Public Tracking, Telemetry Cut │
│ Member 4          │ Master & Audit    │ Vessels, Schedules, Audit Logs │
└───────────────────┴───────────────────┴────────────────────────────────┘
```

### Detailed Breakdown per Team Member:

| Team Member | Module & Focus | Detailed Deliverables & Implementation Tasks | Target Code Files |
|---|---|---|---|
| **Member 1**<br>*(Lead Dev / You)* | **Operations Core, Waybills & Cashiering** | 1. **Role Consolidation**: Streamline app auth to 2 roles (`ADMIN` full write/read access, `EXECUTIVE` read-only).<br>2. **Waybill Table & Details Overhaul**: Display resolved Company Names (Shipper/Consignee), Cargo Type, Space Used (`sq.ft`), and Formatted Freight Charge (`₱ 180,000.00`).<br>3. **Over-the-Counter Cashiering**: Implement "Mark as Paid" and "Mark as Partial" buttons directly in the Waybill Details modal.<br>4. **Lifecycle Business Rules**: Ensure `UNPAID` waybills can book and check in, but block `DELIVERED` if unpaid (unless on `ACCOUNT`).<br>5. **Modal Polish**: Remove redundant footer `Close` button; retain the top-right `X`. | • `client/src/pages/waybills-page.tsx`<br>• `client/src/contexts/auth-context.tsx`<br>• `client/src/layouts/protected-route.tsx`<br>• `server/routes/gateRoutes.js`<br>• `server/services/gateClerkService.js`<br>• `server/middleware/authMiddleware.js` |
| **Member 2** | **Deck Allocation & Voyage Lifecycles** | 1. **Hero Metric Reorientation**: Update `/deck-allocation` hero card to prominently feature **Available Remaining Deck Space (`sq.ft`)** instead of used space.<br>2. **Capacity Warning Alerts**: Implement visual amber/red indicators when voyage deck utilization exceeds 90%.<br>3. **Voyage State Machine**: Add Admin status advancement controls on voyages (`SCHEDULED` ➔ `BOARDING` ➔ `DEPARTED` ➔ `ARRIVED`).<br>4. **Vessel Port States**: Implement clean "In Transit / Locked" UI state when a ship departs Iligan, and handle automatic 100% capacity reset when a new voyage is scheduled.<br>5. **Batch Cargo Loading**: Ensure the multi-checkbox cargo loader functions smoothly to move cargo from `STAGED` ➔ `LOADED`. | • `client/src/pages/deck-allocation-page.tsx`<br>• `client/src/components/organisms/deck-overview-hero.tsx`<br>• `client/src/components/organisms/allocated-cargo-table.tsx`<br>• `server/routes/operationsRoutes.js`<br>• `server/services/autoDeductionEngine.js`<br>• `server/models/Voyage.js` |
| **Member 3** | **Public Tracking & Dead Code Elimination** | 1. **Search by Waybill Number**: Reconfigure `/track` search input and backend endpoint to query directly by **Waybill Number** (e.g. `WB-2026-000001`) instead of the 24-hex hash.<br>2. **Removal of Driver Telemetry**: Remove Driver Phone inputs, "Copy Driver Link" popups, and the `/track/:token` driver ping route.<br>3. **1-Click Gate Check-In**: Simplify the gate check-in action in the waybill modal to a clean 1-click **"Check In at Gate"** button.<br>4. **Public Timeline Polish**: Format public tracking status history cards so shippers clearly see cargo progress (Origin Port ➔ Departure ➔ Destination). | • `client/src/pages/track-page.tsx`<br>• `client/src/pages/waybills-page.tsx`<br>• `client/src/App.tsx`<br>• `server/routes/publicRoutes.js`<br>• `server/services/publicService.js`<br>• `server/models/TruckArrival.js` |
| **Member 4** | **Vessel Master Data, Schedules & Audit Logs** | 1. **Cargo Vessel Master Data**: In `/fleet` "Add Vessel" modal, remove `passenger_capacity` and `cabin_rooms`. Add **Total Deck Area (`sq.ft`)** and **Max Payload Weight (Metric Tons)**.<br>2. **Iligan Route Context**: Update Vessel Schedules tables on `/schedule` and `/waybills` to explicitly display `Iligan Port (ILG)` as the Origin or Destination on every voyage.<br>3. **Human-Readable Audit Trail**: Transform raw SQL trigger strings (`INSERT on waybills`) into clear business event badges (`Waybill Booked`, `Gate Checked-In`, `Payment Updated`, `Vessel Departed`).<br>4. **Audit Details Slide-Over**: Build a click-to-open detail modal on `/audit` displaying who made the change, timestamp, and field-level before vs. after diffs. | • `client/src/pages/fleet-page.tsx`<br>• `client/src/pages/audit-page.tsx`<br>• `client/src/components/organisms/vessel-schedule-table.tsx`<br>• `server/routes/masterRoutes.js`<br>• `server/models/Vessel.js`<br>• `server/routes/adminRoutes.js` |

---

### 📅 Recommended Execution Order for the Team

```
Phase 1 (Foundations - Days 1 to 2):
• Member 1: Consolidate Auth to ADMIN & EXECUTIVE; clean up route protection.
• Member 3: Cut driver phone inputs & wire Public Tracking by Waybill Number.
• Member 4: Clean up Vessel modal (remove passenger/cabin fields).

Phase 2 (Core Workflows - Days 3 to 4):
• Member 1: Waybills table and modal upgrade (names, ₱ freight, sq.ft, payment updates).
• Member 2: Deck Allocation hero metric (Remaining Space) and Voyage status transitions.
• Member 4: Iligan route displays and Audit Log human-readable badges.

Phase 3 (Integration & Verification - Day 5):
• All Members: End-to-end testing with mock data across all 4 modules.
• Verification: Book Waybill ➔ Gate Check-In ➔ Mark Paid ➔ Batch Load Deck ➔ Sail Voyage ➔ Public Track.
```

---

*Document compiled & updated for Trans-Track System — Trans-Asia Shipping Lines (Iligan City Branch).*
