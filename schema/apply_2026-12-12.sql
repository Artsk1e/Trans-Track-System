-- ============================================================================
-- Trans-Track — 2026-12-12
-- Apply manually in the Supabase SQL Editor; never run DDL from the app.
--
-- Concern #2: gate check-in no longer collects a driver phone; GPS/SMS
--             telemetry is removed.
-- Concern #5: add vessel max cargo tonnage / TEU capacity columns.
--
-- ROLLOUT NOTE (order matters):
--   1. Run this file (driver_phone becomes nullable; ping table removed).
--   2. Deploy the backend that no longer sends driver_phone.
--   3. After verifying check-in, run the PHASE 2 block at the bottom.
-- ============================================================================

BEGIN;

-- #2 — allow check-ins without a phone number, then remove telemetry storage
ALTER TABLE truck_arrivals ALTER COLUMN driver_phone DROP NOT NULL;
DROP TABLE IF EXISTS driver_location_pings;
DROP TYPE IF EXISTS ping_type_enum;

-- #5 — vessel capacity in metric tons / twenty-foot equivalent units
ALTER TABLE vessels ADD COLUMN IF NOT EXISTS max_cargo_weight_tonnage NUMERIC(10,2);
ALTER TABLE vessels ADD COLUMN IF NOT EXISTS max_teu_capacity INTEGER;

COMMIT;

-- ============================================================================
-- PHASE 2 — run only AFTER the new backend is live and check-in is verified.
-- ============================================================================
-- ALTER TABLE truck_arrivals DROP COLUMN IF EXISTS driver_phone;
-- ALTER TABLE truck_arrivals DROP COLUMN IF EXISTS temp_gps_token;
-- ALTER TABLE truck_arrivals DROP COLUMN IF EXISTS token_expires_at;
