const pool = require('../db');
const User = require('../models/User');

// Service for Admin Role
const AdminService = {
  async getUsers() {
    return await User.all();
  },

  async getAuditLogs(tableName, limit = 50) {
    let query = `
      SELECT al.audit_id, al.table_name, al.operation, al.record_id,
             u.username AS changed_by, al.changed_at, al.old_data, al.new_data
      FROM audit_logs al
      LEFT JOIN users u ON al.changed_by = u.user_id
    `;
    const values = [];
    if (tableName) {
      query += ' WHERE al.table_name = $1';
      values.push(tableName);
    }
    query += ` ORDER BY al.changed_at DESC LIMIT $${values.length + 1}`;
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    values.push(safeLimit);

    const result = await pool.query(query, values);
    const scrub = (obj) => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
      const { password_hash: _omitted, ...rest } = obj;
      return rest;
    };
    return result.rows.map((row) => ({
      ...row,
      old_data: scrub(row.old_data),
      new_data: scrub(row.new_data)
    }));
  }
};

module.exports = AdminService;
