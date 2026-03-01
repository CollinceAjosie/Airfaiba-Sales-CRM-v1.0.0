/**
 * Backup manager
 * - pg_dump piped through gzip → /app/backups/backup-YYYY-MM-DDTHH-MM-SS.sql.gz
 * - Keeps last 30 days, auto-purges older files
 * - Daily schedule: runs at 02:00 server time
 */
const { spawn }  = require("child_process");
const fs         = require("fs");
const path       = require("path");
const syslog     = require("./syslog");
const gdrive     = require("./gdrive");

const BACKUP_DIR  = process.env.BACKUP_DIR       || "/app/backups";
const KEEP_DAYS   = parseInt(process.env.BACKUP_KEEP_DAYS || "30", 10);

function ensureDir() {
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function pgEnv() {
  return { ...process.env, PGPASSWORD: process.env.POSTGRES_PASSWORD };
}

/* Create one backup, returns filename */
async function createBackup(triggeredBy = "system") {
  ensureDir();
  const ts   = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = path.join(BACKUP_DIR, `backup-${ts}.sql.gz`);

  return new Promise((resolve, reject) => {
    const dump  = spawn("pg_dump", [
      "-h", process.env.POSTGRES_HOST || "postgres",
      "-p", process.env.POSTGRES_PORT || "5432",
      "-U", process.env.POSTGRES_USER,
      "-d", process.env.POSTGRES_DB,
      "--no-owner", "--no-acl",
    ], { env: pgEnv() });

    const gzip  = spawn("gzip", ["-c"]);
    const out   = fs.createWriteStream(file);

    dump.stdout.pipe(gzip.stdin);
    gzip.stdout.pipe(out);

    let errBuf = "";
    dump.stderr.on("data", d => { errBuf += d; });
    gzip.stderr.on("data", d => { errBuf += d; });

    out.on("finish", async () => {
      try {
        const sz = fs.statSync(file).size;
        if (sz < 100) {
          fs.unlinkSync(file);
          return reject(new Error("pg_dump produced empty file. " + errBuf.slice(0, 200)));
        }
        const fname = path.basename(file);
        const sizeKb = Math.round(sz / 1024);
        console.log(`[backup] Created ${fname} (${sizeKb} KB)`);
        await syslog({ action: "backup.created", details: { file: fname, size_kb: sizeKb, triggered_by: triggeredBy } }).catch(() => {});
        purgeOld();

        // Attempt to upload to Google Drive if configured
        if (gdrive.isConfigured()) {
          gdrive.uploadBackup(fname)
            .then((result) => {
              console.log(`[backup] Uploaded to Google Drive: ${result.id}`);
              syslog({ action: "backup.gdrive_uploaded", details: { file: fname, drive_id: result.id } }).catch(() => {});
            })
            .catch((err) => {
              console.error("[backup] Google Drive upload failed:", err.message);
            });
        }

        resolve(fname);
      } catch (e) { reject(e); }
    });

    out.on("error",  reject);
    dump.on("error", reject);
    gzip.on("error", reject);
  });
}

/* Delete files older than KEEP_DAYS */
function purgeOld() {
  ensureDir();
  const cutoff = Date.now() - KEEP_DAYS * 86400_000;
  fs.readdirSync(BACKUP_DIR)
    .filter(f => f.startsWith("backup-") && f.endsWith(".sql.gz"))
    .forEach(f => {
      const full = path.join(BACKUP_DIR, f);
      if (fs.statSync(full).mtimeMs < cutoff) {
        fs.unlinkSync(full);
        console.log(`[backup] Purged: ${f}`);
      }
    });
}

/* List backups, newest first */
function listBackups() {
  ensureDir();
  return fs.readdirSync(BACKUP_DIR)
    .filter(f => f.startsWith("backup-") && f.endsWith(".sql.gz"))
    .map(f => {
      const full = path.join(BACKUP_DIR, f);
      const stat = fs.statSync(full);
      return { filename: f, size_kb: Math.round(stat.size / 1024), created_at: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/* Restore from a specific file */
async function restoreBackup(filename, userId) {
  const safe = path.basename(filename); // prevent path traversal
  const file = path.join(BACKUP_DIR, safe);
  if (!fs.existsSync(file)) throw new Error("Backup file not found: " + safe);

  return new Promise((resolve, reject) => {
    const gunzip  = spawn("gunzip",  ["-c", file]);
    const restore = spawn("psql", [
      "-h", process.env.POSTGRES_HOST || "postgres",
      "-p", process.env.POSTGRES_PORT || "5432",
      "-U", process.env.POSTGRES_USER,
      "-d", process.env.POSTGRES_DB,
    ], { env: pgEnv() });

    gunzip.stdout.pipe(restore.stdin);

    let errBuf = "";
    restore.stderr.on("data", d => { errBuf += d; });

    restore.on("close", async (code) => {
      if (code !== 0) return reject(new Error("psql restore failed (exit " + code + "): " + errBuf.slice(0, 300)));
      console.log(`[backup] Restored from ${safe}`);
      await syslog({ userId, action: "backup.restored", details: { file: safe } }).catch(() => {});
      resolve();
    });
    gunzip.on("error", reject);
    restore.on("error", reject);
  });
}

/**
 * scheduleDailyBackup — starts the automatic backup scheduler.
 * Respects GDRIVE_BACKUP_FREQUENCY: daily (default) or weekly (Sundays).
 * Always runs a local backup; also uploads to Drive if configured.
 */
function scheduleDailyBackup() {
  const frequency = (process.env.GDRIVE_BACKUP_FREQUENCY || "daily").toLowerCase();

  function scheduleNext() {
    const now  = new Date();
    const next = new Date(now);
    next.setHours(2, 0, 0, 0);   // always run at 02:00

    if (frequency === "weekly") {
      // Run on Sunday — advance to next Sunday at 02:00
      const dayOfWeek = next.getDay(); // 0 = Sunday
      const daysToSunday = dayOfWeek === 0 ? 7 : 7 - dayOfWeek;
      next.setDate(next.getDate() + (next <= now ? daysToSunday : daysToSunday - dayOfWeek));
    } else {
      // Daily — advance to next day if today's 02:00 has already passed
      if (next <= now) next.setDate(next.getDate() + 1);
    }

    const delay = next - now;
    setTimeout(async () => {
      console.log(`[backup] Running scheduled ${frequency} backup…`);
      try { await createBackup("scheduler"); }
      catch (e) { console.error("[backup] Scheduled backup failed:", e.message); }
      scheduleNext();
    }, delay);

    console.log(`[backup] Next scheduled backup (${frequency}): ${next.toISOString()}`);
  }

  scheduleNext();
}

module.exports = { createBackup, listBackups, restoreBackup, scheduleDailyBackup, BACKUP_DIR };
