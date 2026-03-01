const pool = require("../db/pool");
const { notifyUsers, notifyAdmins } = require("../lib/notifications");
const syslog = require("../lib/syslog");

const isAdminRole = (r) => ["admin","superadmin"].includes(r);

const LEAD_SELECT = `
  SELECT l.id,
    l.full_name, l.primary_phone, l.alternate_phone,
    l.location_description, l.notes, l.loss_reason,
    l.package_id, l.status_id,
    l.agent_id, l.agent_name_snapshot,
    COALESCE(u.full_name, l.agent_name_snapshot, 'Deleted Agent') AS agent_name,
    l.created_at, l.updated_at,
    p.name AS package_name, p.price AS package_price, p.commission_amount,
    ls.name AS status_name, ls.color AS status_color,
    ls.is_conversion, ls.is_loss
  FROM leads l
  LEFT JOIN packages p  ON l.package_id = p.id
  LEFT JOIN lead_stages ls ON l.status_id = ls.id
  LEFT JOIN users u ON l.agent_id = u.id
`;

const listLeads = async (req, res) => {
  try {
    const isAdmin = isAdminRole(req.user.role);
    let sql, params;
    if (isAdmin) {
      sql = LEAD_SELECT + " ORDER BY l.created_at DESC";
      params = [];
    } else {
      sql = LEAD_SELECT + `
        WHERE l.agent_id = $1
          AND (ls.is_conversion IS NULL OR ls.is_conversion = false)
          AND (ls.is_loss IS NULL OR ls.is_loss = false)
        ORDER BY l.created_at DESC`;
      params = [req.user.id];
    }
    const result = await pool.query(sql, params);
    const leads = result.rows;

    // Attach pending transfer info to each lead
    if (leads.length > 0) {
      const ids = leads.map(l => l.id);
      const transfers = await pool.query(
        `SELECT lt.lead_id, lt.id AS transfer_id, lt.code, lt.expires_at, lt.from_agent_id
         FROM lead_transfers lt WHERE lt.lead_id = ANY($1) AND lt.status = 'pending'`,
        [ids]
      );
      const tmap = {};
      transfers.rows.forEach(t => { tmap[t.lead_id] = t; });
      leads.forEach(l => { l.pending_transfer = tmap[l.id] || null; });
    }

    return res.json({ leads });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const getLead = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(LEAD_SELECT + " WHERE l.id = $1", [id]);
    const lead = result.rows[0];
    if (!lead) return res.status(404).json({ error: "Lead not found" });
    const isAdmin = isAdminRole(req.user.role);
    if (!isAdmin && lead.agent_id !== req.user.id) return res.status(403).json({ error: "Access denied" });

    const logs = await pool.query(
      `SELECT al.*, u.full_name AS user_name, os.name AS old_status_name, ns.name AS new_status_name
       FROM activity_logs al
       LEFT JOIN users u ON al.user_id = u.id
       LEFT JOIN lead_stages os ON al.old_status_id = os.id
       LEFT JOIN lead_stages ns ON al.new_status_id = ns.id
       WHERE al.lead_id = $1 ORDER BY al.created_at DESC`, [id]
    );

    const pt = await pool.query(
      "SELECT * FROM lead_transfers WHERE lead_id = $1 AND status = 'pending' LIMIT 1", [id]
    );

    return res.json({ lead, activity: logs.rows, pending_transfer: pt.rows[0] || null });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const createLead = async (req, res) => {
  const { full_name, primary_phone, alternate_phone, location_description, notes, package_id, status_id } = req.body;
  const isAdmin = isAdminRole(req.user.role);
  const agent_id = isAdmin && req.body.agent_id ? req.body.agent_id : req.user.id;
  try {
    if (!isAdmin && status_id) {
      const sc = await pool.query("SELECT is_conversion FROM lead_stages WHERE id=$1", [status_id]);
      if (sc.rows[0]?.is_conversion) return res.status(403).json({ error: "Only admins can set conversion stage" });
    }
    // Snapshot agent name at creation time
    const agentRes = await pool.query("SELECT full_name FROM users WHERE id=$1", [agent_id]);
    const snapshot = agentRes.rows[0]?.full_name || null;

    const result = await pool.query(
      `INSERT INTO leads
         (full_name, primary_phone, alternate_phone, location_description, notes,
          package_id, status_id, agent_id, agent_name_snapshot)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [full_name||null, primary_phone||null, alternate_phone||null, location_description||null,
       notes||null, package_id||null, status_id||null, agent_id, snapshot]
    );
    const lead = result.rows[0];
    await pool.query(
      "INSERT INTO activity_logs (lead_id,user_id,new_status_id,note) VALUES ($1,$2,$3,$4)",
      [lead.id, req.user.id, status_id||null, "Lead created"]
    );
    await syslog({ userId: req.user.id, action: "lead.created", entityType: "leads", entityId: lead.id, details: { full_name: full_name||null, agent_id } });

    notifyAdmins({ title:"New Lead Added", body:`${req.user.full_name} added a lead${full_name ? ': '+full_name:''}`, url:`/leads/${lead.id}`, icon:"/icon-192.png" });
    if (isAdmin && parseInt(agent_id) !== req.user.id)
      notifyUsers([parseInt(agent_id)], { title:"Lead Assigned to You", body:"A new lead has been assigned to you", url:`/leads/${lead.id}`, icon:"/icon-192.png" });

    return res.status(201).json({ lead });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const updateLead = async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await pool.query(LEAD_SELECT + " WHERE l.id = $1", [id]);
    if (!existing.rows[0]) return res.status(404).json({ error: "Lead not found" });
    const lead = existing.rows[0];
    const isAdmin = isAdminRole(req.user.role);
    if (!isAdmin && lead.agent_id !== req.user.id) return res.status(403).json({ error: "Access denied" });

    const { full_name, primary_phone, alternate_phone, location_description, notes, package_id, status_id, loss_reason } = req.body;
    const newAgentId = isAdmin && req.body.agent_id ? req.body.agent_id : lead.agent_id;

    if (!isAdmin && status_id && status_id != lead.status_id) {
      const sc = await pool.query("SELECT is_conversion FROM lead_stages WHERE id=$1", [status_id]);
      if (sc.rows[0]?.is_conversion) return res.status(403).json({ error: "Only admins can convert leads" });
    }

    // Require loss reason whenever saving a lead in a loss stage
    if (status_id) {
      const sc = await pool.query("SELECT is_loss FROM lead_stages WHERE id=$1", [parseInt(status_id)]);
      if (sc.rows[0]?.is_loss && !loss_reason?.trim()) {
        return res.status(400).json({ error: "A loss reason is required when marking a lead as lost" });
      }
    }

    // Update snapshot if agent changes
    let snapshot = lead.agent_name_snapshot;
    if (newAgentId && newAgentId != lead.agent_id) {
      const ar = await pool.query("SELECT full_name FROM users WHERE id=$1", [newAgentId]);
      if (ar.rows[0]) snapshot = ar.rows[0].full_name;
    }

    const result = await pool.query(
      `UPDATE leads SET
         full_name=$1, primary_phone=$2, alternate_phone=$3,
         location_description=$4, notes=$5, package_id=$6,
         status_id=$7, agent_id=$8, agent_name_snapshot=$9,
         loss_reason=$10, updated_at=NOW()
       WHERE id=$11 RETURNING *`,
      [full_name??lead.full_name, primary_phone??lead.primary_phone,
       alternate_phone??lead.alternate_phone, location_description??lead.location_description,
       notes??lead.notes, package_id||null, status_id||null,
       newAgentId, snapshot, loss_reason||lead.loss_reason||null, id]
    );

    // Activity log on stage change
    if (status_id && status_id != lead.status_id) {
      await pool.query(
        "INSERT INTO activity_logs (lead_id,user_id,old_status_id,new_status_id,note) VALUES ($1,$2,$3,$4,$5)",
        [id, req.user.id, lead.status_id, status_id, req.body.note||null]
      );
      const sc = await pool.query("SELECT is_conversion,is_loss,name FROM lead_stages WHERE id=$1", [status_id]);
      const stage = sc.rows[0];
      if (stage?.is_conversion) {
        if (lead.agent_id) notifyUsers([lead.agent_id], { title:"Lead Converted! 🎉", body:`${lead.full_name||'A lead'} has been converted`, url:`/leads/${id}`, icon:"/icon-192.png" });
        notifyAdmins({ title:"Lead Converted", body:`${lead.full_name||'A lead'} converted by ${req.user.full_name}`, url:`/leads/${id}`, icon:"/icon-192.png" });
      } else if (stage?.is_loss) {
        if (lead.agent_id) notifyUsers([lead.agent_id], { title:"Lead Marked Lost", body:`${lead.full_name||'A lead'} was marked as lost`, url:`/leads/${id}`, icon:"/icon-192.png" });
      } else {
        if (lead.agent_id) notifyUsers([lead.agent_id], { title:"Lead Updated", body:`${lead.full_name||'A lead'} moved to ${stage?.name}`, url:`/leads/${id}`, icon:"/icon-192.png" });
      }
    }
    if (newAgentId && parseInt(newAgentId) !== parseInt(lead.agent_id))
      notifyUsers([parseInt(newAgentId)], { title:"Lead Assigned to You", body:`${full_name||'A lead'} assigned to you`, url:`/leads/${id}`, icon:"/icon-192.png" });

    await syslog({ userId: req.user.id, action: "lead.updated", entityType: "leads", entityId: parseInt(id) });
    return res.json({ lead: result.rows[0] });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const deleteLead = async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await pool.query("SELECT agent_id FROM leads WHERE id=$1", [id]);
    if (!existing.rows[0]) return res.status(404).json({ error: "Lead not found" });
    const isAdmin = isAdminRole(req.user.role);
    if (!isAdmin && existing.rows[0].agent_id !== req.user.id) return res.status(403).json({ error: "Access denied" });
    await pool.query("DELETE FROM leads WHERE id=$1", [id]);
    await syslog({ userId: req.user.id, action: "lead.deleted", entityType: "leads", entityId: parseInt(id) });
    return res.json({ message: "Lead deleted" });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

module.exports = { listLeads, getLead, createLead, updateLead, deleteLead };
