# Trans-Track System — Maritime Fleet, Waybill & Cargo Operations Portal

[![Version](https://img.shields.io/badge/version-1.0.0-0B2545?style=flat-square)](./package.json)
[![License](https://img.shields.io/badge/license-ISC-1E6091?style=flat-square)](./package.json)
[![Build Status](https://img.shields.io/badge/build-passing%20(16%2F16%20API%20tests%20%7C%200%20lint%20errors)-16A34A?style=flat-square)](#)

> **An operational command center and public shipment portal for Trans-Asia Shipping Lines (Iligan City Branch)** — bridging port gate operations, vessel deck allocation, cashiering, and executive analytics in a single unified platform.

---

## Overview

Port cargo operations at the branch level traditionally rely on paper waybills, physical manifests, and manual Viber/spreadsheet updates centered around a single Officer-in-Charge. **Trans-Track** digitizes that end-to-end workflow so operations staff, executives, and shipping clients work from one live source of truth:

| Operational Bottleneck | Trans-Track Solution |
| :--- | :--- |
| Manual waybill & freight tallying | Atomic waybill booking with automatic deck space deduction and cashier status tracking |
| Overbooking & vessel loading delays | Real-time voyage capacity calculation, prepaid loading gates, and berth-to-deck manifest allocation |
| Fragmented executive reporting | Live read-only Shipping Analytics dashboard (Philippine Standard Time) with per-voyage breakdown modals and CSV exports |
| Frequent client calls to port staff | Public self-service shipment tracking (`/track`) and live vessel schedule lookup (`/schedule`) |

---

## Project Demo

- **Backend API:** `https://trans-track-system.onrender.com/api`
- **Public Tracking Sample:** Open `/track` on the deployed portal and look up waybill **`2613678`** (`MV Trans-Asia 18`, Cebu → Iligan).
- **Staff Access:** Managed internally through `/login` with role-based permissions (`ADMIN` and `EXECUTIVE`). *Proprietary business deployment — not open for external public registration or third-party installation.*

---

## Key Features

- **Waybill Issuance & Atomic Auto-Deduction:** Booking a waybill (`YYXXXXX` secret-seeded ID format, e.g., `2613678`) locks the voyage row inside a database transaction, deducts `cargo_sqft`, enforces `shipper_id !== consignee_id`, and rejects overbooking with `409 Conflict`.
- **Gate Check-In & Cashiering Lifecycle:** Single-entry gate check-in (`BOOKED → GATE_CHECKED_IN → STAGED → LOADED → IN_TRANSIT → DELIVERED`), payment mode controls (`PREPAID`, `COLLECT`, `ACCOUNT`), and payment settlement gates (prepaid cargo cannot be loaded until marked `PAID`; cargo cannot be marked `DELIVERED` until `PAID` unless on `ACCOUNT` terms).
- **Deck Allocation & Voyage Management:** Filter active vessels/voyages, inspect remaining deck square footage, enforce one active voyage per vessel, transition voyage stages (`SCHEDULED → BOARDING → DEPARTED → ARRIVED`), and batch-load eligible cargo onto vessels.
- **Executive Shipping Analytics:** Unified filter bar (`Today`, `7D`, `30D`, `All`, custom PHT date ranges, vessel, and status), live KPI strip, sortable voyage summary, drill-down capacity/collection/cargo-mix modals, daily revenue breakdown, and CSV export.
- **Public Self-Service Portal:** Unauthenticated schedule board and waybill progress tracker (7-step timeline) with rate-limited lookups and masked shipper identity.
- **Audit Logging & RBAC:** Database triggers capture `INSERT`/`UPDATE`/`DELETE` operations with acting user attribution (`app.user_id`) and password-hash scrubbing.

### Staff Roles & Access

| Role | Access Level | Capabilities |
| :--- | :--- | :--- |
| **`ADMIN`** | Full Operations & Admin | Waybill booking/cancellation, gate check-in, cashiering, deck allocation, fleet/port/voyage/client directory, user management, audit logs, and analytics |
| **`EXECUTIVE`** | Strict Read-Only | Executive Shipping Analytics dashboard, voyage breakdown modals, and read-only operational alerts |
| **Client (Public)** | Unauthenticated | Public vessel schedules (`/schedule`) and waybill status timeline (`/track`) |

---

## Tech Stack

### Frontend
- **Core:** React 19, TypeScript 7, Vite 8
- **UI & Styling:** Tailwind CSS 3, Radix UI (`Dialog`, `Dropdown Menu`, `Scroll Area`, `Tooltip`), Lucide Icons
- **Routing & HTTP:** React Router 7, centralized Axios client with token injection & `401` session guard (`client/src/lib/api.ts`)
- **Quality & Verification:** `oxlint`, TypeScript compiler (`tsc -b`), Playwright + `@axe-core/playwright`

### Backend
- **Runtime & Framework:** Node.js 24, Express 5 (CommonJS REST API)
- **Database Access:** PostgreSQL (`pg` connection pool with transactional `withTransaction` & row-level locks)
- **Security & Validation:** JSON Web Tokens (`jsonwebtoken`), `bcrypt`, `helmet`, `cors` (strict origin allowlist), `express-rate-limit` (proxy-aware global, login, and anti-enumeration public limiters), `express-validator`
- **Testing:** Node.js native test runner (`node --test`) covering API security, rate limiting, and concurrency/validation contracts

### Infrastructure
- **Frontend Hosting:** Vercel (Static SPA with `client/vercel.json` rewrite rules)
- **Backend Hosting:** Render Web Service (`npm start` → `node server/server.js`)
- **Database:** Managed PostgreSQL on Supabase (connected via IPv4 Session Pooler with TLS)

---

## Prerequisites

Because this is a private business operations system, the deployed environment requires the following managed services and configuration variables:

- **Cloud Services:** Supabase PostgreSQL project (with `schema/init.sql`, `audit_triggers.sql`, `rbac_views.sql`, and migration scripts applied), Render Web Service, and Vercel Project.
- **Backend Environment Variables (Render):**
  - `NODE_ENV=production`
  - `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL=true`
  - `JWT_SECRET` (minimum 32 characters; server fails fast on startup if missing or weak)
  - `CLIENT_URL` (exact Vercel frontend origin for CORS)
- **Frontend Environment Variable (Vercel):**
  - `VITE_API_URL` (deployed Render API URL ending in `/api`)

---

## Project Structure

```text
Trans-Track-System/
├── client/                          # React + TypeScript SPA (Vercel root directory)
│   ├── vercel.json                  # SPA route rewrites for client-side navigation
│   ├── vite.config.ts               # Vite configuration + production env check
│   ├── src/
│   │   ├── components/
│   │   │   ├── ui/                  # Reusable design-system primitives (Button, Dialog, Table...)
│   │   │   ├── molecules/           # Forms & composite widgets (TrackForm, SearchPanel, VesselSelect...)
│   │   │   └── organisms/           # Domain modules (Sidebar, DataTable, AllocatedCargoTable...)
│   │   ├── contexts/                # AuthContext (JWT state, role mapping, 401 session handler)
│   │   ├── layouts/                 # AppShell, AuthShell, ProtectedRoute, live alert notifications
│   │   ├── lib/                     # Shared Axios instance (api.ts), voyage & export utilities
│   │   ├── pages/                   # Route views (Login, Dashboard, Waybills, Deck Allocation,
│   │   │                            #   Fleet/Master, Users, Audit, Schedule, Track)
│   │   └── types/                   # Shared TypeScript interfaces
│   └── e2e/                         # Playwright end-to-end & accessibility test specs
├── server/                          # Express 5 REST API (Render Web Service)
│   ├── server.js                    # Express app, Helmet/CORS/rate-limit middleware, route mounts
│   ├── config.js                    # Strict startup environment & JWT_SECRET validation
│   ├── db.js                        # SSL-aware pg Pool & parameterized transaction helper
│   ├── middleware/                  # JWT authentication & RBAC authorization guards
│   ├── routes/                      # Thin route controllers (auth, waybills, gate, operations,
│   │                                #   master, executive, admin, public)
│   ├── services/                    # Business orchestration & atomic autoDeductionEngine
│   ├── models/                      # Domain models (Waybill, Voyage, Vessel, Client, Port, User,
│   │                                #   TruckArrival, WaybillStatusLog)
│   └── tests/                       # Security, rate-limit, validation & stability test suites
├── schema/                          # PostgreSQL DDL, triggers, RBAC views & migration scripts
└── docs/                            # System architecture, API contracts, schema & audit records
```

---

## API Overview

All endpoints are served under `/api` and follow the contracts in [`docs/api/contracts.md`](docs/api/contracts.md):

| Mount | Access | Purpose |
| :--- | :--- | :--- |
| `/api/auth` | Public / `ADMIN` | Staff authentication (`POST /login`) and `ADMIN` user registration (`POST /register`) |
| `/api/public` | Public (no auth) | Live vessel schedules (`GET /voyages`) and rate-limited tracking (`GET /waybills/:id`) |
| `/api/waybills` | `ADMIN` | Atomic waybill creation (capacity auto-deduction) and cancellation |
| `/api/gate` | `ADMIN` | Gate waybill queue, single-entry truck check-in, lifecycle & payment updates |
| `/api/operations` | `ADMIN` | Voyage cargo manifest & batch deck loading |
| `/api/master` | `ADMIN` | Master directory management (`vessels`, `ports`, `voyages`, `clients`) |
| `/api/executive` | `EXECUTIVE`, `ADMIN` | Read-only operational metrics & per-voyage capacity/financial breakdowns |
| `/api/admin` | `ADMIN` | Staff directory listing and scrubbed `audit_logs` inspection |

---

## Architecture & System Diagrams

### 1. System Context Diagram

```mermaid
flowchart LR
    Admin["Branch Admin / OIC<br/>(Operations, Cashiering, Deck Loading)"]
    Exec["Executive<br/>(Read-Only Analytics)"]
    Client["Shipping Client / Consignee<br/>(Unauthenticated)"]

    subgraph Cloud["Trans-Track Production Platform"]
        FE["React + TypeScript SPA<br/>(Vercel Edge)"]
        API["Express 5 REST API<br/>(Render Web Service)"]
        DB[("PostgreSQL Database<br/>(Supabase IPv4 Session Pooler)")]
    end

    Admin -->|"JWT + Operations, Waybills & Master Data"| FE
    Exec -->|"JWT + Read-Only Dashboard & Reports"| FE
    Client -->|"Public Tracking No. (e.g. 2613678) & Schedules"| FE
    FE -->|"HTTPS / JSON + Strict CORS Allowlist"| API
    API -->|"TLS + Parameterized SQL & Row Locks"| DB
```

### 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    ports {
        int port_id PK
        varchar port_code UK
        varchar port_name
        varchar city
        varchar province
    }

    vessels {
        int vessel_id PK
        int capacity
        enum vessel_type
        varchar vessel_name UK
        decimal total_deck_sqft
        int total_cabin_rooms
        decimal max_cargo_weight_tons
        int max_teu_capacity
        enum status
        boolean is_active
    }

    voyages {
        int voyage_id PK
        int vessel_id FK
        int origin_port_id FK
        int destination_port_id FK
        varchar voyage_number UK
        timestamp departure
        timestamp estimated_arrival
        decimal remaining_sqft
        int remaining_rooms
        enum voyage_status
    }

    clients {
        int client_id PK
        enum client_type
        varchar company_name UK
        varchar contact_person
        varchar phone_number
        varchar email
    }

    payment_statuses {
        int payment_id PK
        varchar payment_code UK
        varchar payment_name
    }

    waybill_statuses {
        int status_id PK
        varchar status_code UK
        varchar status_name
        text description
        int sequence_order
    }

    users {
        int user_id PK
        varchar username UK
        varchar password_hash
        varchar first_name
        varchar last_name
        enum role
    }

    waybills {
        varchar waybill_id PK
        varchar public_tracking_code UK
        int voyage_id FK
        int shipper_id FK
        int consignee_id FK
        int current_status_id FK
        int payment_status_id FK
        text cargo_description
        int quantity
        decimal total_weight_kg
        enum cargo_type
        decimal cargo_sqft
        int booked_rooms
        decimal freight_charge
        varchar vehicle_plate
        enum payment_mode
        varchar official_receipt_no
        timestamp created_at
    }

    waybill_status_log {
        int log_id PK
        varchar waybill_id FK
        int updated_by_user FK
        int previous_status_id FK
        int new_status_id FK
        varchar location_name
        text remarks
        timestamp logged_at
    }

    truck_arrivals {
        int arrival_id PK
        varchar waybill_id FK
        int gate_clerk_id FK
        timestamp eta_timestamp
        timestamp gate_checkin_time
    }

    ports ||--o{ voyages : "origin_port"
    ports ||--o{ voyages : "destination_port"
    vessels ||--o{ voyages : "operates"
    clients ||--o{ waybills : "shipper"
    clients ||--o{ waybills : "consignee"
    voyages ||--o{ waybills : "carries"
    waybill_statuses ||--o{ waybills : "tracks_status"
    payment_statuses ||--o{ waybills : "tracks_payment"
    waybills ||--o{ waybill_status_log : "has_logs"
    users ||--o{ waybill_status_log : "updates_status"
    waybill_statuses ||--o{ waybill_status_log : "previous_status"
    waybill_statuses ||--o{ waybill_status_log : "new_status"
    users ||--o{ truck_arrivals : "clerks_entry"
    waybills ||--o| truck_arrivals : "single_entry_gate"
```

### 3. Domain Class Diagram

```mermaid
classDiagram
    direction LR

    class BaseEntity {
        <<abstract>>
        #created_at: Date
        #updated_at: Date
    }

    class BaseAuditEntity {
        <<abstract>>
        #created_by: number
        #updated_by: number
    }

    BaseEntity <|-- BaseAuditEntity
    BaseEntity <|-- Port
    BaseEntity <|-- Vessel
    BaseAuditEntity <|-- Voyage
    BaseAuditEntity <|-- Client
    BaseAuditEntity <|-- Waybill

    class Port {
        -port_id: number
        -port_code: string
        -port_name: string
        -city: string
        -province: string
        +updateDetails(fields): Promise~Port~
    }

    class Vessel {
        -vessel_id: number
        -vessel_type: VesselType
        -vessel_name: string
        -total_deck_sqft: number
        -max_cargo_weight_tons: number
        -max_teu_capacity: number
        -status: OperationalStatus
        -is_active: boolean
        +updateOperationalStatus(newStatus): Promise~Vessel~
        +setActive(isActive): Promise~Vessel~
    }

    class Voyage {
        -voyage_id: number
        -vessel_id: number
        -origin_port_id: number
        -destination_port_id: number
        -voyage_number: string
        -departure: Date
        -estimated_arrival: Date
        -remaining_sqft: number
        -voyage_status: VoyageStatus
        +deductCapacity(client, sqft, rooms): Promise~object~
        +restoreCapacity(client, sqft, rooms): Promise~object~
        +updateStatus(status, client): Promise~Voyage~
    }

    class Client {
        -client_id: number
        -client_type: ClientType
        -company_name: string
        -contact_person: string
        -phone_number: string
        -email: string
        +updateDetails(fields): Promise~Client~
    }

    class User {
        -user_id: number
        -username: string
        -password_hash: string
        -first_name: string
        -last_name: string
        -role: UserRole
    }

    class Waybill {
        -waybill_id: string
        -public_tracking_code: string
        -voyage_id: number
        -shipper_id: number
        -consignee_id: number
        -cargo_type: CargoType
        -cargo_sqft: number
        -freight_charge: number
        -payment_mode: PaymentMode
        +deriveSeededNumber(seq, yy)$ string
        +computeFreight(): number
        +transitionStatus(newStatusId, userId, location, remarks, client): Promise~WaybillStatusLog~
    }

    class WaybillStatusLog {
        -log_id: number
        -waybill_id: string
        -updated_by_user: number
        -previous_status_id: number
        -new_status_id: number
        -location_name: string
        -remarks: string
        -logged_at: Date
    }

    class TruckArrival {
        -arrival_id: number
        -waybill_id: string
        -gate_clerk_id: number
        -eta_timestamp: Date
        -gate_checkin_time: Date
    }

    Port "1" -- "*" Voyage : origin
    Port "1" -- "*" Voyage : destination
    Vessel "1" -- "*" Voyage : assigned_to
    Client "1" -- "*" Waybill : shipper
    Client "1" -- "*" Waybill : consignee
    Voyage "1" -- "*" Waybill : contains
    Waybill "1" *-- "*" WaybillStatusLog : history
    User "1" -- "*" WaybillStatusLog : logged_by
    User "1" -- "*" TruckArrival : processed_by
    Waybill "1" -- "0..1" TruckArrival : tracks
```

*Additional visual artifacts (Use Case, Collaboration, Business Process Model, and ERD exports) are archived in [`Docs/diagrams/`](Docs/diagrams/).*

---

## License

ISC License — internal business software for **Trans-Asia Shipping Lines (Iligan City Branch)**.
