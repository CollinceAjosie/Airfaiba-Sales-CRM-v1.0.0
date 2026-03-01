/**
 * Inactivity checker — runs on a schedule and auto-deactivates agents
 * who haven't logged in for INACTIVITY_DAYS days.
 * Also runs on startup and periodically every hour.
 */
const pool = require("../db/pool");
const syslog = require("./syslog");
const { notifyUsers } = require("./notifications");

const INACTIVITY_DAYS = 3;

async function checkInactiveUsers() {
  try {
    // Find agents/admins who were active but haven't logged in for > 3 days
    // Exclude superadmins and already-inactive accounts
    // Also exclude accounts created < 3 days ago (give new accounts grace period)
    const result = await pool.query(`
      UPDATE users
      SET is_active = false, updated_at = NOW()
      WHERE is_active = true
        AND role IN ('agent', 'admin')
        AND approval_status = 'approved'
        AND (
          -- Last login was more than 3 days ago
          (last_login_at IS NOT NULL AND last_login_at < NOW() - INTERVAL '${INACTIVITY_DAYS} days')
          OR
          -- Never logged in and account is older than 3 days
          (last_login_at IS NULL AND created_at < NOW() - INTERVAL '${INACTIVITY_DAYS} days')
        )
      RETURNING id, full_name, email, role
    `);

    for (const user of result.rows) {
      console.log(`[inactivity] Deactivated user: ${user.full_name} (${user.email})`);
      await syslog({
        action: "user.auto_deactivated",
        entityType: "users",
        entityId: user.id,
        details: { reason: `No login for ${INACTIVITY_DAYS}+ days`, role: user.role }
      });
      // Attempt to notify (they may have a push subscription even if inactive)
      notifyUsers([user.id], {
        title: "Account Deactivated",
        body: `Your account has been deactivated due to ${INACTIVITY_DAYS} days of inactivity. Contact an admin to reactivate.`,
        url: "/login",
        icon: "/icon-192.png"
      });
    }

    if (result.rows.length > 0) {
      console.log(`[inactivity] Deactivated ${result.rows.length} inactive user(s)`);
    }
  } catch (err) {
    console.error("[inactivity] Check failed:", err.message);
  }
}

function startInactivityChecker() {
  // Run immediately on startup
  checkInactiveUsers();
  // Then run every hour
  setInterval(checkInactiveUsers, 60 * 60 * 1000);
  console.log("[inactivity] Checker started — runs hourly, deactivates after 3 days inactivity");
}

module.exports = { startInactivityChecker, checkInactiveUsers };
