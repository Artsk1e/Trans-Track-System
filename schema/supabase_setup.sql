-- ============================================================================
-- Trans-Track — Supabase Setup (run blocks in order, in the Supabase SQL Editor)
--
-- HOW TO USE:
--   Run STEP 0 first and check the output. Skip any later block whose
--   verification says the data already exists (every block is idempotent,
--   so re-running is always safe).
--
--   The schema (tables + enums) must already exist. If STEP 0 shows 0 tables,
--   run schema/init.sql FIRST, then come back here.
--   NEVER run schema changes against the live DB without updating
--   schema/*.sql to match (project rule).
-- ============================================================================


-- ============================================================================
-- STEP 0 — VERIFY CURRENT STATE (run this first, read the output)
-- ============================================================================
SELECT 'tables' AS what, count(*) AS n FROM information_schema.tables
 WHERE table_schema = 'public'
UNION ALL
SELECT 'payment_statuses', count(*) FROM payment_statuses
UNION ALL
SELECT 'waybill_statuses', count(*) FROM waybill_statuses
UNION ALL
SELECT 'users', count(*) FROM users
UNION ALL
SELECT 'ports', count(*) FROM ports
UNION ALL
SELECT 'vessels', count(*) FROM vessels
UNION ALL
SELECT 'clients', count(*) FROM clients
UNION ALL
SELECT 'voyages', count(*) FROM voyages
UNION ALL
SELECT 'audit_logs', count(*) FROM audit_logs;

-- Expected after full setup: payment_statuses 4, waybill_statuses 7,
-- users 3, ports 5, vessels 3, clients 3, voyages 3.


-- ============================================================================
-- STEP 1 — REFERENCE DATA (statuses). Skip if STEP 0 shows 4 + 7 already.
-- (This is the canonical lifecycle from schema/init.sql — the backend code
--  expects GATE_CHECKED_IN, STAGED, etc. Do NOT use server/seeds/test-data.sql;
--  it contains an older, conflicting status set.)
-- ============================================================================
INSERT INTO payment_statuses (payment_code, payment_name) VALUES
    ('UNPAID', 'Unpaid'),
    ('PAID', 'Paid'),
    ('PARTIAL', 'Partially Paid'),
    ('REFUNDED', 'Refunded')
ON CONFLICT (payment_code) DO NOTHING;

INSERT INTO waybill_statuses (status_code, status_name, description, sequence_order) VALUES
    ('BOOKED', 'Booked', 'Cargo booking has been registered and allocated to a voyage.', 1),
    ('EN_ROUTE', 'En Route', 'Truck is traveling toward the port terminal.', 2),
    ('GATE_CHECKED_IN', 'Gate Checked In', 'Truck has arrived at the port gate and passed initial entry processing.', 3),
    ('STAGED', 'Staged', 'Cargo is staged in the port yard awaiting vessel loading.', 4),
    ('LOADED', 'Loaded', 'Cargo has been successfully loaded onto the vessel deck.', 5),
    ('IN_TRANSIT', 'In Transit', 'Vessel has departed and is currently traveling to the destination port.', 6),
    ('DELIVERED', 'Delivered', 'Cargo has arrived at the destination port and been handed over to the consignee.', 7)
ON CONFLICT (status_code) DO NOTHING;


-- ============================================================================
-- STEP 2 — BOOTSTRAP LOGIN ACCOUNTS (TEMPORARY PASSWORDS — change after first
-- login via the app; there is no change-password endpoint yet, so an ADMIN
-- can re-register replacement users, or re-run this block with new hashes:
--   node -e "console.log(require('bcrypt').hashSync('NEW_PASS', 10))")
--
-- These UPDATEs replace the placeholder hashes that schema/init.sql inserts
-- ($2b$10$super_secret_* — those can never log in).
-- ============================================================================
UPDATE users SET password_hash = '$2b$10$udcgpHTidOnotrsQ3rq7p.478m/YAxT7iRvXMZ6jw0.e/O/JsX9rq'
WHERE username = 'admin';
UPDATE users SET password_hash = '$2b$10$1ic1YVHQVED0/TBXPAZKzuWM/RvhJep9JRqb6Bn7x7XoHNQPlpZGK'
WHERE username = 'exec';
UPDATE users SET password_hash = '$2b$10$ZPrxPxzyNpuz0sA5z3X54uKpWJOpNTKFjF4TJrw2MdHVOADH1ib.O'
WHERE username = 'clerk';

-- Only if STEP 0 showed 0 users (init.sql never ran its seed), insert instead:
INSERT INTO users (username, password_hash, first_name, last_name, role) VALUES
    ('admin', '$2b$10$udcgpHTidOnotrsQ3rq7p.478m/YAxT7iRvXMZ6jw0.e/O/JsX9rq', 'System', 'Admin', 'ADMIN'),
    ('exec',  '$2b$10$1ic1YVHQVED0/TBXPAZKzuWM/RvhJep9JRqb6Bn7x7XoHNQPlpZGK', 'Executive', 'Manager', 'EXECUTIVE'),
    ('clerk', '$2b$10$ZPrxPxzyNpuz0sA5z3X54uKpWJOpNTKFjF4TJrw2MdHVOADH1ib.O', 'Gate', 'Clerk', 'GATE_CLERK')
ON CONFLICT (username) DO NOTHING;

-- TEMPORARY PASSWORDS: shared with you in chat when this file was created —
-- NOT stored here. Change them after first login (see node one-liner above).
-- If lost: re-run this block with a fresh hash to reset any account.


-- ============================================================================
-- STEP 3 — BASELINE MASTER DATA (demo fleet). Skip if STEP 0 shows ports 5.
-- (Copied verbatim from schema/seed_baseline.sql)
-- ============================================================================
INSERT INTO ports (port_code, port_name, city, province) VALUES
    ('ILG', 'Iligan Port', 'Iligan City', 'Lanao del Norte'),
    ('CEB', 'Cebu Base Port', 'Cebu City', 'Cebu'),
    ('CGY', 'Cagayan de Oro Port', 'Cagayan de Oro City', 'Misamis Oriental'),
    ('MNL', 'Manila South Harbor', 'Manila', 'Metro Manila'),
    ('OZC', 'Ozamiz Port', 'Ozamiz City', 'Misamis Occidental')
ON CONFLICT (port_code) DO NOTHING;

INSERT INTO vessels (capacity, vessel_type, vessel_name, total_deck_sqft, total_cabin_rooms, max_cargo_weight_tons) VALUES
    (50, 'RORO', 'DEMO RORO Vessel 1', 24000, 60, 5000),
    (80, 'PASSENGER_CARGO', 'DEMO Passenger Vessel 2', 18500, 120, 3500),
    (100, 'CARGO_ONLY', 'DEMO Cargo Vessel 3', 30000, 0, 8000)
ON CONFLICT DO NOTHING;

INSERT INTO clients (client_type, company_name, contact_person, phone_number, email) VALUES
    ('BOTH', 'Demo Logistics Corp', 'Juan Dela Cruz', '09171112222', 'demo.logistics@example.com'),
    ('SHIPPER', 'Demo Container Depot Inc', 'Maria Santos', '09173334444', 'demo.depot@example.com'),
    ('CONSIGNEE', 'Demo Fresh Distributors', 'Pedro Ramos', '09175556666', 'demo.fresh@example.com')
ON CONFLICT DO NOTHING;

INSERT INTO voyages (vessel_id, origin_port_id, destination_port_id, voyage_number, departure, estimated_arrival, remaining_sqft, remaining_rooms, voyage_status)
SELECT
    ve.vessel_id,
    po1.port_id,
    po2.port_id,
    v.voyage_number,
    CURRENT_TIMESTAMP + v.dept_offset,
    CURRENT_TIMESTAMP + v.arr_offset,
    ve.total_deck_sqft,
    ve.total_cabin_rooms,
    'SCHEDULED'
FROM (VALUES
    ('DEMO RORO Vessel 1', 'ILG', 'CEB', 'VOY-DEMO-001', INTERVAL '2 days', INTERVAL '3 days'),
    ('DEMO Passenger Vessel 2', 'CEB', 'CGY', 'VOY-DEMO-002', INTERVAL '3 days', INTERVAL '4 days'),
    ('DEMO Cargo Vessel 3', 'ILG', 'MNL', 'VOY-DEMO-003', INTERVAL '5 days', INTERVAL '6 days')
) AS v(vessel_name, origin_code, dest_code, voyage_number, dept_offset, arr_offset)
JOIN vessels ve ON ve.vessel_name = v.vessel_name
JOIN ports po1 ON po1.port_code = v.origin_code
JOIN ports po2 ON po2.port_code = v.dest_code
WHERE NOT EXISTS (SELECT 1 FROM voyages x WHERE x.voyage_number = v.voyage_number);


-- ============================================================================
-- STEP 4 — AUDIT TRIGGERS. Skip if STEP 0 shows audit_logs exists.
-- (Copied verbatim from schema/audit_triggers.sql)
-- ============================================================================

-- ============================================================================
-- Trans-Track System Audit Triggers Script
-- Description: Creates the audit log table and automated triggers for tracking
--              changes to critical operational tables (waybills, voyages, users).
-- ============================================================================

CREATE TABLE IF NOT EXISTS audit_logs (
    audit_id SERIAL PRIMARY KEY,
    table_name VARCHAR(50) NOT NULL,
    operation VARCHAR(10) NOT NULL, -- INSERT, UPDATE, DELETE
    record_id VARCHAR(50),          -- ID of the affected record
    old_data JSONB,                 -- Previous state (for UPDATE/DELETE)
    new_data JSONB,                 -- New state (for INSERT/UPDATE)
    changed_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_table ON audit_logs(table_name);
CREATE INDEX IF NOT EXISTS idx_audit_logs_record ON audit_logs(record_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_time ON audit_logs(changed_at);

-- Generic Audit Trigger Function
CREATE OR REPLACE FUNCTION log_audit_event()
RETURNS TRIGGER AS $$
DECLARE
    rec_id VARCHAR(50);
    current_user_id INT;
BEGIN
    -- Determine record ID based on table
    IF (TG_OP = 'DELETE') THEN
        IF TG_TABLE_NAME = 'waybills' THEN
            rec_id := OLD.waybill_id;
        ELSIF TG_TABLE_NAME = 'voyages' THEN
            rec_id := OLD.voyage_id::TEXT;
        ELSIF TG_TABLE_NAME = 'users' THEN
            rec_id := OLD.user_id::TEXT;
        END IF;
        
        INSERT INTO audit_logs (table_name, operation, record_id, old_data, new_data)
        VALUES (TG_TABLE_NAME, TG_OP, rec_id, to_jsonb(OLD), NULL);
        RETURN OLD;
        
    ELSIF (TG_OP = 'UPDATE') THEN
        IF TG_TABLE_NAME = 'waybills' THEN
            rec_id := NEW.waybill_id;
        ELSIF TG_TABLE_NAME = 'voyages' THEN
            rec_id := NEW.voyage_id::TEXT;
        ELSIF TG_TABLE_NAME = 'users' THEN
            rec_id := NEW.user_id::TEXT;
        END IF;
        
        INSERT INTO audit_logs (table_name, operation, record_id, old_data, new_data)
        VALUES (TG_TABLE_NAME, TG_OP, rec_id, to_jsonb(OLD), to_jsonb(NEW));
        RETURN NEW;
        
    ELSIF (TG_OP = 'INSERT') THEN
        IF TG_TABLE_NAME = 'waybills' THEN
            rec_id := NEW.waybill_id;
        ELSIF TG_TABLE_NAME = 'voyages' THEN
            rec_id := NEW.voyage_id::TEXT;
        ELSIF TG_TABLE_NAME = 'users' THEN
            rec_id := NEW.user_id::TEXT;
        END IF;
        
        INSERT INTO audit_logs (table_name, operation, record_id, old_data, new_data)
        VALUES (TG_TABLE_NAME, TG_OP, rec_id, NULL, to_jsonb(NEW));
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Attach Triggers
DROP TRIGGER IF EXISTS audit_waybills_trigger ON waybills;
CREATE TRIGGER audit_waybills_trigger
    AFTER INSERT OR UPDATE OR DELETE ON waybills
    FOR EACH ROW EXECUTE FUNCTION log_audit_event();

DROP TRIGGER IF EXISTS audit_voyages_trigger ON voyages;
CREATE TRIGGER audit_voyages_trigger
    AFTER INSERT OR UPDATE OR DELETE ON voyages
    FOR EACH ROW EXECUTE FUNCTION log_audit_event();

DROP TRIGGER IF EXISTS audit_users_trigger ON users;
CREATE TRIGGER audit_users_trigger
    AFTER INSERT OR UPDATE OR DELETE ON users
    FOR EACH ROW EXECUTE FUNCTION log_audit_event();

-- ============================================================================
-- STEP 5 — RBAC VIEWS (optional read-scoping). Skip if they already exist.
-- (Copied verbatim from schema/rbac_views.sql)
-- ============================================================================

-- ============================================================================
-- Trans-Track System Role-Based Access Control (RBAC) Views
-- Description: Creates secure database views tailored to specific user roles
--              to restrict data visibility and enforce access control policies.
-- ============================================================================

-- 1. GATE CLERK VIEW: Focuses on Waybill arrivals and status updates.
CREATE OR REPLACE VIEW v_gate_clerk_waybills AS
SELECT 
    w.waybill_id,
    v.voyage_number,
    v.departure,
    w.shipper_id,
    w.consignee_id,
    ws.status_name AS current_status,
    w.vehicle_plate,
    ta.gate_checkin_time
FROM waybills w
JOIN voyages v ON w.voyage_id = v.voyage_id
JOIN waybill_statuses ws ON w.current_status_id = ws.status_id
LEFT JOIN truck_arrivals ta ON w.waybill_id = ta.waybill_id;

-- 2. VOYAGE OPERATIONS VIEW: Focuses on Voyage planning and loading operations.
CREATE OR REPLACE VIEW v_voyage_operations AS
SELECT 
    v.voyage_id,
    v.voyage_number,
    ves.vessel_name,
    p1.port_name AS origin,
    p2.port_name AS destination,
    v.departure,
    v.remaining_sqft,
    v.remaining_rooms,
    v.voyage_status,
    (SELECT COUNT(*) FROM waybills WHERE voyage_id = v.voyage_id) AS total_waybills
FROM voyages v
JOIN vessels ves ON v.vessel_id = ves.vessel_id
JOIN ports p1 ON v.origin_port_id = p1.port_id
JOIN ports p2 ON v.destination_port_id = p2.port_id;

-- 3. EXECUTIVE VIEW: Focuses on Financial summaries and High-level status.
CREATE OR REPLACE VIEW v_executive_summary AS
SELECT 
    v.voyage_number,
    ves.vessel_name,
    COUNT(w.waybill_id) AS total_bookings,
    SUM(w.freight_charge) AS total_revenue,
    SUM(w.cargo_sqft) AS total_deck_usage,
    v.voyage_status,
    v.voyage_id,
    v.departure,
    COUNT(w.waybill_id) FILTER (WHERE ps.payment_code = 'PAID') AS paid_waybills,
    COUNT(w.waybill_id) FILTER (WHERE ps.payment_code = 'PARTIAL') AS partially_paid_waybills,
    COUNT(w.waybill_id) FILTER (WHERE ps.payment_code = 'UNPAID') AS unpaid_waybills,
    COUNT(w.waybill_id) FILTER (WHERE ps.payment_code = 'REFUNDED') AS refunded_waybills
FROM voyages v
JOIN vessels ves ON v.vessel_id = ves.vessel_id
LEFT JOIN waybills w ON v.voyage_id = w.voyage_id
LEFT JOIN payment_statuses ps ON w.payment_status_id = ps.payment_id
GROUP BY v.voyage_id, v.voyage_number, ves.vessel_name, v.departure;

-- 4. ADMIN AUDIT VIEW: Focuses on System security and Audit trails.
CREATE OR REPLACE VIEW v_admin_audit_summary AS
SELECT 
    al.audit_id,
    al.table_name,
    al.operation,
    al.record_id,
    u.username AS operator,
    al.changed_at,
    al.old_data,
    al.new_data
FROM audit_logs al
LEFT JOIN users u ON al.changed_by = u.user_id
ORDER BY al.changed_at DESC;

-- ============================================================================
-- STEP 6 — POST-SETUP CHECK (re-run STEP 0; expected counts are listed there)
-- ====================================================================================
