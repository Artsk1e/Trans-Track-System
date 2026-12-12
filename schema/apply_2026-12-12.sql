-- ============================================================================
-- Trans-Track System — Manual migration for 2026-12-12
-- Cargo-focused vessel master data (Member 4 work package).
-- Run against BOTH the local Trans_Track database and Supabase.
-- ============================================================================

-- 1. Vessels describe cargo capability: total deck area + max payload tons.
--    Passenger capacity (`capacity`) and `total_cabin_rooms` are retired from
--    the API and UI; the columns stay until the cabin-room booking pipeline
--    (voyages.remaining_rooms) is removed in the deck-allocation refactor.
ALTER TABLE vessels ADD COLUMN IF NOT EXISTS max_cargo_weight_tons DECIMAL(10,2) NOT NULL DEFAULT 0;

-- 2. Give the seeded demo fleet realistic payload figures.
UPDATE vessels SET max_cargo_weight_tons = 5000 WHERE vessel_name = 'DEMO RORO Vessel 1' AND max_cargo_weight_tons = 0;
UPDATE vessels SET max_cargo_weight_tons = 3500 WHERE vessel_name = 'DEMO Passenger Vessel 2' AND max_cargo_weight_tons = 0;
UPDATE vessels SET max_cargo_weight_tons = 8000 WHERE vessel_name = 'DEMO Cargo Vessel 3' AND max_cargo_weight_tons = 0;
