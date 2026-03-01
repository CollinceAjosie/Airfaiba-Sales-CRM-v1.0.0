import { useEffect, useState, useCallback } from "react";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import { useNavigate } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";

const ACTION_COLORS = {
  "user.login":              { bg: "rgba(16,185,129,0.12)", color: "#10b981" },
  "user.logout":             { bg: "rgba(100,116,139,0.12)", color: "#64748b" },
  "user.login_failed":       { bg: "rgba(239,68,68,0.12)", color: "#ef4444" },
  "user.created":            { bg: "rgba(0,212,255,0.12)", color: "#00d4ff" },
  "user.updated":            { bg: "rgba(99,102,241,0.12)", color: "#6366f1" },
  "user.deleted":            { bg: "rgba(239,68,68,0.12)", color: "#ef4444" },
  "user.approved":           { bg: "rgba(16,185,129,0.12)", color: "#10b981" },
  "user.rejected":           { bg: "rgba(239,68,68,0.12)", color: "#ef4444" },
  "user.promoted":           { bg: "rgba(139,92,246,0.12)", color: "#8b5cf6" },
  "user.demoted":            { bg: "rgba(245,158,11,0.12)", color: "#f59e0b" },
  "user.signup_requested":   { bg: "rgba(245,158,11,0.12)", color: "#f59e0b" },
  "user.auto_deactivated":   { bg: "rgba(239,68,68,0.15)", color: "#ef4444" },
  "user.superadmin_created": { bg: "rgba(139,92,246,0.15)", color: "#8b5cf6" },
  "lead.created":            { bg: "rgba(16,185,129,0.1)", color: "#10b981" },
  "lead.updated":            { bg: "rgba(99,102,241,0.1)", color: "#6366f1" },
  "lead.deleted":            { bg: "rgba(239,68,68,0.1)", color: "#ef4444" },
  "transfer.initiated":      { bg: "rgba(245,158,11,0.1)", color: "#f59e0b" },
  "transfer.completed":      { bg: "rgba(16,185,129,0.1)", color: "#10b981" },
  "transfer.cancelled":      { bg: "rgba(239,68,68,0.1)", color: "#ef4444" },
  "settings.updated":        { bg: "rgba(0,212,255,0.1)", color: "#00d4ff" },
};

const ACTION_LABELS = {
  "user.login":              "Signed In",
  "user.logout":             "Signed Out",
  "user.login_failed":       "Login Failed",
  "user.created":            "User Created",
  "user.updated":            "User Updated",
  "user.deleted":            "User Deleted",
  "user.approved":           "Account Approved",
  "user.rejected":           "Account Rejected",
  "user.promoted":           "Promoted to Admin",
  "user.demoted":            "Demoted to Agent",
  "user.signup_requested":   "Sign-up Requested",
  "user.auto_deactivated":   "Auto-Deactivated",
  "user.superadmin_created": "Super Admin Created",
  "lead.created":            "Lead Created",
  "lead.updated":            "Lead Updated",
  "lead.deleted":            "Lead Deleted",
  "transfer.initiated":      "Transfer Initiated",
  "transfer.completed":      "Transfer Completed",
  "transfer.cancelled":      "Transfer Cancelled",
  "settings.updated":        "Settings Updated",
};

function ActionBadge({ action }) {
  const style = ACTION_COLORS[action] || { bg: "rgba(100,116,139,0.1)", color: "#64748b" };
  return (
    <span style={{
      display: "inline-block", padding: "2px 8px", borderRadius: 12,
      background: style.bg, color: style.color,
      fontSize: "0.72rem", fontWeight: 600, fontFamily: "var(--font-mono)", whiteSpace: "nowrap",
    }}>
      {ACTION_LABELS[action] || action}
    </span>
  );
}

function DetailsCell({ details }) {
  if (!details) return <span style={{ color: "var(--text-muted)" }}>—</span>;
  let obj = details;
  if (typeof details === "string") try { obj = JSON.parse(details); } catch {}
  const entries = Object.entries(obj).slice(0, 4);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {entries.map(([k, v]) => (
        <span key={k} style={{ fontSize: "0.7rem", background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 4, padding: "1px 6px", color: "var(--text-dim)", fontFamily: "var(--font-mono)" }}>
          {k}: <span style={{ color: "var(--text)" }}>{String(v).slice(0, 40)}</span>
        </span>
      ))}
    </div>
  );
}

function UserLogModal({ userId, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/logs/user/${userId}`).then(r => { setData(r.data); setLoading(false); }).catch(() => setLoading(false));
  }, [userId]);

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide" style={{ maxWidth: 700 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>User Activity Log</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        {loading ? <div className="loading-screen" style={{ minHeight: 120 }}><div className="spinner" /></div> : !data ? <div className="alert alert-error">Failed to load</div> : (
          <>
            <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16, padding: "12px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1rem" }}>{data.user.full_name}</div>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>{data.user.email}</div>
              </div>
              <span className="badge" style={{ background: "rgba(100,116,139,0.1)", color: "var(--text-muted)" }}>{data.user.role}</span>
              <span className="badge" style={{ background: data.user.is_active ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)", color: data.user.is_active ? "var(--green)" : "var(--red)" }}>
                {data.user.is_active ? "Active" : "Inactive"}
              </span>
              <div style={{ marginLeft: "auto", fontSize: "0.75rem", color: "var(--text-muted)" }}>
                Last login: {data.user.last_login_at ? new Date(data.user.last_login_at).toLocaleString() : "Never"}
              </div>
            </div>
            <div style={{ maxHeight: 420, overflowY: "auto" }}>
              {data.logs.length === 0 ? (
                <div style={{ color: "var(--text-muted)", textAlign: "center", padding: "24px 0", fontSize: "0.875rem" }}>No activity recorded</div>
              ) : data.logs.map(log => (
                <div key={log.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
                  <div style={{ flexShrink: 0, minWidth: 130 }}><ActionBadge action={log.action} /></div>
                  <div style={{ flex: 1 }}><DetailsCell details={log.details} /></div>
                  <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)", flexShrink: 0, textAlign: "right" }}>
                    {new Date(log.created_at).toLocaleString()}<br />
                    {log.ip_address && <span style={{ opacity: 0.6 }}>{log.ip_address}</span>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function LogsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filterAction, setFilterAction] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [viewUser, setViewUser] = useState(null);
  const LIMIT = 100;

  // Redirect if not superadmin
  if (user?.role !== "superadmin") {
    navigate("/dashboard");
    return null;
  }

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: LIMIT });
      if (filterAction) params.set("action", filterAction);
      if (filterFrom)   params.set("from", filterFrom);
      if (filterTo)     params.set("to", filterTo);
      const r = await api.get(`/logs?${params}`);
      setLogs(r.data.logs);
      setTotal(r.data.total);
    } catch { }
    finally { setLoading(false); }
  }, [page, filterAction, filterFrom, filterTo]);

  useEffect(() => {
    api.get("/logs/summary").then(r => setSummary(r.data)).catch(() => {});
  }, []);

  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  // Background auto-refresh every 30 s
  useAutoRefresh(fetchLogs, 30_000);

  const filteredLogs = logs.filter(l => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (l.user_name||"").toLowerCase().includes(q) ||
           (l.user_email||"").toLowerCase().includes(q) ||
           l.action.includes(q) ||
           (l.entity_type||"").includes(q);
  });

  const totalPages = Math.ceil(total / LIMIT);

  return (
    <>
      <div className="page-header">
        <h1>System Logs</h1>
        <p>Complete audit trail — visible to super admins only</p>
      </div>
      <div className="page-content">
        {/* Summary cards */}
        {summary && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12, marginBottom: 20 }}>
            {[
              ["Total Events", summary.total, "var(--text)"],
              ["Today", summary.today, "var(--accent)"],
              ["Logins (24h)", summary.logins_24h, "var(--green)"],
              ["Active Users (24h)", summary.active_users_24h, "var(--purple)"],
            ].map(([label, value, color]) => (
              <div key={label} className="stat-card" style={{ padding: "12px 16px" }}>
                <div className="stat-label">{label}</div>
                <div className="stat-value" style={{ color, fontSize: "1.5rem" }}>{value}</div>
              </div>
            ))}
          </div>
        )}

        {/* Filters */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <input className="search-input" placeholder="Search user, action..." value={search} onChange={e => setSearch(e.target.value)} style={{ maxWidth: 220 }} />
            <select className="form-select" value={filterAction} onChange={e => { setFilterAction(e.target.value); setPage(1); }} style={{ width: "auto" }}>
              <option value="">All Actions</option>
              {Object.keys(ACTION_LABELS).map(a => <option key={a} value={a}>{ACTION_LABELS[a]}</option>)}
            </select>
            <input type="date" className="form-input" value={filterFrom} onChange={e => { setFilterFrom(e.target.value); setPage(1); }} style={{ width: 140 }} />
            <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>to</span>
            <input type="date" className="form-input" value={filterTo} onChange={e => { setFilterTo(e.target.value); setPage(1); }} style={{ width: 140 }} />
            {(filterAction || filterFrom || filterTo) && (
              <button className="btn btn-ghost btn-sm" onClick={() => { setFilterAction(""); setFilterFrom(""); setFilterTo(""); setPage(1); }}>Clear</button>
            )}
            <div style={{ marginLeft: "auto", fontSize: "0.78rem", color: "var(--text-muted)" }}>
              {total.toLocaleString()} total events
            </div>
          </div>
        </div>

        {/* Log table */}
        <div className="card" style={{ padding: 0 }}>
          {loading ? (
            <div className="loading-screen" style={{ minHeight: 200 }}><div className="spinner" /></div>
          ) : filteredLogs.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon" style={{ fontSize: "2rem" }}>📋</div>
              <h3>No logs found</h3>
              <p>Try adjusting your filters</p>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>User</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Details</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map(log => (
                    <tr key={log.id}>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td>
                        {log.user_name ? (
                          <button
                            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}
                            onClick={() => setViewUser(log.user_id)}
                          >
                            <div style={{ fontWeight: 600, fontSize: "0.82rem", color: "var(--accent)" }}>{log.user_name}</div>
                            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>{log.user_email}</div>
                          </button>
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontSize: "0.78rem", fontStyle: "italic" }}>system</span>
                        )}
                      </td>
                      <td><ActionBadge action={log.action} /></td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: "var(--text-muted)" }}>
                        {log.entity_type ? `${log.entity_type}${log.entity_id ? ` #${log.entity_id}` : ""}` : "—"}
                      </td>
                      <td><DetailsCell details={log.details} /></td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.7rem", color: "var(--text-muted)" }}>{log.ip_address || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 16, alignItems: "center" }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.max(1, p-1))} disabled={page === 1}>← Prev</button>
            <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Page {page} of {totalPages}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(totalPages, p+1))} disabled={page === totalPages}>Next →</button>
          </div>
        )}
      </div>

      {viewUser && <UserLogModal userId={viewUser} onClose={() => setViewUser(null)} />}
    </>
  );
}
