-- ============================================================================
-- Trans-Track System — Manual migration for 2026-12-12
-- Apply manually in the Supabase SQL Editor (and local Trans_Track DB);
-- never run DDL from the app.
--
-- Concern #2: gate check-in no longer collects a driver phone; GPS/SMS
--             telemetry is removed.
-- Concern #5: cargo-focused vessel master data (max payload tons + optional TEU).
--
-- ROLLOUT NOTE (order matters):
--   1. Run this file (driver_phone becomes nullable; ping table removed;
--      vessel cargo columns added).
--   2. Deploy the backend that no longer sends driver_phone.
--   3. After verifying check-in, run the PHASE 2 block at the bottom.
-- ============================================================================

BEGIN;

-- #2 — allow check-ins without a phone number, then remove telemetry storage
ALTER TABLE truck_arrivals ALTER COLUMN driver_phone DROP NOT NULL;
DROP TABLE IF EXISTS driver_location_pings;
DROP TYPE IF EXISTS ping_type_enum;

-- #5 — vessels describe cargo capability: total deck area + max payload tons (+ optional TEU).
--      Passenger capacity (`capacity`) and `total_cabin_rooms` are retired from
--      the API and UI; the columns stay until the cabin-room booking pipeline
--      (voyages.remaining_rooms) is removed in the deck-allocation refactor.
ALTER TABLE vessels ADD COLUMN IF NOT EXISTS max_cargo_weight_tons DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE vessels ADD COLUMN IF NOT EXISTS max_teu_capacity INTEGER;

-- Give the seeded demo fleet realistic payload figures.
UPDATE vessels SET max_cargo_weight_tons = 5000 WHERE vessel_name = 'DEMO RORO Vessel 1' AND max_cargo_weight_tons = 0;
UPDATE vessels SET max_cargo_weight_tons = 3500 WHERE vessel_name = 'DEMO Passenger Vessel 2' AND max_cargo_weight_tons = 0;
UPDATE vessels SET max_cargo_weight_tons = 8000 WHERE vessel_name = 'DEMO Cargo Vessel 3' AND max_cargo_weight_tons = 0;

-- #8 — include resolved shipper and consignee company names in v_gate_clerk_waybills
CREATE OR REPLACE VIEW v_gate_clerk_waybills AS
SELECT
    w.waybill_id,
    v.voyage_number,
    v.departure,
    w.shipper_id,
    w.consignee_id,
    ws.status_name AS current_status,
    ps.payment_name AS payment_status,
    ps.payment_code AS payment_status_code,
    w.payment_mode,
    w.cargo_type,
    w.cargo_sqft,
    w.freight_charge,
    w.vehicle_plate,
    ta.gate_checkin_time,
    COALESCE(sc.company_name, sc.contact_person) AS shipper_name,
    COALESCE(cc.company_name, cc.contact_person) AS consignee_name
FROM waybills w
JOIN voyages v ON w.voyage_id = v.voyage_id
JOIN waybill_statuses ws ON w.current_status_id = ws.status_id
JOIN payment_statuses ps ON w.payment_status_id = ps.payment_id
LEFT JOIN truck_arrivals ta ON w.waybill_id = ta.waybill_id
LEFT JOIN clients sc ON w.shipper_id = sc.client_id
LEFT JOIN clients cc ON w.consignee_id = cc.client_id;

COMMIT;

-- ============================================================================
-- PHASE 2 — run only AFTER the new backend is live and check-in is verified.
-- ============================================================================
-- ALTER TABLE truck_arrivals DROP COLUMN IF EXISTS driver_phone;
-- ALTER TABLE truck_arrivals DROP COLUMN IF EXISTS temp_gps_token;
-- ALTER TABLE truck_arrivals DROP COLUMN IF EXISTS token_expires_at;
