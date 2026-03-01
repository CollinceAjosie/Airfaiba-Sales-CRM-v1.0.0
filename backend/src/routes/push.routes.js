const express = require("express");
const { authenticate } = require("../middleware/auth");
const { getVapidKeys } = require("../lib/notifications");
const pool = require("../db/pool");

const router = express.Router();

// Public: get VAPID public key so browser can subscribe
router.get("/vapid-public-key", async (req, res) => {
  try {
    const keys = await getVapidKeys();
    res.json({ publicKey: keys.publicKey });
  } catch (err) {
    res.status(500).json({ error: "Could not get VAPID key" });
  }
});

// Save push subscription for current user
router.post("/subscribe", authenticate, async (req, res) => {
  const { subscription } = req.body;
  if (!subscription) return res.status(400).json({ error: "Missing subscription" });
  try {
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, subscription)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [req.user.id, JSON.stringify(subscription)]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Remove subscription (on logout or user opt-out)
router.post("/unsubscribe", authenticate, async (req, res) => {
  const { endpoint } = req.body;
  try {
    await pool.query(
      "DELETE FROM push_subscriptions WHERE user_id=$1 AND subscription->>'endpoint'=$2",
      [req.user.id, endpoint]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
