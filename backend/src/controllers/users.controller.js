const bcrypt = require("bcryptjs");
const { validationResult } = require("express-validator");
const pool = require("../db/pool");
const { notifyUsers } = require("../lib/notifications");
const syslog = require("../lib/syslog");

/* ── Helpers ──────────────────────────────────────────────────────── */

function generatePassword() {
  const words = ["Sky","Sun","Oak","Bay","Fox","Ivy","Ash","Elm","Jet","Ray","Arc","Cub","Dew","Gem","Hub","Zap","Fin","Keg","Mop","Rye"];
  const word = words[Math.floor(Math.random() * words.length)];
  const num  = Math.floor(100 + Math.random() * 900);
  const sym  = ["!", "@", "#", "$", "%"][Math.floor(Math.random() * 5)];
  return `${word}${num}${sym}`;
}

/* ── Queries ──────────────────────────────────────────────────────── */

const listUsers = async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, full_name, email, role, is_active, phone, id_number, approval_status, must_change_password, pending_login, password_expired, photo_url, last_login_at, created_at FROM users ORDER BY created_at DESC"
    );
    return res.json({ users: result.rows });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const getPendingAgents = async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, full_name, email, phone, id_number, created_at FROM users WHERE approval_status='pending' ORDER BY created_at DESC"
    );
    return res.json({ agents: result.rows });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const approveAgent = async (req, res) => {
  const { id } = req.params;
  const { action } = req.body;
  try {
    const status = action === "approve" ? "approved" : "rejected";
    const r = await pool.query(
      "UPDATE users SET approval_status=$1, must_change_password=$2, is_active=$3, updated_at=NOW() WHERE id=$4 RETURNING id, full_name, email",
      [status, false, action === "approve", id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: "User not found" });
    if (action === "approve") {
      notifyUsers([parseInt(id)], { title: "Account Approved!", body: "Your agent account has been approved. You can now log in.", url: "/dashboard", icon: "/icon-192.png" });
    } else {
      notifyUsers([parseInt(id)], { title: "Account Not Approved", body: "Unfortunately your agent application was not approved.", url: "/", icon: "/icon-192.png" });
    }
    await syslog({ userId: req.user.id, action: `user.${action}d`, entityType: "users", entityId: parseInt(id), details: { action, target: r.rows[0]?.email } });
    return res.json({ user: r.rows[0], status });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const promoteAgent = async (req, res) => {
  const { id } = req.params;
  if (req.user.role !== "superadmin") return res.status(403).json({ error: "Only super admins can promote agents" });
  try {
    const target = await pool.query("SELECT role FROM users WHERE id=$1", [id]);
    if (!target.rows[0]) return res.status(404).json({ error: "User not found" });
    const currentRole = target.rows[0].role;
    let newRole;
    if (currentRole === "agent")       newRole = "admin";
    else if (currentRole === "admin")  newRole = "agent";
    else return res.status(400).json({ error: "Cannot promote/demote superadmins" });
    await pool.query("UPDATE users SET role=$1, updated_at=NOW() WHERE id=$2", [newRole, id]);
    await syslog({ userId: req.user.id, action: newRole === "admin" ? "user.promoted" : "user.demoted", entityType: "users", entityId: parseInt(id), details: { from: currentRole, to: newRole } });
    notifyUsers([parseInt(id)], {
      title: newRole === "admin" ? "Promoted to Admin 🎉" : "Role Changed",
      body:  newRole === "admin" ? "You've been promoted to admin status" : "Your role has been changed to agent",
      url: "/dashboard", icon: "/icon-192.png"
    });
    return res.json({ message: `User role changed to ${newRole}`, role: newRole });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const getAgentStats = async (req, res) => {
  const { id } = req.params;
  try {
    const userRes = await pool.query(
      "SELECT id, full_name, email, role, is_active, phone, id_number, approval_status, pending_login, must_change_password, password_expired, initial_password, photo_url, id_front_url, id_back_url, last_login_at, created_at FROM users WHERE id=$1", [id]
    );
    if (!userRes.rows[0]) return res.status(404).json({ error: "Not found" });

    const TODAY_SQL = `DATE_TRUNC('day',NOW() AT TIME ZONE COALESCE((SELECT value FROM settings WHERE key='timezone'),'Africa/Nairobi')) AT TIME ZONE COALESCE((SELECT value FROM settings WHERE key='timezone'),'Africa/Nairobi')`;

    const [totLeads, totConv, totComm, todayComm, recentLeads] = await Promise.all([
      pool.query("SELECT COUNT(*) FROM leads WHERE agent_id=$1",[id]),
      pool.query(`SELECT COUNT(*) FROM leads l JOIN lead_stages ls ON l.status_id=ls.id WHERE l.agent_id=$1 AND ls.is_conversion=true`,[id]),
      pool.query(`SELECT COALESCE(SUM(p.commission_amount),0) AS total FROM leads l JOIN packages p ON l.package_id=p.id JOIN lead_stages ls ON l.status_id=ls.id WHERE l.agent_id=$1 AND ls.is_conversion=true`,[id]),
      pool.query(`SELECT COALESCE(SUM(p.commission_amount),0) AS total FROM leads l JOIN packages p ON l.package_id=p.id JOIN lead_stages ls ON l.status_id=ls.id WHERE l.agent_id=$1 AND ls.is_conversion=true AND l.updated_at>=${TODAY_SQL}`,[id]),
      pool.query(`SELECT l.id,l.full_name,l.primary_phone,l.created_at,ls.name AS status_name,ls.color AS status_color,ls.is_conversion,p.name AS package_name FROM leads l LEFT JOIN lead_stages ls ON l.status_id=ls.id LEFT JOIN packages p ON l.package_id=p.id WHERE l.agent_id=$1 ORDER BY l.created_at DESC LIMIT 10`,[id]),
    ]);

    return res.json({
      agent: userRes.rows[0],
      stats: {
        total_leads: parseInt(totLeads.rows[0].count),
        total_converted: parseInt(totConv.rows[0].count),
        total_commission: parseFloat(totComm.rows[0].total),
        today_commission: parseFloat(todayComm.rows[0].total),
        conversion_rate: totLeads.rows[0].count > 0 ? Math.round((totConv.rows[0].count / totLeads.rows[0].count)*100) : 0,
      },
      recent_leads: recentLeads.rows,
    });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

/* ── Create user — auto-generate password, store plaintext temporarily ── */
const createUser = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  const { full_name, email, role, phone, id_number } = req.body;
  if (role === "admin" && req.user.role !== "superadmin")
    return res.status(403).json({ error: "Only super admins can create admin accounts" });
  try {
    const plainPassword = generatePassword();
    const hash = await bcrypt.hash(plainPassword, 12);
    const result = await pool.query(
      `INSERT INTO users
         (full_name, email, password_hash, role, phone, id_number, approval_status,
          must_change_password, pending_login, is_active, initial_password)
       VALUES ($1,$2,$3,$4,$5,$6,'approved', true, true, false, $7)
       RETURNING id, full_name, email, role, is_active, pending_login, phone, id_number, must_change_password, initial_password, created_at`,
      [full_name, email.toLowerCase().trim(), hash, role || "agent", phone || null, id_number || null, plainPassword]
    );
    await syslog({ userId: req.user.id, action: "user.created", entityType: "users", entityId: result.rows[0].id, details: { role: role || "agent", email } });
    return res.status(201).json({ user: result.rows[0] });
  } catch (err) {
    console.error(err);
    if (err.code === "23505") return res.status(400).json({ error: "Email already in use" });
    return res.status(500).json({ error: "Server error" });
  }
};

const updateUser = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  const { id } = req.params;
  const { full_name, email, role, is_active, password, phone, id_number } = req.body;
  if (role === "superadmin") return res.status(403).json({ error: "Cannot assign superadmin role this way" });
  try {
    let q, p;
    if (password) {
      const hash = await bcrypt.hash(password, 12);
      q = "UPDATE users SET full_name=$1,email=$2,role=$3,is_active=$4,password_hash=$5,phone=$6,id_number=$7,updated_at=NOW() WHERE id=$8 RETURNING id,full_name,email,role,is_active,phone,id_number";
      p = [full_name, email.toLowerCase().trim(), role, is_active, hash, phone || null, id_number || null, id];
    } else {
      q = "UPDATE users SET full_name=$1,email=$2,role=$3,is_active=$4,phone=$5,id_number=$6,updated_at=NOW() WHERE id=$7 RETURNING id,full_name,email,role,is_active,phone,id_number";
      p = [full_name, email.toLowerCase().trim(), role, is_active, phone || null, id_number || null, id];
    }
    const result = await pool.query(q, p);
    if (!result.rows[0]) return res.status(404).json({ error: "User not found" });
    await syslog({ userId: req.user.id, action: "user.updated", entityType: "users", entityId: parseInt(id), details: { role, is_active } });
    return res.json({ user: result.rows[0] });
  } catch (err) {
    console.error(err);
    if (err.code === "23505") return res.status(400).json({ error: "Email already in use" });
    return res.status(500).json({ error: "Server error" });
  }
};

/* ── Expire password (superadmin only) ───────────────────────────── */
const expirePassword = async (req, res) => {
  const { id } = req.params;
  try {
    const target = await pool.query("SELECT role, full_name FROM users WHERE id=$1", [id]);
    if (!target.rows[0]) return res.status(404).json({ error: "User not found" });
    if (target.rows[0].role === "superadmin") return res.status(403).json({ error: "Cannot expire a super admin's password" });
    await pool.query("UPDATE users SET password_expired=true, must_change_password=true, updated_at=NOW() WHERE id=$1", [id]);
    notifyUsers([parseInt(id)], {
      title: "Password Expired",
      body: "Your password has been expired by an admin. You will need to set a new one on your next login.",
      url: "/change-password", icon: "/icon-192.png"
    });
    await syslog({ userId: req.user.id, action: "user.password_expired", entityType: "users", entityId: parseInt(id), details: { target: target.rows[0].full_name } });
    return res.json({ ok: true });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const uploadDocument = async (req, res) => {
  const { id } = req.params;
  const { type, data_url } = req.body;
  const allowedTypes = { photo: "photo_url", id_front: "id_front_url", id_back: "id_back_url" };
  const col = allowedTypes[type];
  if (!col) return res.status(400).json({ error: "Invalid document type" });
  if (req.user.id !== parseInt(id) && !["admin","superadmin"].includes(req.user.role))
    return res.status(403).json({ error: "Access denied" });
  if (data_url && data_url.length > 4 * 1024 * 1024)
    return res.status(400).json({ error: "Image too large (max ~3MB)" });
  try {
    await pool.query(`UPDATE users SET ${col}=$1, updated_at=NOW() WHERE id=$2`, [data_url, id]);
    return res.json({ ok: true });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const deleteUser = async (req, res) => {
  const { id } = req.params;
  if (parseInt(id) === req.user.id) return res.status(400).json({ error: "Cannot delete your own account" });
  try {
    await pool.query("DELETE FROM users WHERE id=$1", [id]);
    return res.json({ message: "User deleted" });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

const listAgents = async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, full_name, email FROM users WHERE role IN ('agent','admin','superadmin') AND is_active=true AND approval_status='approved' ORDER BY full_name"
    );
    return res.json({ agents: result.rows });
  } catch (err) { console.error(err); return res.status(500).json({ error: "Server error" }); }
};

module.exports = { listUsers, getPendingAgents, approveAgent, promoteAgent, createUser, updateUser, deleteUser, listAgents, getAgentStats, uploadDocument, expirePassword };
