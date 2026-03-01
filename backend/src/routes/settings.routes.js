const express = require("express");
const { getSettings, updateSettings, changePassword } = require("../controllers/settings.controller");
const { authenticate, requireAdmin } = require("../middleware/auth");
const pool = require("../db/pool");

const router = express.Router();

router.get("/", getSettings);                                           // public — login page needs this
router.put("/", authenticate, requireAdmin, updateSettings);            // admin only
router.post("/change-password", authenticate, changePassword);          // any logged-in user
router.put("/clear-password-flag", authenticate, async (req, res) => { // called after forced pw change
  try {
    await pool.query("UPDATE users SET must_change_password=false, password_expired=false WHERE id=$1", [req.user.id]);
    res.json({ ok: true });
  } catch(err) { res.status(500).json({ error: "Server error" }); }
});

module.exports = router;
