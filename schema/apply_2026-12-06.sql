-- ============================================================================
-- Trans-Track — Changes to apply to the LIVE Supabase DB (2026-12-06)
-- Run blocks IN ORDER in the Supabase SQL Editor. Every block is idempotent.
-- (These already exist in schema/init.sql for fresh installs; this file
--  upgrades the live DB to match.)
-- ============================================================================


-- ============================================================================
-- BLOCK 1 — UNIQUE CONSTRAINTS on master data (prevents duplicate rows again).
-- Duplicates were already removed via the API on 2026-12-06; if this fails
-- with "could not create unique constraint", a dup reappeared — remove it first.
-- ============================================================================
ALTER TABLE vessels DROP CONSTRAINT IF EXISTS uq_vessel_name;
ALTER TABLE vessels ADD CONSTRAINT uq_vessel_name UNIQUE (vessel_name);

ALTER TABLE clients DROP CONSTRAINT IF EXISTS uq_company_name;
ALTER TABLE clients ADD CONSTRAINT uq_company_name UNIQUE (company_name);


-- ============================================================================
-- BLOCK 2 — PUBLIC TRACKING CODE on waybills. The public tracking endpoint now
-- serves by this random code instead of the sequential (enumerable) waybill_id.
-- The backend booking code generates a new code for every NEW waybill; this
-- block backfills codes for any waybills that already exist.
-- ============================================================================
ALTER TABLE waybills DROP COLUMN IF EXISTS public_tracking_code;
ALTER TABLE waybills ADD COLUMN public_tracking_code VARCHAR(24);

UPDATE waybills
SET public_tracking_code = encode(gen_random_bytes(12), 'hex')
WHERE public_tracking_code IS NULL;

-- Loop safety: re-run for any (astronomically unlikely) collisions
UPDATE waybills w
SET public_tracking_code = encode(gen_random_bytes(12), 'hex')
WHERE EXISTS (SELECT 1 FROM waybills x WHERE x.waybill_id <> w.waybill_id AND x.public_tracking_code = w.public_tracking_code);

ALTER TABLE waybills ALTER COLUMN public_tracking_code SET NOT NULL;
ALTER TABLE waybills DROP CONSTRAINT IF EXISTS uq_public_tracking_code;
ALTER TABLE waybills ADD CONSTRAINT uq_public_tracking_code UNIQUE (public_tracking_code);


-- ============================================================================
-- BLOCK 3 — AUDIT ACTOR. Replaces the trigger function so changed_by is filled
-- from the app's per-transaction "SET LOCAL app.user_id" (server/db.js).
-- Rows changed outside the API (SQL editor) keep changed_by NULL.
-- ============================================================================
CREATE OR REPLACE FUNCTION log_audit_event()
RETURNS TRIGGER AS $$
DECLARE
    rec_id VARCHAR(50);
    current_user_id INT;
BEGIN
    current_user_id := NULLIF(current_setting('app.user_id', true), '')::INT;

    IF (TG_OP = 'DELETE') THEN
        IF TG_TABLE_NAME = 'waybills' THEN
            rec_id := OLD.waybill_id;
        ELSIF TG_TABLE_NAME = 'voyages' THEN
            rec_id := OLD.voyage_id::TEXT;
        ELSIF TG_TABLE_NAME = 'users' THEN
            rec_id := OLD.user_id::TEXT;
        END IF;

        INSERT INTO audit_logs (table_name, operation, record_id, old_data, new_data, changed_by)
        VALUES (TG_TABLE_NAME, TG_OP, rec_id, to_jsonb(OLD), NULL, current_user_id);
        RETURN OLD;

    ELSIF (TG_OP = 'UPDATE') THEN
        IF TG_TABLE_NAME = 'waybills' THEN
            rec_id := NEW.waybill_id;
        ELSIF TG_TABLE_NAME = 'voyages' THEN
            rec_id := NEW.voyage_id::TEXT;
        ELSIF TG_TABLE_NAME = 'users' THEN
            rec_id := NEW.user_id::TEXT;
        END IF;

        INSERT INTO audit_logs (table_name, operation, record_id, old_data, new_data, changed_by)
        VALUES (TG_TABLE_NAME, TG_OP, rec_id, to_jsonb(OLD), to_jsonb(NEW), current_user_id);
        RETURN NEW;

    ELSIF (TG_OP = 'INSERT') THEN
        IF TG_TABLE_NAME = 'waybills' THEN
            rec_id := NEW.waybill_id;
        ELSIF TG_TABLE_NAME = 'voyages' THEN
            rec_id := NEW.voyage_id::TEXT;
        ELSIF TG_TABLE_NAME = 'users' THEN
            rec_id := NEW.user_id::TEXT;
        END IF;

        INSERT INTO audit_logs (table_name, operation, record_id, old_data, new_data, changed_by)
        VALUES (TG_TABLE_NAME, TG_OP, rec_id, NULL, to_jsonb(NEW), current_user_id);
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
-- Triggers are already attached; replacing the function is enough.


-- ============================================================================
-- BLOCK 4 — VERIFY
-- ============================================================================
-- Expect: 2 rows (uq_vessel_name, uq_company_name) + uq_public_tracking_code = 3
SELECT conname FROM pg_constraint
 WHERE conrelid IN ('vessels'::regclass, 'clients'::regclass, 'waybills'::regclass)
   AND conname LIKE 'uq_%';
-- Expect: 0 rows
SELECT count(*) FROM waybills WHERE public_tracking_code IS NULL;
