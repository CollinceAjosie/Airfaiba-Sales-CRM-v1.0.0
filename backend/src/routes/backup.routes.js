const express  = require("express");
const fs       = require("fs");
const path     = require("path");
const { authenticate, requireSuperAdmin } = require("../middleware/auth");
const { createBackup, listBackups, restoreBackup, BACKUP_DIR } = require("../lib/backup");
const gdrive = require("../lib/gdrive");

const router = express.Router();
router.use(authenticate, requireSuperAdmin);

/* List all backups */
router.get("/", (req, res) => {
  try { res.json({ backups: listBackups() }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

/* Create manual backup */
router.post("/", async (req, res) => {
  try {
    const filename = await createBackup(`manual:${req.user.email}`);
    res.json({ ok: true, filename, backups: listBackups() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* Upload a backup file from client for later restoration */
router.post("/upload", express.raw({ type: "application/octet-stream", limit: "200mb" }), async (req, res) => {
  try {
    const { filename } = req.query;
    if (!filename || !filename.endsWith(".sql.gz")) {
      return res.status(400).json({ error: "Filename must end with .sql.gz" });
    }
    // Sanitise — no path traversal
    const safe = path.basename(filename);
    if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const dest = path.join(BACKUP_DIR, safe);
    fs.writeFileSync(dest, req.body);
    const sizeKb = Math.round(fs.statSync(dest).size / 1024);
    console.log(`[backup] Uploaded ${safe} (${sizeKb} KB) by ${req.user.email}`);
    res.json({ ok: true, filename: safe, size_kb: sizeKb, backups: listBackups() });
  } catch (e) {
    console.error("[backup] Upload error:", e);
    res.status(500).json({ error: e.message });
  }
});

/* Download a backup file */
router.get("/download/:filename", (req, res) => {
  const file = path.join(BACKUP_DIR, path.basename(req.params.filename));
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Not found" });
  res.download(file, path.basename(file));
});

/* Restore — requires { confirm: "RESTORE" } in body */
router.post("/restore/:filename", async (req, res) => {
  if (req.body.confirm !== "RESTORE") return res.status(400).json({ error: "Send { confirm: 'RESTORE' } to proceed" });
  try {
    await restoreBackup(req.params.filename, req.user.id);
    res.json({ ok: true, message: "Restore complete. Refresh the app." });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* Delete a backup */
router.delete("/:filename", (req, res) => {
  const file = path.join(BACKUP_DIR, path.basename(req.params.filename));
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Not found" });
  fs.unlinkSync(file);
  res.json({ ok: true, backups: listBackups() });
});

/* Google Drive status */
router.get("/gdrive/status", (req, res) => {
  res.json({ status: gdrive.getStatus() });
});

/* Manually push latest backup to Google Drive */
router.post("/gdrive/push", async (req, res) => {
  try {
    const backups = listBackups();
    if (backups.length === 0) return res.status(404).json({ error: "No backups to upload" });
    const latest = backups[0].filename;
    const result = await gdrive.uploadBackup(latest);
    res.json({ ok: true, filename: latest, drive_id: result.id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
