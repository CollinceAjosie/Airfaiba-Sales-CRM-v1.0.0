import { useEffect, useState, useCallback, useRef } from "react";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import { useNavigate } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function BackupPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => { if (user?.role !== "superadmin") navigate("/dashboard"); }, [user]);

  const [backups,   setBackups]   = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [creating,  setCreating]  = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null); // null | "reading" | "uploading" | "done"
  const [msg,       setMsg]       = useState({ text: "", type: "" });
  const [confirm,   setConfirm]   = useState(null); // {type, filename}
  const [restoring, setRestoring] = useState(false);
  const [gdriveStatus, setGdriveStatus] = useState(null);  // Google Drive config status
  const [pushing,      setPushing]      = useState(false);  // pushing to Drive
  const fileInputRef = useRef();

  const load = useCallback(() => {
    setLoading(true);
    api.get("/backup")
      .then(r => { setBackups(r.data.backups || []); setLoading(false); })
      .catch(e => { setMsg({ text: e.response?.data?.error || "Failed to load", type: "error" }); setLoading(false); });
  }, []);

  useEffect(() => { load(); }, [load]);
  /* Background refresh every 30 s — keeps backup list current */
  useAutoRefresh(load, 30_000);

  // Load Google Drive configuration status
  useEffect(() => {
    api.get("/backup/gdrive/status")
      .then(r => setGdriveStatus(r.data.status))
      .catch(() => setGdriveStatus(null));
  }, []);

  const flash = (text, type = "success") => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: "", type: "" }), 6000);
  };

  const doCreate = async () => {
    setCreating(true);
    try {
      const r = await api.post("/backup");
      setBackups(r.data.backups || []);
      flash(`✓ Backup created: ${r.data.filename}`);
    } catch (e) { flash(e.response?.data?.error || "Backup failed", "error"); }
    finally { setCreating(false); }
  };

  const doUpload = async (e) => {
    const file = e.target.files[0];
    if (!fileInputRef.current) return;
    fileInputRef.current.value = "";
    if (!file) return;

    if (!file.name.endsWith(".sql.gz")) {
      flash("Only .sql.gz backup files are supported.", "error");
      return;
    }
    if (file.size > 200 * 1024 * 1024) {
      flash("File too large — maximum 200 MB.", "error");
      return;
    }

    setUploading(true);
    setUploadProgress("reading");

    try {
      const arrayBuffer = await file.arrayBuffer();
      setUploadProgress("uploading");

      // Send as raw binary with filename in query string
      const r = await api.post(
        `/backup/upload?filename=${encodeURIComponent(file.name)}`,
        arrayBuffer,
        { headers: { "Content-Type": "application/octet-stream" } }
      );

      setBackups(r.data.backups || []);
      setUploadProgress("done");
      flash(`✓ Uploaded: ${r.data.filename} (${r.data.size_kb} KB) — ready to restore`);
    } catch (err) {
      flash(err.response?.data?.error || "Upload failed", "error");
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const doDelete = async (filename) => {
    try {
      const r = await api.delete(`/backup/${encodeURIComponent(filename)}`);
      setBackups(r.data.backups || []);
      flash(`Deleted ${filename}`);
    } catch (e) { flash(e.response?.data?.error || "Delete failed", "error"); }
    setConfirm(null);
  };

  const doRestore = async (filename) => {
    setRestoring(true);
    try {
      await api.post(`/backup/restore/${encodeURIComponent(filename)}`, { confirm: "RESTORE" });
      flash("✓ Restore complete. Refresh the app to see the restored data.");
    } catch (e) { flash(e.response?.data?.error || "Restore failed", "error"); }
    finally { setRestoring(false); setConfirm(null); }
  };

  // Manually push latest backup to Google Drive
  const doPushToDrive = async () => {
    setPushing(true);
    try {
      const r = await api.post("/backup/gdrive/push");
      flash(`✓ Uploaded ${r.data.filename} to Google Drive`);
    } catch (e) {
      flash(e.response?.data?.error || "Drive upload failed", "error");
    } finally {
      setPushing(false);
    }
  };

  const fmtDate = (iso) => new Date(iso).toLocaleString("en-KE", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
  const fmtSize = (kb) => kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;

  const uploadLabel = uploadProgress === "reading"   ? "Reading file…"
                    : uploadProgress === "uploading" ? "Uploading…"
                    : "Uploading…";

  if (user?.role !== "superadmin") return null;

  return (
    <>
      <div className="page-header">
        <h1>Backup & Restore</h1>
        <p>Daily auto-backup at 2:00 AM · 30-day retention</p>
      </div>

      <div className="page-content">
        {msg.text && (
          <div className={`alert alert-${msg.type === "error" ? "error" : "success"}`} style={{ marginBottom: 16 }}>
            {msg.text}
          </div>
        )}

        {/* Action cards row */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 20 }}>

          {/* Auto backup info */}
          <div className="card" style={{ background: "rgba(0,212,255,0.03)", borderColor: "rgba(0,212,255,0.18)" }}>
            <div style={{ fontSize: "1.4rem", marginBottom: 8 }}>🕑</div>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Automatic Backups</div>
            <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: 0, lineHeight: 1.6 }}>
              Full database dumps run every day at <strong>2:00 AM</strong>, compressed and kept for 30 days.
              Older files are automatically purged.
            </p>
          </div>

          {/* Manual backup */}
          <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <div>
              <div style={{ fontSize: "1.4rem", marginBottom: 8 }}>⬡</div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Manual Backup</div>
              <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: "0 0 16px", lineHeight: 1.6 }}>
                Snapshot the database right now — useful before upgrades, bulk changes, or imports.
              </p>
            </div>
            <button className="btn btn-primary" onClick={doCreate} disabled={creating}>
              {creating ? <><span style={{ display: "inline-block", animation: "spin 0.8s linear infinite", marginRight: 6 }}>↻</span>Creating…</> : "Create Backup Now"}
            </button>
          </div>

          {/* Google Drive card */}
          <div className="card" style={{ background: gdriveStatus?.configured ? "rgba(16,185,129,0.03)" : "rgba(239,68,68,0.03)", borderColor: gdriveStatus?.configured ? "rgba(16,185,129,0.18)" : "rgba(239,68,68,0.18)" }}>
            <div style={{ fontSize: "1.4rem", marginBottom: 8 }}>☁</div>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Google Drive Backup</div>
            {!gdriveStatus ? (
              <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: 0 }}>Loading…</p>
            ) : gdriveStatus.configured ? (
              <>
                <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: "0 0 8px", lineHeight: 1.6 }}>
                  Connected<br/>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem" }}>{gdriveStatus.email}</span>
                </p>
                <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  {/* Note: frequency is set via GDRIVE_BACKUP_FREQUENCY env var */}
                  <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Frequency:</span>
                  <strong style={{ color: "var(--green)", fontSize: "0.75rem", textTransform: "capitalize" }}>{gdriveStatus.frequency}</strong>
                  <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>(set via env var)</span>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={doPushToDrive} disabled={pushing}>
                  {pushing ? "Uploading…" : "⬆ Push Latest to Drive"}
                </button>
              </>
            ) : (
              <>
                <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: "0 0 8px", lineHeight: 1.6 }}>
                  Not configured. Set <code style={{ fontSize: "0.72rem", fontFamily: "var(--font-mono)" }}>GDRIVE_CREDENTIALS</code> and{" "}
                  <code style={{ fontSize: "0.72rem", fontFamily: "var(--font-mono)" }}>GDRIVE_FOLDER_ID</code> in your environment.
                </p>
                <a
                  href="https://console.cloud.google.com/"
                  target="_blank" rel="noopener noreferrer"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: "0.72rem" }}
                >
                  Open Google Cloud Console ↗
                </a>
              </>
            )}
          </div>

          {/* Upload backup */}
          <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <div>
              <div style={{ fontSize: "1.4rem", marginBottom: 8 }}>⬆</div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Upload Backup File</div>
              <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: "0 0 16px", lineHeight: 1.6 }}>
                Upload a <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}>.sql.gz</code> backup
                from another server or a previously downloaded file to restore it here.
              </p>
            </div>
            <div>
              <button
                className="btn btn-secondary"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                style={{ width: "100%" }}
              >
                {uploading ? <><span style={{ display: "inline-block", animation: "spin 0.8s linear infinite", marginRight: 6 }}>↻</span>{uploadLabel}</> : "⬆ Choose .sql.gz File"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".sql.gz,.gz"
                style={{ display: "none" }}
                onChange={doUpload}
              />
              <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 6, textAlign: "center" }}>
                Max 200 MB · .sql.gz format only
              </div>
            </div>
          </div>
        </div>

        {/* Backup list */}
        <div className="card" style={{ padding: 0 }}>
          <div style={{ padding: "14px 20px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div className="card-title" style={{ marginBottom: 0 }}>
              Stored Backups{" "}
              <span style={{ fontWeight: 400, color: "var(--text-muted)", fontSize: "0.8rem" }}>({backups.length})</span>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={load}>↺ Refresh</button>
          </div>

          {loading ? (
            <div className="loading-screen" style={{ minHeight: 140 }}><div className="spinner" /></div>
          ) : backups.length === 0 ? (
            <div className="empty-state" style={{ padding: "40px 20px" }}>
              <div style={{ fontSize: "2.2rem", marginBottom: 8 }}>📦</div>
              <h3>No backups yet</h3>
              <p>Create one now, upload an existing file, or wait for the 2 AM automatic run.</p>
              <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={doCreate} disabled={creating}>
                {creating ? "Creating…" : "Create First Backup"}
              </button>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>Filename</th>
                    <th>Date</th>
                    <th>Size</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((b, i) => (
                    <tr key={b.filename}>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.74rem", color: "var(--text-muted)" }}>
                        {b.filename}
                        {i === 0 && (
                          <span className="badge" style={{ marginLeft: 8, background: "rgba(16,185,129,0.1)", color: "var(--green)", fontSize: "0.58rem" }}>
                            latest
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: "0.82rem" }}>{fmtDate(b.created_at)}</td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}>{fmtSize(b.size_kb)}</td>
                      <td>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                          <a
                            href={`/api/backup/download/${encodeURIComponent(b.filename)}`}
                            download
                            className="btn btn-ghost btn-sm"
                          >
                            ⬇ Download
                          </a>
                          <button
                            className="btn btn-sm"
                            style={{ background: "rgba(245,158,11,0.12)", color: "#f59e0b", border: "1px solid rgba(245,158,11,0.3)" }}
                            onClick={() => setConfirm({ type: "restore", filename: b.filename })}
                          >
                            ↺ Restore
                          </button>
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => setConfirm({ type: "delete", filename: b.filename })}
                          >
                            Del
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Confirm dialogs */}
      {confirm && (
        <div className="modal-overlay" onClick={() => setConfirm(null)}>
          <div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            {confirm.type === "restore" ? (
              <>
                <div className="modal-header">
                  <h3>⚠ Restore Database</h3>
                  <button className="modal-close" onClick={() => setConfirm(null)}>✕</button>
                </div>
                <div className="alert alert-error" style={{ marginBottom: 14 }}>
                  This will <strong>overwrite all current data</strong> with the contents of this backup. This cannot be undone.
                </div>
                <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: 6 }}>
                  Restoring from:
                </p>
                <code style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: "0.75rem", background: "var(--bg-hover)", padding: "8px 12px", borderRadius: 6, marginBottom: 14, wordBreak: "break-all" }}>
                  {confirm.filename}
                </code>
                <p style={{ color: "var(--text-muted)", fontSize: "0.82rem", marginBottom: 20, lineHeight: 1.5 }}>
                  All leads, agents, stages, packages, settings and logs will be replaced.
                  Consider creating a fresh backup first to preserve the current state.
                </p>
                <div className="modal-actions">
                  <button className="btn btn-secondary" onClick={() => setConfirm(null)}>Cancel</button>
                  <button className="btn btn-danger" onClick={() => doRestore(confirm.filename)} disabled={restoring}>
                    {restoring ? "Restoring…" : "Yes, Restore Now"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="modal-header">
                  <h3>Delete Backup</h3>
                  <button className="modal-close" onClick={() => setConfirm(null)}>✕</button>
                </div>
                <p style={{ color: "var(--text-muted)", marginBottom: 6 }}>Permanently delete this backup file?</p>
                <code style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: "0.75rem", background: "var(--bg-hover)", padding: "8px 12px", borderRadius: 6, marginBottom: 20 }}>
                  {confirm.filename}
                </code>
                <div className="modal-actions">
                  <button className="btn btn-secondary" onClick={() => setConfirm(null)}>Cancel</button>
                  <button className="btn btn-danger" onClick={() => doDelete(confirm.filename)}>Delete</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
