const pool = require("../db/pool");

async function getTimezone() {
  const r = await pool.query("SELECT value FROM settings WHERE key = 'timezone'");
  return r.rows[0]?.value || "Africa/Nairobi";
}

function todaySQL(tz) {
  return `DATE_TRUNC('day', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`;
}

const adminDashboard = async (req, res) => {
  try {
    const tz = await getTimezone();
    const TODAY = todaySQL(tz);

    // Today's leads
    const todayLeads = await pool.query(
      `SELECT COUNT(*) FROM leads WHERE created_at >= ${TODAY}`
    );

    // Today's conversions
    const todayConversions = await pool.query(
      `SELECT COUNT(*) FROM leads l
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE ls.is_conversion = true AND l.updated_at >= ${TODAY}`
    );

    // Today's commission (all agents)
    const todayCommission = await pool.query(
      `SELECT COALESCE(SUM(p.commission_amount), 0) AS total
       FROM leads l
       JOIN packages p ON l.package_id = p.id
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE ls.is_conversion = true AND l.updated_at >= ${TODAY}`
    );

    // Today's leads per agent
    const todayLeadsPerAgent = await pool.query(
      `SELECT u.id, u.full_name AS agent_name, COUNT(l.id) AS lead_count
       FROM users u
       LEFT JOIN leads l ON l.agent_id = u.id AND l.created_at >= ${TODAY}
       WHERE u.role = 'agent' AND u.is_active = true
       GROUP BY u.id, u.full_name
       ORDER BY lead_count DESC`
    );

    // Today's commissions per agent
    const todayCommissionPerAgent = await pool.query(
      `SELECT u.id, u.full_name AS agent_name,
              COALESCE(SUM(p.commission_amount), 0) AS commission,
              COUNT(l.id) AS conversions
       FROM users u
       LEFT JOIN leads l ON l.agent_id = u.id
         AND l.status_id = (SELECT id FROM lead_stages WHERE is_conversion = true LIMIT 1)
         AND l.updated_at >= ${TODAY}
       LEFT JOIN packages p ON l.package_id = p.id
       WHERE u.role = 'agent' AND u.is_active = true
       GROUP BY u.id, u.full_name
       ORDER BY commission DESC`
    );

    // Active leads: not in a loss or conversion stage
    const activeLeads = await pool.query(
      `SELECT COUNT(*) FROM leads l
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE (ls.is_loss IS NULL OR ls.is_loss = false)
         AND (ls.is_conversion IS NULL OR ls.is_conversion = false)`
    );

    // Total leads all time
    const totalLeadsAll = await pool.query(`SELECT COUNT(*) FROM leads`);

    return res.json({
      today_leads: parseInt(todayLeads.rows[0].count),
      today_conversions: parseInt(todayConversions.rows[0].count),
      today_commission: parseFloat(todayCommission.rows[0].total),
      today_leads_per_agent: todayLeadsPerAgent.rows,
      today_commission_per_agent: todayCommissionPerAgent.rows,
      active_leads: parseInt(activeLeads.rows[0].count),
      total_leads: parseInt(totalLeadsAll.rows[0].count),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const agentDashboard = async (req, res) => {
  const userId = req.user.id;
  try {
    const tz = await getTimezone();
    const TODAY = todaySQL(tz);

    const todayLeads = await pool.query(
      `SELECT COUNT(*) FROM leads WHERE agent_id = $1 AND created_at >= ${TODAY}`, [userId]
    );

    const todayConversions = await pool.query(
      `SELECT COUNT(*) FROM leads l
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE l.agent_id = $1 AND ls.is_conversion = true AND l.updated_at >= ${TODAY}`, [userId]
    );

    const todayCommission = await pool.query(
      `SELECT COALESCE(SUM(p.commission_amount), 0) AS total
       FROM leads l
       JOIN packages p ON l.package_id = p.id
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE l.agent_id = $1 AND ls.is_conversion = true AND l.updated_at >= ${TODAY}`, [userId]
    );

    const totalLeads = await pool.query(
      `SELECT COUNT(*) FROM leads WHERE agent_id = $1`, [userId]
    );

    const totalConversions = await pool.query(
      `SELECT COUNT(*) FROM leads l
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE l.agent_id = $1 AND ls.is_conversion = true`, [userId]
    );

    const activeLeadsAgent = await pool.query(
      `SELECT COUNT(*) FROM leads l
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE l.agent_id = $1
         AND (ls.is_loss IS NULL OR ls.is_loss = false)
         AND (ls.is_conversion IS NULL OR ls.is_conversion = false)`, [userId]
    );

    return res.json({
      today_leads: parseInt(todayLeads.rows[0].count),
      today_conversions: parseInt(todayConversions.rows[0].count),
      today_commission: parseFloat(todayCommission.rows[0].total),
      total_leads: parseInt(totalLeads.rows[0].count),
      total_conversions: parseInt(totalConversions.rows[0].count),
      active_leads: parseInt(activeLeadsAgent.rows[0].count),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

module.exports = { adminDashboard, agentDashboard };
