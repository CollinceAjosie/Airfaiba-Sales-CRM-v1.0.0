const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { validationResult } = require("express-validator");
const pool = require("../db/pool");
const { notifyAdmins } = require("../lib/notifications");
const syslog = require("../lib/syslog");

const INACTIVITY_DAYS = 3;

const login = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  const { email, password } = req.body;
  const ip = req.ip || req.headers["x-forwarded-for"] || null;

  try {
    const result = await pool.query(
      "SELECT id, full_name, email, password_hash, role, is_active, approval_status, must_change_password, password_expired, self_signup, pending_login, last_login_at FROM users WHERE email = $1",
      [email.toLowerCase().trim()]
    );
    const user = result.rows[0];
    if (!user) {
      await syslog({ action: "user.login_failed", details: { email }, ip });
      return res.status(401).json({ error: "Invalid credentials" });
    }
    if (user.approval_status === "pending")
      return res.status(401).json({ error: "Your account is awaiting admin approval" });
    if (user.approval_status === "rejected")
      return res.status(401).json({ error: "Your account application was not approved" });
    if (!user.is_active)
      return res.status(401).json({ error: "Your account is inactive. Contact an admin to reactivate it." });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      await syslog({ userId: user.id, action: "user.login_failed", entityType: "users", entityId: user.id, details: { reason: "wrong_password" }, ip });
      return res.status(401).json({ error: "Invalid credentials" });
    }

    // ── Activate pending_login users on first login and clear stored initial password ──
    if (user.pending_login) {
      await pool.query(
        "UPDATE users SET last_login_at=NOW(), updated_at=NOW(), is_active=true, pending_login=false, initial_password=NULL WHERE id=$1",
        [user.id]
      );
    } else {
      await pool.query("UPDATE users SET last_login_at=NOW(), updated_at=NOW() WHERE id=$1", [user.id]);
    }

    const token = jwt.sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.cookie("token", token, { httpOnly: true, secure: false, sameSite: "lax", maxAge: 7 * 24 * 60 * 60 * 1000 });

    await syslog({ userId: user.id, action: "user.login", entityType: "users", entityId: user.id, details: { role: user.role }, ip });

    return res.json({
      user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role, must_change_password: user.must_change_password, password_expired: user.password_expired, self_signup: user.self_signup }
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const logout = async (req, res) => {
  // Log if we can determine who it is from the cookie
  try {
    const token = req.cookies?.token;
    if (token) {
      const decoded = require("jsonwebtoken").verify(token, process.env.JWT_SECRET);
      await syslog({ userId: decoded.userId, action: "user.logout", entityType: "users", entityId: decoded.userId, ip: req.ip });
    }
  } catch {}
  res.clearCookie("token");
  return res.json({ message: "Logged out" });
};

const me = async (req, res) => {
  try {
    // Return fresh data from DB with all fields needed by the frontend
    const result = await pool.query(
      "SELECT id, full_name, email, role, is_active, approval_status, must_change_password, password_expired, self_signup, phone, id_number, photo_url, last_login_at, created_at FROM users WHERE id=$1",
      [req.user.id]
    );
    const u = result.rows[0];
    if (!u) return res.status(404).json({ error: "User not found" });
    return res.json({ user: u });
  } catch (err) {
    console.error(err);
    return res.json({ user: req.user }); // fallback
  }
};

const createFirstAdmin = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  try {
    const count = await pool.query("SELECT COUNT(*) FROM users WHERE role IN ('admin','superadmin')");
    if (parseInt(count.rows[0].count) > 0)
      return res.status(400).json({ error: "Admin already exists. Please log in." });
    const { full_name, email, password } = req.body;
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      "INSERT INTO users (full_name, email, password_hash, role, approval_status) VALUES ($1,$2,$3,'superadmin','approved') RETURNING id, full_name, email, role",
      [full_name, email.toLowerCase().trim(), hash]
    );
    await syslog({ userId: result.rows[0].id, action: "user.superadmin_created", entityType: "users", entityId: result.rows[0].id, details: { email } });
    return res.status(201).json({ user: result.rows[0] });
  } catch (err) {
    console.error(err);
    if (err.code === "23505") return res.status(400).json({ error: "Email already in use" });
    return res.status(500).json({ error: "Server error" });
  }
};

// Self-registration for agents
const agentSignup = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  const { full_name, email, password, phone, id_number } = req.body;
  const ip = req.ip || req.headers["x-forwarded-for"] || null;
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, phone, id_number, approval_status, must_change_password, self_signup)
       VALUES ($1,$2,$3,'agent',$4,$5,'pending',false,true) RETURNING id, full_name, email, role`,
      [full_name, email.toLowerCase().trim(), hash, phone, id_number]
    );
    await syslog({ userId: result.rows[0].id, action: "user.signup_requested", entityType: "users", entityId: result.rows[0].id, details: { full_name, email }, ip });
    notifyAdmins({ title: "New Agent Sign-up", body: `${full_name} is requesting agent access`, url: "/users", icon: "/icon-192.png" });
    return res.status(201).json({ message: "Sign-up request submitted. You will be notified once approved." });
  } catch (err) {
    console.error(err);
    if (err.code === "23505") return res.status(400).json({ error: "Email already in use" });
    return res.status(500).json({ error: "Server error" });
  }
};

module.exports = { login, logout, me, createFirstAdmin, agentSignup };
