const pool = require('../db');

// Service for Executive Role (read-only analytics; pure SELECTs — no extra DDL required)
const ExecutiveService = {
  async getOperationalMetrics({ from = null, to = null } = {}) {
    const query = `
      SELECT
        es.*,
        ves.total_deck_sqft,
        v.remaining_sqft,
        p1.port_code AS origin_port_code,
        p2.port_code AS destination_port_code,
        COALESCE(fin.collected_revenue, 0) AS collected_revenue,
        COALESCE(fin.partial_revenue, 0) AS partial_revenue,
        COALESCE(fin.unpaid_revenue, 0) AS unpaid_revenue
      FROM v_executive_summary es
      JOIN voyages v ON es.voyage_id = v.voyage_id
      JOIN vessels ves ON v.vessel_id = ves.vessel_id
      JOIN ports p1 ON v.origin_port_id = p1.port_id
      JOIN ports p2 ON v.destination_port_id = p2.port_id
      LEFT JOIN (
        SELECT
          w.voyage_id,
          SUM(w.freight_charge) FILTER (WHERE ps.payment_code = 'PAID') AS collected_revenue,
          SUM(w.freight_charge) FILTER (WHERE ps.payment_code = 'PARTIAL') AS partial_revenue,
          SUM(w.freight_charge) FILTER (WHERE ps.payment_code = 'UNPAID') AS unpaid_revenue
        FROM waybills w
        JOIN payment_statuses ps ON w.payment_status_id = ps.payment_id
        GROUP BY w.voyage_id
      ) fin ON fin.voyage_id = es.voyage_id
      WHERE ($1::DATE IS NULL OR es.departure >= $1::DATE)
        AND ($2::DATE IS NULL OR es.departure < ($2::DATE + INTERVAL '1 day'))
      ORDER BY es.departure DESC
    `;
    const result = await pool.query(query, [from, to]);
    return result.rows;
  },

  async getVoyageCapacity(voyageId) {
    // Rich voyage capacity + financial + cargo/payment mix drill-down
    const baseQuery = `
      SELECT
        v.voyage_id,
        v.voyage_number,
        ves.vessel_name,
        ves.total_deck_sqft,
        v.remaining_sqft,
        v.voyage_status,
        v.departure,
        p1.port_code AS origin_port_code,
        p2.port_code AS destination_port_code,
        COALESCE(SUM(w.cargo_sqft), 0) AS used_sqft,
        COUNT(w.waybill_id) AS waybills_count,
        COALESCE(SUM(w.freight_charge), 0) AS booked_revenue,
        COALESCE(SUM(w.freight_charge) FILTER (WHERE ps.payment_code = 'PAID'), 0) AS collected_revenue,
        COALESCE(SUM(w.freight_charge) FILTER (WHERE ps.payment_code = 'PARTIAL'), 0) AS partial_revenue,
        COALESCE(SUM(w.freight_charge) FILTER (WHERE ps.payment_code = 'UNPAID'), 0) AS unpaid_revenue,
        COUNT(w.waybill_id) FILTER (WHERE ps.payment_code = 'PAID') AS paid_waybills,
        COUNT(w.waybill_id) FILTER (WHERE ps.payment_code = 'PARTIAL') AS partially_paid_waybills,
        COUNT(w.waybill_id) FILTER (WHERE ps.payment_code = 'UNPAID') AS unpaid_waybills,
        COUNT(w.waybill_id) FILTER (WHERE ps.payment_code = 'REFUNDED') AS refunded_waybills
      FROM voyages v
      JOIN vessels ves ON v.vessel_id = ves.vessel_id
      JOIN ports p1 ON v.origin_port_id = p1.port_id
      JOIN ports p2 ON v.destination_port_id = p2.port_id
      LEFT JOIN waybills w ON v.voyage_id = w.voyage_id
      LEFT JOIN payment_statuses ps ON w.payment_status_id = ps.payment_id
      WHERE v.voyage_id = $1
      GROUP BY
        v.voyage_id, v.voyage_number, ves.vessel_name, ves.total_deck_sqft,
        v.remaining_sqft, v.voyage_status, v.departure, p1.port_code, p2.port_code
    `;
    const baseResult = await pool.query(baseQuery, [voyageId]);
    if (baseResult.rows.length === 0) return null;

    const [cargoMixRes, paymentModeRes] = await Promise.all([
      pool.query(
        `SELECT
           cargo_type,
           COUNT(*) AS count,
           COALESCE(SUM(cargo_sqft), 0) AS sqft,
           COALESCE(SUM(freight_charge), 0) AS revenue
         FROM waybills
         WHERE voyage_id = $1
         GROUP BY cargo_type
         ORDER BY sqft DESC`,
        [voyageId]
      ),
      pool.query(
        `SELECT
           payment_mode,
           COUNT(*) AS count,
           COALESCE(SUM(freight_charge), 0) AS revenue
         FROM waybills
         WHERE voyage_id = $1
         GROUP BY payment_mode
         ORDER BY revenue DESC`,
        [voyageId]
      )
    ]);

    return {
      ...baseResult.rows[0],
      cargo_mix: cargoMixRes.rows,
      payment_mode_mix: paymentModeRes.rows
    };
  }
};

module.exports = ExecutiveService;
