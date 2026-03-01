const syslog = require("../lib/syslog");
const pool = require("../db/pool");
const bcrypt = require("bcryptjs");

// Ensure settings table exists (called at startup via migrate)
const getSettings = async (req, res) => {
  try {
    const result = await pool.query("SELECT key, value FROM settings");
    const settings = {};
    result.rows.forEach(({ key, value }) => { settings[key] = value; });
    return res.json({ settings });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const updateSettings = async (req, res) => {
  const updates = req.body; // { key: value, ... }
  if (!updates || typeof updates !== "object") {
    return res.status(400).json({ error: "Invalid payload" });
  }
  try {
    for (const [key, value] of Object.entries(updates)) {
      await pool.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
        [key, value]
      );
    }
    const result = await pool.query("SELECT key, value FROM settings");
    const settings = {};
    result.rows.forEach(({ key, value }) => { settings[key] = value; });
    return res.json({ settings });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const changePassword = async (req, res) => {
  const { current_password, new_password } = req.body;
  if (!current_password || !new_password || new_password.length < 8) {
    return res.status(400).json({ error: "New password must be at least 8 characters" });
  }
  try {
    const result = await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.user.id]);
    if (!result.rows[0]) return res.status(404).json({ error: "User not found" });
    const valid = await bcrypt.compare(current_password, result.rows[0].password_hash);
    if (!valid) return res.status(400).json({ error: "Current password is incorrect" });
    const hash = await bcrypt.hash(new_password, 12);
    await pool.query("UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2", [hash, req.user.id]);
    return res.json({ message: "Password changed successfully" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

module.exports = { getSettings, updateSettings, changePassword };
