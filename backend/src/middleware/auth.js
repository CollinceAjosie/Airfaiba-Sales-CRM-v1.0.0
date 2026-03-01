const jwt = require("jsonwebtoken");
const pool = require("../db/pool");

const authenticate = async (req, res, next) => {
  try {
    const token = req.cookies?.token;
    if (!token) return res.status(401).json({ error: "Authentication required" });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const result = await pool.query(
      "SELECT id, full_name, email, role, is_active, approval_status, must_change_password, password_expired, self_signup FROM users WHERE id = $1",
      [decoded.userId]
    );
    const user = result.rows[0];
    if (!user || !user.is_active || user.approval_status !== 'approved')
      return res.status(401).json({ error: "User not found, inactive, or not approved" });
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
};

const requireAdmin = (req, res, next) => {
  if (!["admin","superadmin"].includes(req.user?.role))
    return res.status(403).json({ error: "Admin access required" });
  next();
};

const requireSuperAdmin = (req, res, next) => {
  if (req.user?.role !== "superadmin")
    return res.status(403).json({ error: "Super admin access required" });
  next();
};

module.exports = { authenticate, requireAdmin, requireSuperAdmin };
