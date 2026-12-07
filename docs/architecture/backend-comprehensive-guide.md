# Trans-Track Backend: Comprehensive Operational Guide

This document explains the "engine room" of the Trans-Track system. It follows the PERN stack (Postgres, Express, React, Node) architecture, specifically designed for the Iligan Branch maritime logistics.

---

## 1. The Core Engine (Auto-Deduction)
The most critical part of the backend is the `AutoDeductionEngine`. 
*   **Atomic Booking**: When a Clerk books a waybill, the system doesn't just save a record. It "locks" the Voyage row in the database, subtracts the cargo square footage and cabin rooms, and saves the waybill in one single heartbeat. If the voyage is full, the whole process "rolls back" instantly so no data is corrupted.
*   **Self-Healing**: If a waybill is cancelled, the engine automatically "refunds" that capacity back to the voyage.

## 2. The Data Layer (Inheritance Model)
We use an Object-Oriented approach for our data. Every model (Waybill, Vessel, etc.) inherits from a `BaseEntity`.
*   **Security**: Routes never write raw SQL. They call methods like `waybill.transitionStatus()`.
*   **Audit Trail**: Every change is captured by a database trigger. The `audit_logs` table records the "Old Data" and "New Data," along with the `changed_by` ID of the staff member who performed the action.

## 3. Security & RBAC (Role-Based Access Control)
The system recognizes three distinct roles, enforced by the `authMiddleware`:
1.  **GATE_CLERK**: Can check in trucks, view waybills, and update tracking. Blocked from seeing executive revenue reports.
2.  **EXECUTIVE**: Can see the "Big Picture"—revenue totals, voyage utilization, and performance metrics via secure database Views (`v_executive_summary`).
3.  **ADMIN**: Full system access, including User Management and Master Data (Vessels/Ports) editing.

## 4. The Lifecycle (Forward-Only Guard)
To prevent data accidents, the backend enforces a strict "Forward-Only" lifecycle based on the `waybill_statuses` table:
1. `BOOKED` → 2. `EN_ROUTE` → 3. `GATE_CHECKED_IN` → 4. `STAGED` → 5. `LOADED` → 6. `IN_TRANSIT` → 7. `DELIVERED`.
*   A waybill cannot go from `DELIVERED` back to `BOOKED`. 
*   A waybill cannot be "Checked In" at the gate if it has already been "Loaded" onto the ship.

## 5. Public Tracking (Privacy Layer)
While staff use sequential IDs (WB-2026-0001), the public tracking uses a **Random 24-character Code**. 
*   **Shippers**: Use this code on the public portal to see their status history.
*   **Drivers**: Receive a temporary SMS/GPS link that expires after 48 hours. This protects your business data from being scraped by competitors.

## 6. API Map (Key Entry Points)
*   `POST /api/auth/login`: Issues a JWT (Secure Token).
*   `POST /api/waybills`: The entry point for the Auto-Deduction Engine.
*   `POST /api/gate/check-in`: Links a truck to a waybill and starts driver telemetry.
*   `GET /api/public/waybills/:code`: The portal for clients.

---

## 7. Production Checklist (Current State)
- [x] **Database Schema**: Fully optimized and unique-constrained.
- [x] **Authentication**: Secure bcrypt hashing and JWT expiration.
- [x] **Logic**: Capacity deduction and status guards verified.
- [x] **Audit**: Triggers active and attributing changes to users.
- [ ] **Frontend**: **PENDING.** The UI needs to be connected to these verified endpoints.
