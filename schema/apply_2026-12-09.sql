-- ============================================================================
-- Trans-Track — Executive departure-date filtering (2026-12-09)
-- Apply manually in the Supabase SQL Editor; never run DDL from the app.
-- Adds departure, voyage ID, and payment-status counts to the executive view.
-- New columns are appended so CREATE OR REPLACE VIEW preserves existing columns.
-- ============================================================================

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
