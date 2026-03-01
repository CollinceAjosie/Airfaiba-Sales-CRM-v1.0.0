const pool = require("./pool");

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // ── Users ──────────────────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY, full_name VARCHAR(255) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL, password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'agent' CHECK (role IN ('agent','admin','superadmin')),
      is_active BOOLEAN DEFAULT true,
      approval_status VARCHAR(20) NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending','approved','rejected')),
      must_change_password BOOLEAN DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
    )`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(50)`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS id_number VARCHAR(100)`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) NOT NULL DEFAULT 'approved'`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS self_signup BOOLEAN DEFAULT false`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS initial_password TEXT DEFAULT NULL`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_expired BOOLEAN DEFAULT false`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_login BOOLEAN DEFAULT false`);
    // Fix: self-signup agents never need forced password change
    await client.query(`UPDATE users SET must_change_password=false WHERE self_signup=true`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false`);
    await client.query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check`);
    await client.query(`ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('agent','admin','superadmin'))`);
    // Document uploads (passport photo, ID front/back)
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_url TEXT`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS id_front_url TEXT`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS id_back_url TEXT`);

    // ── Packages ───────────────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS packages (
      id SERIAL PRIMARY KEY, name VARCHAR(255) NOT NULL,
      price NUMERIC(10,2) NOT NULL DEFAULT 0,
      commission_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
      is_active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
    )`);

    // ── Lead stages ────────────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS lead_stages (
      id SERIAL PRIMARY KEY, name VARCHAR(255) NOT NULL,
      color VARCHAR(20) DEFAULT '#6366f1', sort_order INTEGER NOT NULL DEFAULT 0,
      is_conversion BOOLEAN DEFAULT false, is_loss BOOLEAN DEFAULT false,
      is_active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
    )`);
    await client.query(`ALTER TABLE lead_stages ADD COLUMN IF NOT EXISTS is_loss BOOLEAN DEFAULT false`);

    // ── Leads ──────────────────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS leads (
      id SERIAL PRIMARY KEY, full_name VARCHAR(255),
      primary_phone VARCHAR(50), alternate_phone VARCHAR(50),
      location_description TEXT, notes TEXT,
      package_id INTEGER REFERENCES packages(id) ON DELETE SET NULL,
      status_id INTEGER REFERENCES lead_stages(id) ON DELETE SET NULL,
      agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      agent_name_snapshot VARCHAR(255),
      created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
    )`);
    await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS notes TEXT`);
    await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS agent_name_snapshot VARCHAR(255)`);
    await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS loss_reason TEXT`);
    // Fix FK constraint to preserve leads when agent is deleted
    await client.query(`ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_agent_id_fkey`);
    await client.query(`ALTER TABLE leads ALTER COLUMN agent_id DROP NOT NULL`);
    await client.query(`ALTER TABLE leads ADD CONSTRAINT leads_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE SET NULL`);
    // Backfill snapshot names
    await client.query(`UPDATE leads l SET agent_name_snapshot = u.full_name FROM users u WHERE l.agent_id = u.id AND l.agent_name_snapshot IS NULL`);
    await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS agent_name_snapshot VARCHAR(255)`);
    await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS loss_reason TEXT`);
    // Backfill snapshot for any existing leads
    await client.query(`UPDATE leads l SET agent_name_snapshot = u.full_name FROM users u WHERE l.agent_id = u.id AND l.agent_name_snapshot IS NULL`);
    // Fix the FK constraint to SET NULL instead of CASCADE (idempotent)
    await client.query(`ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_agent_id_fkey`);
    await client.query(`ALTER TABLE leads ADD CONSTRAINT leads_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE SET NULL`);

    // ── Lead transfers ─────────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS lead_transfers (
      id SERIAL PRIMARY KEY,
      lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      from_agent_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      code VARCHAR(20) UNIQUE NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','expired')),
      expires_at TIMESTAMPTZ NOT NULL,
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`);

    // ── Settings ───────────────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS settings (
      key VARCHAR(100) PRIMARY KEY, value TEXT, updated_at TIMESTAMPTZ DEFAULT NOW()
    )`);

    // ── Push subscriptions ─────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS push_subscriptions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subscription JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(user_id, subscription)
    )`);

    // ── System logs ───────────────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS system_logs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action VARCHAR(100) NOT NULL,
      entity_type VARCHAR(50),
      entity_id INTEGER,
      details JSONB,
      ip_address VARCHAR(45),
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`);
    await client.query(`CREATE INDEX IF NOT EXISTS system_logs_user_id_idx ON system_logs(user_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS system_logs_created_at_idx ON system_logs(created_at DESC)`);

    // ── Activity logs ──────────────────────────────────────────────────
    await client.query(`CREATE TABLE IF NOT EXISTS activity_logs (
      id SERIAL PRIMARY KEY,
      lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      old_status_id INTEGER REFERENCES lead_stages(id) ON DELETE SET NULL,
      new_status_id INTEGER REFERENCES lead_stages(id) ON DELETE SET NULL,
      note TEXT, created_at TIMESTAMPTZ DEFAULT NOW()
    )`);

    // ── Seed settings ──────────────────────────────────────────────────
    const sc = await client.query("SELECT COUNT(*) FROM settings");
    if (parseInt(sc.rows[0].count) === 0) {
      await client.query(`INSERT INTO settings (key,value) VALUES
        ('site_name','Airfaiba Sales CRM'),('timezone','Africa/Nairobi'),
        ('accent_color','#00d4ff'),('theme','dark'),
        ('logo_url',''),('logo_url_light',''),('session_timeout','30'),('app_icon_url',''),('gdrive_configured','false')`);
    } else {
      for (const [k,v] of [['logo_url_light',''],['session_timeout','30'],['app_icon_url','']]) {
        await client.query(`INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT(key) DO NOTHING`,[k,v]);
      }
    }

    // ── Seed stages ────────────────────────────────────────────────────
    const stgC = await client.query("SELECT COUNT(*) FROM lead_stages");
    if (parseInt(stgC.rows[0].count) === 0) {
      await client.query(`INSERT INTO lead_stages (name,color,sort_order,is_conversion,is_loss) VALUES
        ('New Lead','#6366f1',1,false,false),
        ('Interested (Follow up)','#f59e0b',2,false,false),
        ('Contacted','#3b82f6',3,false,false),
        ('Site Survey','#8b5cf6',4,false,false),
        ('Pending Installation','#f97316',5,false,false),
        ('Lost','#ef4444',6,false,true),
        ('Converted','#10b981',7,true,false)`);
    }

    // ── Seed packages ──────────────────────────────────────────────────
    const pkgC = await client.query("SELECT COUNT(*) FROM packages");
    if (parseInt(pkgC.rows[0].count) === 0) {
      await client.query(`INSERT INTO packages (name,price,commission_amount) VALUES
        ('6 Mbps',1500,200),('10 Mbps',2000,300),('15 Mbps',2500,400),
        ('20 Mbps',2000,500),('30 Mbps',2000,600)`);
    }

    await client.query("COMMIT");
    console.log("Migration completed");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Migration failed:", err);
    throw err;
  } finally { client.release(); }
}

module.exports = { migrate };
