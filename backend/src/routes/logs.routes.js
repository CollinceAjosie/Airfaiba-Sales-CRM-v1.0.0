const express = require("express");
const pool = require("../db/pool");
const { authenticate, requireSuperAdmin } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate, requireSuperAdmin);

// System-wide log feed
router.get("/", async (req, res) => {
  const { page = 1, limit = 100, user_id, action, from, to } = req.query;
  const offset = (parseInt(page) - 1) * parseInt(limit);
  try {
    let conditions = [];
    let params = [];
    let i = 1;
    if (user_id) { conditions.push(`sl.user_id = $${i++}`); params.push(parseInt(user_id)); }
    if (action)  { conditions.push(`sl.action ILIKE $${i++}`); params.push(`%${action}%`); }
    if (from)    { conditions.push(`sl.created_at >= $${i++}`); params.push(from); }
    if (to)      { conditions.push(`sl.created_at <= $${i++}`); params.push(`${to} 23:59:59`); }
    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

    const countRes = await pool.query(
      `SELECT COUNT(*) FROM system_logs sl ${where}`,
      params
    );
    const total = parseInt(countRes.rows[0].count);

    params.push(parseInt(limit), offset);
    const logsRes = await pool.query(
      `SELECT sl.id, sl.action, sl.entity_type, sl.entity_id, sl.details,
         sl.ip_address, sl.created_at,
         u.full_name AS user_name, u.email AS user_email, u.role AS user_role
       FROM system_logs sl
       LEFT JOIN users u ON sl.user_id = u.id
       ${where}
       ORDER BY sl.created_at DESC
       LIMIT $${i} OFFSET $${i+1}`,
      params
    );
    return res.json({ logs: logsRes.rows, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
});

// Per-user log feed
router.get("/user/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const userRes = await pool.query(
      "SELECT id, full_name, email, role, last_login_at, created_at, is_active FROM users WHERE id = $1",
      [id]
    );
    if (!userRes.rows[0]) return res.status(404).json({ error: "User not found" });

    const logsRes = await pool.query(
      `SELECT sl.id, sl.action, sl.entity_type, sl.entity_id, sl.details, sl.ip_address, sl.created_at
       FROM system_logs sl
       WHERE sl.user_id = $1
       ORDER BY sl.created_at DESC
       LIMIT 500`,
      [id]
    );
    return res.json({ user: userRes.rows[0], logs: logsRes.rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
});

// Action summary stats (for the logs page header)
router.get("/summary", async (req, res) => {
  try {
    const [total, today, logins, users] = await Promise.all([
      pool.query("SELECT COUNT(*) FROM system_logs"),
      pool.query("SELECT COUNT(*) FROM system_logs WHERE created_at >= CURRENT_DATE"),
      pool.query("SELECT COUNT(*) FROM system_logs WHERE action = 'user.login' AND created_at >= NOW() - INTERVAL '24 hours'"),
      pool.query("SELECT COUNT(DISTINCT user_id) FROM system_logs WHERE created_at >= NOW() - INTERVAL '24 hours'"),
    ]);
    return res.json({
      total: parseInt(total.rows[0].count),
      today: parseInt(today.rows[0].count),
      logins_24h: parseInt(logins.rows[0].count),
      active_users_24h: parseInt(users.rows[0].count),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
