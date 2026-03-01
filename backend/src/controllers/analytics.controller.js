const pool = require("../db/pool");

async function getTimezone() {
  const r = await pool.query("SELECT value FROM settings WHERE key = 'timezone'");
  return r.rows[0]?.value || "Africa/Nairobi";
}

// Helper: build date range SQL depending on period
function buildPeriodSQL(period, tz, from, to) {
  if (from && to) {
    return { where: `created_at BETWEEN '${from}' AND '${to} 23:59:59'`, label: 'day', tz };
  }
  switch (period) {
    case 'today':
      return { where: `created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`, label: 'hour', tz };
    case 'week':
      return { where: `created_at >= DATE_TRUNC('week', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`, label: 'day', tz };
    case 'month':
      return { where: `created_at >= DATE_TRUNC('month', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`, label: 'day', tz };
    case 'year':
      return { where: `created_at >= DATE_TRUNC('year', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`, label: 'month', tz };
    default: // 'all'
      return { where: '1=1', label: 'month', tz };
  }
}

// For conversions we check updated_at
function buildConversionPeriodSQL(period, tz, from, to) {
  if (from && to) {
    return `updated_at BETWEEN '${from}' AND '${to} 23:59:59'`;
  }
  switch (period) {
    case 'today':  return `updated_at >= DATE_TRUNC('day', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`;
    case 'week':   return `updated_at >= DATE_TRUNC('week', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`;
    case 'month':  return `updated_at >= DATE_TRUNC('month', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`;
    case 'year':   return `updated_at >= DATE_TRUNC('year', NOW() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}'`;
    default:       return '1=1';
  }
}

const adminAnalytics = async (req, res) => {
  const { period = 'month', from, to } = req.query;
  try {
    const tz = await getTimezone();
    const { where: leadWhere, label } = buildPeriodSQL(period, tz, from, to);
    const convWhere = buildConversionPeriodSQL(period, tz, from, to);

    // Summary totals
    const totalLeads = await pool.query(`SELECT COUNT(*) FROM leads WHERE ${leadWhere}`);
    const totalConversions = await pool.query(
      `SELECT COUNT(*) FROM leads l JOIN lead_stages ls ON l.status_id = ls.id
       WHERE ls.is_conversion = true AND l.${convWhere}`
    );
    const totalCommission = await pool.query(
      `SELECT COALESCE(SUM(p.commission_amount), 0) AS total
       FROM leads l JOIN packages p ON l.package_id = p.id
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE ls.is_conversion = true AND l.${convWhere}`
    );

    // Leads over time (for chart)
    const dateTrunc = label === 'hour' ? `hour` : label === 'day' ? `day` : `month`;
    const leadsOverTime = await pool.query(
      `SELECT DATE_TRUNC('${dateTrunc}', created_at AT TIME ZONE '${tz}') AS period,
              COUNT(*) AS leads,
              COUNT(*) FILTER (WHERE status_id = (SELECT id FROM lead_stages WHERE is_conversion = true LIMIT 1)) AS conversions
       FROM leads WHERE ${leadWhere}
       GROUP BY period ORDER BY period`
    );

    // Commission over time
    const commissionOverTime = await pool.query(
      `SELECT DATE_TRUNC('${dateTrunc}', l.updated_at AT TIME ZONE '${tz}') AS period,
              COALESCE(SUM(p.commission_amount), 0) AS commission
       FROM leads l
       JOIN packages p ON l.package_id = p.id
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE ls.is_conversion = true AND l.${convWhere}
       GROUP BY period ORDER BY period`
    );

    // Leads per agent
    const leadsPerAgent = await pool.query(
      `SELECT u.id, u.full_name AS agent_name,
              COUNT(l.id) AS lead_count,
              COUNT(l.id) FILTER (WHERE ls.is_conversion = true) AS conversions,
              COALESCE(SUM(p.commission_amount) FILTER (WHERE ls.is_conversion = true), 0) AS commission
       FROM users u
       LEFT JOIN leads l ON l.agent_id = u.id AND l.${leadWhere}
       LEFT JOIN lead_stages ls ON l.status_id = ls.id
       LEFT JOIN packages p ON l.package_id = p.id
       WHERE u.role = 'agent'
       GROUP BY u.id, u.full_name
       ORDER BY lead_count DESC`
    );

    // Stage breakdown
    const stageBreakdown = await pool.query(
      `SELECT ls.name, ls.color, ls.is_conversion, COUNT(l.id) AS count
       FROM lead_stages ls
       LEFT JOIN leads l ON l.status_id = ls.id AND l.${leadWhere}
       GROUP BY ls.id, ls.name, ls.color, ls.is_conversion, ls.sort_order
       ORDER BY ls.sort_order`
    );

    // Package breakdown
    const packageBreakdown = await pool.query(
      `SELECT p.name, COUNT(l.id) AS conversions,
              COALESCE(SUM(p.commission_amount), 0) AS commission,
              COALESCE(SUM(p.price), 0) AS revenue
       FROM packages p
       LEFT JOIN leads l ON l.package_id = p.id
         AND l.status_id = (SELECT id FROM lead_stages WHERE is_conversion = true LIMIT 1)
         AND l.${convWhere}
       GROUP BY p.id, p.name
       ORDER BY conversions DESC`
    );

    return res.json({
      summary: {
        total_leads: parseInt(totalLeads.rows[0].count),
        total_conversions: parseInt(totalConversions.rows[0].count),
        total_commission: parseFloat(totalCommission.rows[0].total),
        conversion_rate: parseInt(totalLeads.rows[0].count) > 0
          ? ((parseInt(totalConversions.rows[0].count) / parseInt(totalLeads.rows[0].count)) * 100).toFixed(1)
          : 0,
      },
      leads_over_time: leadsOverTime.rows,
      commission_over_time: commissionOverTime.rows,
      leads_per_agent: leadsPerAgent.rows,
      stage_breakdown: stageBreakdown.rows,
      package_breakdown: packageBreakdown.rows,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const agentAnalytics = async (req, res) => {
  const userId = req.user.id;
  const { period = 'month', from, to } = req.query;
  try {
    const tz = await getTimezone();
    const { where: leadWhere, label } = buildPeriodSQL(period, tz, from, to);
    const convWhere = buildConversionPeriodSQL(period, tz, from, to);

    // Summary
    const totalLeads = await pool.query(
      `SELECT COUNT(*) FROM leads WHERE agent_id = $1 AND ${leadWhere}`, [userId]
    );
    const totalConversions = await pool.query(
      `SELECT COUNT(*) FROM leads l JOIN lead_stages ls ON l.status_id = ls.id
       WHERE l.agent_id = $1 AND ls.is_conversion = true AND l.${convWhere}`, [userId]
    );
    const totalCommission = await pool.query(
      `SELECT COALESCE(SUM(p.commission_amount), 0) AS total
       FROM leads l JOIN packages p ON l.package_id = p.id
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE l.agent_id = $1 AND ls.is_conversion = true AND l.${convWhere}`, [userId]
    );

    // Over time
    const dateTrunc = label === 'hour' ? 'hour' : label === 'day' ? 'day' : 'month';
    const leadsOverTime = await pool.query(
      `SELECT DATE_TRUNC('${dateTrunc}', created_at AT TIME ZONE '${tz}') AS period,
              COUNT(*) AS leads,
              COUNT(*) FILTER (WHERE status_id = (SELECT id FROM lead_stages WHERE is_conversion = true LIMIT 1)) AS conversions
       FROM leads WHERE agent_id = $1 AND ${leadWhere}
       GROUP BY period ORDER BY period`, [userId]
    );

    const commissionOverTime = await pool.query(
      `SELECT DATE_TRUNC('${dateTrunc}', l.updated_at AT TIME ZONE '${tz}') AS period,
              COALESCE(SUM(p.commission_amount), 0) AS commission
       FROM leads l JOIN packages p ON l.package_id = p.id
       JOIN lead_stages ls ON l.status_id = ls.id
       WHERE l.agent_id = $1 AND ls.is_conversion = true AND l.${convWhere}
       GROUP BY period ORDER BY period`, [userId]
    );

    // Stage breakdown
    const stageBreakdown = await pool.query(
      `SELECT ls.name, ls.color, ls.is_conversion, COUNT(l.id) AS count
       FROM lead_stages ls
       LEFT JOIN leads l ON l.status_id = ls.id AND l.agent_id = $1 AND l.${leadWhere}
       GROUP BY ls.id, ls.name, ls.color, ls.is_conversion, ls.sort_order
       ORDER BY ls.sort_order`, [userId]
    );

    // Package breakdown
    const packageBreakdown = await pool.query(
      `SELECT p.name, COUNT(l.id) AS conversions,
              COALESCE(SUM(p.commission_amount), 0) AS commission
       FROM packages p
       LEFT JOIN leads l ON l.package_id = p.id
         AND l.agent_id = $1
         AND l.status_id = (SELECT id FROM lead_stages WHERE is_conversion = true LIMIT 1)
         AND l.${convWhere}
       GROUP BY p.id, p.name
       ORDER BY conversions DESC`, [userId]
    );

    return res.json({
      summary: {
        total_leads: parseInt(totalLeads.rows[0].count),
        total_conversions: parseInt(totalConversions.rows[0].count),
        total_commission: parseFloat(totalCommission.rows[0].total),
        conversion_rate: parseInt(totalLeads.rows[0].count) > 0
          ? ((parseInt(totalConversions.rows[0].count) / parseInt(totalLeads.rows[0].count)) * 100).toFixed(1)
          : 0,
      },
      leads_over_time: leadsOverTime.rows,
      commission_over_time: commissionOverTime.rows,
      stage_breakdown: stageBreakdown.rows,
      package_breakdown: packageBreakdown.rows,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

module.exports = { adminAnalytics, agentAnalytics };
