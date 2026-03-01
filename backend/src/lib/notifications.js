const webpush = require("web-push");
const pool = require("../db/pool");

let _vapidKeys = null;

async function getVapidKeys() {
  if (_vapidKeys) return _vapidKeys;
  const r = await pool.query("SELECT value FROM settings WHERE key = 'vapid_public'");
  if (r.rows[0]?.value) {
    const pub = r.rows[0].value;
    const privR = await pool.query("SELECT value FROM settings WHERE key = 'vapid_private'");
    _vapidKeys = { publicKey: pub, privateKey: privR.rows[0].value };
  } else {
    _vapidKeys = webpush.generateVAPIDKeys();
    await pool.query(
      `INSERT INTO settings (key,value) VALUES ('vapid_public',$1),('vapid_private',$2)
       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`,
      [_vapidKeys.publicKey, _vapidKeys.privateKey]
    );
  }
  webpush.setVapidDetails("mailto:admin@airfaiba.com", _vapidKeys.publicKey, _vapidKeys.privateKey);
  return _vapidKeys;
}

async function notifyUsers(userIds, payload) {
  if (!userIds || userIds.length === 0) return;
  try {
    await getVapidKeys();
    const subs = await pool.query(
      "SELECT id, subscription FROM push_subscriptions WHERE user_id = ANY($1)",
      [userIds]
    );
    await Promise.allSettled(subs.rows.map(async (row) => {
      try {
        await webpush.sendNotification(row.subscription, JSON.stringify(payload));
      } catch (err) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [row.id]);
        }
      }
    }));
  } catch (err) {
    console.error("Push error:", err.message);
  }
}

async function notifyAdmins(payload) {
  const r = await pool.query("SELECT id FROM users WHERE role='admin' AND is_active=true");
  await notifyUsers(r.rows.map(u => u.id), payload);
}

module.exports = { getVapidKeys, notifyUsers, notifyAdmins };
