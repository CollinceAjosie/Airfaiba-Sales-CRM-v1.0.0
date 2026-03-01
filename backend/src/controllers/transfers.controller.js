const pool = require("../db/pool");
const { notifyUsers, notifyAdmins } = require("../lib/notifications");
const syslog = require("../lib/syslog");
const crypto = require("crypto");

function genCode() {
  // 6-char alphanumeric code
  return crypto.randomBytes(4).toString("hex").toUpperCase().slice(0,6);
}

// Initiate a transfer — agent calls this
const initiateTransfer = async (req, res) => {
  const { lead_id } = req.body;
  const agentId = req.user.id;
  try {
    const lead = await pool.query("SELECT * FROM leads WHERE id=$1", [lead_id]);
    if (!lead.rows[0]) return res.status(404).json({ error: "Lead not found" });
    if (lead.rows[0].agent_id !== agentId && !["admin","superadmin"].includes(req.user.role))
      return res.status(403).json({ error: "Not your lead" });
    // Check for existing pending transfer
    const existing = await pool.query(
      "SELECT id FROM lead_transfers WHERE lead_id=$1 AND status='pending'", [lead_id]
    );
    if (existing.rows[0])
      return res.status(400).json({ error: "This lead already has a pending transfer. Cancel it first." });

    let code, unique = false;
    while (!unique) {
      code = genCode();
      const check = await pool.query("SELECT id FROM lead_transfers WHERE code=$1", [code]);
      if (!check.rows[0]) unique = true;
    }
    const expires = new Date(Date.now() + 24*60*60*1000); // 24h
    const r = await pool.query(
      "INSERT INTO lead_transfers (lead_id,from_agent_id,code,status,expires_at) VALUES ($1,$2,$3,'pending',$4) RETURNING *",
      [lead_id, lead.rows[0].agent_id, code, expires]
    );
    // Notify admins of transfer initiation
    notifyAdmins({
      title: "Lead Transfer Initiated",
      body: `${req.user.full_name} initiated transfer of lead #${lead_id}`,
      url: "/leads",
      icon: "/icon-192.png"
    });
    await syslog({ userId: agentId, action: "transfer.initiated", entityType: "lead_transfers", entityId: r.rows[0].id, details: { lead_id, code } });
    return res.json({ transfer: r.rows[0], code });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

// Accept transfer — receiving agent enters code
const acceptTransfer = async (req, res) => {
  const { code } = req.body;
  const toAgentId = req.user.id;
  try {
    const r = await pool.query(
      `SELECT lt.*, l.full_name AS lead_name, u.full_name AS from_name
       FROM lead_transfers lt
       JOIN leads l ON lt.lead_id=l.id
       JOIN users u ON lt.from_agent_id=u.id
       WHERE lt.code=$1`, [code.trim().toUpperCase()]
    );
    const t = r.rows[0];
    if (!t) return res.status(404).json({ error: "Invalid transfer code" });
    if (t.status !== "pending") return res.status(400).json({ error: "This transfer code has already been used or expired" });
    if (new Date(t.expires_at) < new Date()) {
      await pool.query("UPDATE lead_transfers SET status='expired' WHERE id=$1", [t.id]);
      return res.status(400).json({ error: "Transfer code has expired" });
    }
    if (t.from_agent_id === toAgentId)
      return res.status(400).json({ error: "You cannot accept your own transfer" });

    // Execute transfer
    await pool.query("UPDATE leads SET agent_id=$1, updated_at=NOW() WHERE id=$2", [toAgentId, t.lead_id]);
    await pool.query(
      "UPDATE lead_transfers SET status='completed', to_agent_id=$1, completed_at=NOW() WHERE id=$2",
      [toAgentId, t.id]
    );
    await pool.query(
      "INSERT INTO activity_logs (lead_id,user_id,note) VALUES ($1,$2,$3)",
      [t.lead_id, toAgentId, `Lead transferred from ${t.from_name} to ${req.user.full_name}`]
    );
    // Notify original agent
    notifyUsers([t.from_agent_id], {
      title: "Lead Transfer Completed",
      body: `${req.user.full_name} has accepted your lead #${t.lead_id}`,
      url: `/leads/${t.lead_id}`,
      icon: "/icon-192.png"
    });
    notifyAdmins({
      title: "Lead Transfer Completed",
      body: `Lead #${t.lead_id} transferred to ${req.user.full_name}`,
      url: `/leads/${t.lead_id}`,
      icon: "/icon-192.png"
    });
    await syslog({ userId: toAgentId, action: "transfer.completed", entityType: "lead_transfers", entityId: t.id, details: { lead_id: t.lead_id, from_agent: t.from_agent_id, to_agent: toAgentId } });
    return res.json({ message: "Transfer complete", lead_id: t.lead_id, lead_name: t.lead_name });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

// Cancel/expire a transfer
const cancelTransfer = async (req, res) => {
  const { id } = req.params;
  try {
    const r = await pool.query("SELECT * FROM lead_transfers WHERE id=$1", [id]);
    const t = r.rows[0];
    if (!t) return res.status(404).json({ error: "Transfer not found" });
    // Own agent or admin can cancel
    if (t.from_agent_id !== req.user.id && !["admin","superadmin"].includes(req.user.role))
      return res.status(403).json({ error: "Not authorized" });
    if (t.status !== "pending") return res.status(400).json({ error: "Transfer is not pending" });
    await pool.query("UPDATE lead_transfers SET status='expired' WHERE id=$1", [id]);
    await syslog({ userId: req.user.id, action: "transfer.cancelled", entityType: "lead_transfers", entityId: parseInt(id) });
    return res.json({ message: "Transfer cancelled" });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

// List transfers (admin sees all, agent sees theirs)
const listTransfers = async (req, res) => {
  const isAdmin = ["admin","superadmin"].includes(req.user.role);
  try {
    let q, p;
    if (isAdmin) {
      q = `SELECT lt.*, l.full_name AS lead_name, fa.full_name AS from_name, ta.full_name AS to_name
           FROM lead_transfers lt JOIN leads l ON lt.lead_id=l.id
           JOIN users fa ON lt.from_agent_id=fa.id
           LEFT JOIN users ta ON lt.to_agent_id=ta.id
           ORDER BY lt.created_at DESC LIMIT 100`;
      p = [];
    } else {
      q = `SELECT lt.*, l.full_name AS lead_name, fa.full_name AS from_name, ta.full_name AS to_name
           FROM lead_transfers lt JOIN leads l ON lt.lead_id=l.id
           JOIN users fa ON lt.from_agent_id=fa.id
           LEFT JOIN users ta ON lt.to_agent_id=ta.id
           WHERE lt.from_agent_id=$1 OR lt.to_agent_id=$1
           ORDER BY lt.created_at DESC LIMIT 50`;
      p = [req.user.id];
    }
    const r = await pool.query(q, p);
    return res.json({ transfers: r.rows });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

// Get pending transfer for a specific lead (agent checks if their lead has one)
const getLeadTransfer = async (req, res) => {
  const { lead_id } = req.params;
  try {
    const r = await pool.query(
      "SELECT * FROM lead_transfers WHERE lead_id=$1 AND status='pending' LIMIT 1", [lead_id]
    );
    return res.json({ transfer: r.rows[0] || null });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

// Get code for a specific transfer (only from_agent or admin can see it)
const getTransferCode = async (req, res) => {
  const { id } = req.params;
  try {
    const r = await pool.query("SELECT * FROM lead_transfers WHERE id=$1", [id]);
    const t = r.rows[0];
    if (!t) return res.status(404).json({ error: "Transfer not found" });
    const isAdmin = ["admin","superadmin"].includes(req.user.role);
    if (!isAdmin && t.from_agent_id !== req.user.id) return res.status(403).json({ error: "Access denied" });
    return res.json({ code: t.code, expires_at: t.expires_at, status: t.status });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

module.exports = { initiateTransfer, acceptTransfer, cancelTransfer, listTransfers, getLeadTransfer, getTransferCode };
