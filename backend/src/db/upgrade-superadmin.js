const pool = require("./pool");

async function upgradeSuperAdmin() {
  try {
    const check = await pool.query("SELECT COUNT(*) FROM users WHERE role = 'superadmin'");
    if (parseInt(check.rows[0].count) > 0) {
      console.log("[upgrade] Superadmin already exists, skipping.");
      return;
    }
    // Promote the oldest admin to superadmin
    const result = await pool.query(
      `UPDATE users SET role = 'superadmin'
       WHERE id = (SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1)
       RETURNING id, full_name, email`
    );
    if (result.rows[0]) {
      console.log(`[upgrade] Promoted "${result.rows[0].full_name}" (${result.rows[0].email}) to superadmin`);
    } else {
      console.log("[upgrade] No admin found to promote.");
    }
  } catch (err) {
    console.error("[upgrade] Failed:", err.message);
  }
}

module.exports = { upgradeSuperAdmin };
