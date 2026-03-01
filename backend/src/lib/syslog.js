const pool = require("../db/pool");

/**
 * Write a system log entry.
 * @param {object} opts
 *   userId      – who performed the action (null = system)
 *   action      – short string, e.g. "user.login", "lead.created"
 *   entityType  – table name, e.g. "users", "leads"
 *   entityId    – row id
 *   details     – arbitrary object with context
 *   ip          – request IP
 */
async function syslog({ userId = null, action, entityType = null, entityId = null, details = null, ip = null } = {}) {
  try {
    await pool.query(
      `INSERT INTO system_logs (user_id, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, action, entityType, entityId, details ? JSON.stringify(details) : null, ip]
    );
  } catch (err) {
    // Never crash the app over a log failure
    console.error("syslog error:", err.message);
  }
}

module.exports = syslog;
