import { useEffect, useState, useRef, useCallback } from "react";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import api from "../api/client";
import { copyToClipboard } from "../lib/clipboard";
import { useAuth } from "../context/AuthContext";

const safe = (v) => (v == null ? "" : String(v));


/* ── Reusable copy button with visual feedback ─────────────────── */
function CopyButton({ text, label = "Copy" }) {
  const [state, setState] = useState("idle"); // idle | copied | failed
  const handleCopy = async () => {
    const ok = await copyToClipboard(text);
    setState(ok ? "copied" : "failed");
    setTimeout(() => setState("idle"), 2000);
  };
  return (
    <button className="btn btn-ghost btn-sm" onClick={handleCopy}
      style={{ color: state === "copied" ? "var(--green)" : state === "failed" ? "var(--red)" : undefined }}>
      {state === "copied" ? "✓ Copied!" : state === "failed" ? "✗ Failed" : label}
    </button>
  );
}

const ROLE_STYLE = {
  superadmin: { background: "rgba(139,92,246,0.15)", color: "#8b5cf6" },
  admin:      { background: "rgba(0,212,255,0.12)",  color: "var(--accent)" },
  agent:      { background: "rgba(100,116,139,0.12)", color: "var(--text-muted)" },
};
const ROLE_LABEL = { superadmin: "Super Admin", admin: "Admin", agent: "Agent" };

/* ── Document viewer (superadmin only) ───────────────────────────── */
function DocViewer({ agent, onSaved }) {
  const refs = [useRef(), useRef(), useRef()];
  const [busy, setBusy] = useState({});
  const [lightbox, setLightbox] = useState(null);

  const docs = [
    { key: "photo",    label: "Passport Photo",  url: agent.photo_url,    ref: refs[0] },
    { key: "id_front", label: "ID Front",         url: agent.id_front_url, ref: refs[1] },
    { key: "id_back",  label: "ID Back",          url: agent.id_back_url,  ref: refs[2] },
  ];

  const upload = (type, ref) => async (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) { alert("Max 3 MB"); return; }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      setBusy(b => ({ ...b, [type]: true }));
      try { await api.post(`/users/${agent.id}/documents`, { type, data_url: ev.target.result }); onSaved(); }
      catch { alert("Upload failed"); }
      finally { setBusy(b => ({ ...b, [type]: false })); ref.current.value = ""; }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)", marginBottom: 8 }}>
        IDENTITY DOCUMENTS — click thumbnail to view
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {docs.map((d, i) => (
          <div key={d.key} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "center" }}>
            {d.url ? (
              <button onClick={() => setLightbox(d)} style={{ width: 70, height: 48, borderRadius: 6, overflow: "hidden", border: "2px solid var(--accent)", background: "none", padding: 0, cursor: "pointer" }}>
                <img src={d.url} alt={d.label} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </button>
            ) : (
              <button onClick={() => refs[i].current.click()} disabled={busy[d.key]}
                style={{ width: 70, height: 48, borderRadius: 6, border: "2px dashed var(--border)", background: "var(--bg)", cursor: "pointer", color: "var(--text-muted)", fontSize: "1.2rem" }}>
                {busy[d.key] ? "…" : "+"}
              </button>
            )}
            <span style={{ fontSize: "0.6rem", color: "var(--text-muted)", textAlign: "center", maxWidth: 70, lineHeight: 1.2 }}>{d.label}</span>
            {d.url && <button className="btn btn-ghost btn-sm" style={{ fontSize: "0.6rem", padding: "2px 6px" }} onClick={() => refs[i].current.click()} disabled={busy[d.key]}>Replace</button>}
            <input ref={refs[i]} type="file" accept="image/*" style={{ display: "none" }} onChange={upload(d.key, refs[i])} />
          </div>
        ))}
      </div>
      {lightbox && (
        <div onClick={() => setLightbox(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", zIndex: 9999, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
          <div style={{ position: "absolute", top: 16, right: 16, display: "flex", gap: 10 }}>
            <a href={lightbox.url} download onClick={e => e.stopPropagation()} style={{ color: "#fff", background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", padding: "6px 14px", borderRadius: 6, textDecoration: "none", fontSize: "0.82rem" }}>⬇ Download</a>
            <button onClick={() => setLightbox(null)} style={{ color: "#fff", background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", padding: "6px 14px", borderRadius: 6, cursor: "pointer", fontSize: "0.82rem" }}>✕ Close</button>
          </div>
          <div style={{ color: "rgba(255,255,255,0.55)", fontSize: "0.78rem" }}>{lightbox.label}</div>
          <img src={lightbox.url} alt={lightbox.label} onClick={e => e.stopPropagation()} style={{ maxWidth: "90vw", maxHeight: "80vh", objectFit: "contain", borderRadius: 8 }} />
        </div>
      )}
    </div>
  );
}

/* ── Agent detail modal ───────────────────────────────────────────── */
function AgentModal({ agentId, isSuperAdmin, myId, onClose, onEdit, onChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expiring, setExpiring] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.get(`/users/${agentId}/stats`)
      .then(r => { setData(r.data); setLoading(false); })
      .catch(() => setLoading(false));
  }, [agentId]);
  useEffect(() => { load(); }, [load]);

  const promote = async () => {
    const u = data.agent;
    if (!confirm(`${u.role === "agent" ? "Promote to Admin" : "Demote to Agent"}: ${u.full_name}?`)) return;
    try { await api.post(`/users/${agentId}/promote`); load(); onChanged(); }
    catch (e) { alert(e.response?.data?.error || "Failed"); }
  };

  const toggleActive = async () => {
    const u = data.agent;
    if (!confirm(`${u.is_active ? "Deactivate" : "Reactivate"} ${u.full_name}?`)) return;
    try {
      await api.put(`/users/${agentId}`, { full_name: u.full_name, email: u.email, role: u.role, is_active: !u.is_active, phone: u.phone || "", id_number: u.id_number || "" });
      load(); onChanged();
    } catch (e) { alert(e.response?.data?.error || "Failed"); }
  };

  const expirePassword = async () => {
    if (!confirm(`Expire password for ${data.agent.full_name}? They will be forced to set a new one next login.`)) return;
    setExpiring(true);
    try { await api.post(`/users/${agentId}/expire-password`); load(); onChanged(); }
    catch (e) { alert(e.response?.data?.error || "Failed"); }
    finally { setExpiring(false); }
  };

  if (loading) return <div className="modal-overlay"><div className="modal"><div className="loading-screen" style={{ minHeight: 120 }}><div className="spinner" /></div></div></div>;
  if (!data) return null;

  const { agent, stats, recent_leads } = data;
  const fmtMoney = n => `KES ${Math.round(parseFloat(n || 0)).toLocaleString("en-KE")}`;
  const isMe  = agent.id === myId;
  const isSA  = agent.role === "superadmin";
  const isPendingLogin = agent.pending_login;

  /* Status badge */
  const StatusBadge = () => {
    if (isPendingLogin)
      return <span className="badge" style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}>⏳ Pending Login</span>;
    if (agent.approval_status === "pending")
      return <span className="badge" style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}>⏳ Pending Approval</span>;
    if (agent.password_expired)
      return <span className="badge" style={{ background: "rgba(239,68,68,0.12)", color: "var(--red)" }}>🔑 Password Expired</span>;
    return <span className="badge" style={{ background: agent.is_active ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)", color: agent.is_active ? "var(--green)" : "var(--red)" }}>
      {agent.is_active ? "● Active" : "● Inactive"}
    </span>;
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{ROLE_LABEL[agent.role] || agent.role} Profile</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
              <div style={{ width: 52, height: 52, borderRadius: "50%", overflow: "hidden", border: "2px solid var(--accent)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--accent-glow)", fontFamily: "var(--font-mono)", fontSize: "1.2rem", color: "var(--accent)" }}>
                {agent.photo_url && isSuperAdmin
                  ? <img src={agent.photo_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : safe(agent.full_name)[0]?.toUpperCase() || "?"
                }
              </div>
              <div>
                <div style={{ fontWeight: 700 }}>{agent.full_name}</div>
                <div style={{ display: "flex", gap: 5, marginTop: 4, flexWrap: "wrap" }}>
                  <span className="badge" style={ROLE_STYLE[agent.role]}>{ROLE_LABEL[agent.role]}</span>
                  <StatusBadge />
                </div>
              </div>
            </div>

            {/* Pending login — show initial password */}
            {isPendingLogin && isSuperAdmin && agent.initial_password && (
              <div style={{ marginBottom: 14, padding: "10px 14px", background: "rgba(245,158,11,0.06)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 8 }}>
                <div style={{ fontSize: "0.7rem", color: "#f59e0b", fontFamily: "var(--font-mono)", marginBottom: 6, fontWeight: 700 }}>
                  INITIAL PASSWORD — share with agent
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <code style={{ fontFamily: "var(--font-mono)", fontSize: "1.05rem", fontWeight: 700, color: "var(--text)", letterSpacing: "0.05em" }}>
                    {showPw ? agent.initial_password : "••••••••"}
                  </code>
                  <button className="btn btn-ghost btn-sm" onClick={() => setShowPw(s => !s)} style={{ fontSize: "0.7rem" }}>
                    {showPw ? "Hide" : "Show"}
                  </button>
                  {showPw && (
                    <button className="btn btn-ghost btn-sm" style={{ fontSize: "0.7rem" }}
                      onClick={async () => { const ok = await copyToClipboard(agent.initial_password); if (!ok) alert("Copy failed — select and copy manually."); }}>
                      Copy
                    </button>
                  )}
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 6 }}>
                  This disappears after they log in for the first time.
                </div>
              </div>
            )}

            {[["Email", agent.email], ["Phone", agent.phone || "—"], ["ID No.", agent.id_number || "—"],
              ["Joined", new Date(agent.created_at).toLocaleDateString()],
              ["Last Login", agent.last_login_at ? new Date(agent.last_login_at).toLocaleString() : "Never"],
            ].map(([l, v]) => (
              <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid var(--border)", fontSize: "0.82rem" }}>
                <span style={{ color: "var(--text-muted)", fontSize: "0.7rem", fontFamily: "var(--font-mono)" }}>{l}</span>
                <span style={{ fontWeight: 500 }}>{v}</span>
              </div>
            ))}

            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              {isSuperAdmin && !isMe && !isSA && (
                <button className={`btn btn-sm ${agent.role === "agent" ? "btn-primary" : "btn-secondary"}`} onClick={promote}>
                  {agent.role === "agent" ? "↑ Promote to Admin" : "↓ Demote to Agent"}
                </button>
              )}
              {!isMe && !isSA && (
                <button className="btn btn-sm" onClick={toggleActive}
                  style={agent.is_active ? { background: "rgba(239,68,68,0.12)", color: "var(--red)", border: "1px solid rgba(239,68,68,0.3)" } : { background: "rgba(16,185,129,0.15)", color: "var(--green)", border: "1px solid rgba(16,185,129,0.3)" }}>
                  {agent.is_active ? "Deactivate" : "✓ Reactivate"}
                </button>
              )}
              {isSuperAdmin && !isMe && !isSA && (
                <button className="btn btn-sm" onClick={expirePassword} disabled={expiring}
                  style={{ background: "rgba(139,92,246,0.12)", color: "#8b5cf6", border: "1px solid rgba(139,92,246,0.3)" }}>
                  {expiring ? "…" : "🔑 Expire Password"}
                </button>
              )}
            </div>

            {isSuperAdmin && <DocViewer agent={agent} onSaved={load} />}
          </div>

          <div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
              {[["Total Leads", stats?.total_leads ?? "—"], ["Converted", stats?.total_converted ?? "—"],
                ["Conv. Rate", stats ? `${stats.conversion_rate}%` : "—"], ["Commission", stats ? fmtMoney(stats.total_commission) : "—"]].map(([l, v]) => (
                <div key={l} className="stat-card" style={{ padding: "10px 12px" }}>
                  <div className="stat-label" style={{ fontSize: "0.65rem" }}>{l}</div>
                  <div className="stat-value" style={{ fontSize: "0.95rem" }}>{v}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)", marginBottom: 6 }}>RECENT LEADS</div>
            {(recent_leads || []).slice(0, 6).map(l => (
              <div key={l.id} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid var(--border)", fontSize: "0.8rem" }}>
                <span>{l.full_name || <em style={{ color: "var(--text-muted)" }}>Unnamed</em>}</span>
                {l.status_name && <span className="badge" style={{ background: (l.status_color || "#888") + "22", color: l.status_color || "#888", fontSize: "0.62rem" }}>{l.status_name}</span>}
              </div>
            ))}
            {!recent_leads?.length && <div style={{ color: "var(--text-muted)", fontSize: "0.8rem", padding: "8px 0" }}>No leads yet</div>}
          </div>
        </div>
        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
          <button className="btn btn-primary" onClick={() => { onClose(); onEdit(agent); }}>✏ Edit</button>
        </div>
      </div>
    </div>
  );
}

/* ── Pending approvals banner ─────────────────────────────────────── */
function PendingApprovals({ onChanged }) {
  const [pending, setPending] = useState([]);
  const load = () => api.get("/users/pending").then(r => setPending(r.data.agents || [])).catch(() => {});
  useEffect(() => { load(); }, []);
  const handle = async (id, action) => {
    try { await api.post(`/users/${id}/approve`, { action }); load(); onChanged(); }
    catch (e) { alert(e.response?.data?.error || "Failed"); }
  };
  if (!pending.length) return null;
  return (
    <div className="card" style={{ marginBottom: 20, borderColor: "rgba(245,158,11,0.4)", background: "rgba(245,158,11,0.04)" }}>
      <div className="card-title" style={{ color: "#f59e0b", marginBottom: 12 }}>⏳ Pending Approvals ({pending.length})</div>
      {pending.map((a, i) => (
        <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: i < pending.length - 1 ? "1px solid var(--border)" : "none", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 150 }}>
            <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{a.full_name}</div>
            <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>{a.email}</div>
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>📱 {a.phone || "—"} · 🪪 {a.id_number || "—"}</div>
          </div>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>{new Date(a.created_at).toLocaleDateString()}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-sm" style={{ background: "rgba(16,185,129,0.15)", color: "var(--green)", border: "1px solid rgba(16,185,129,0.3)" }} onClick={() => handle(a.id, "approve")}>✓ Approve</button>
            <button className="btn btn-danger btn-sm" onClick={() => handle(a.id, "reject")}>✗ Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Main page ─────────────────────────────────────────────────────── */
export default function UsersPage() {
  const { user: ctxUser, refreshUser } = useAuth();
  const [myRole, setMyRole] = useState(() => safe(ctxUser?.role));
  const [myId,   setMyId]   = useState(() => ctxUser?.id);
  const isSuperAdmin = myRole === "superadmin";

  const [users,    setUsers]    = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [errMsg,   setErrMsg]   = useState("");
  const [search,   setSearch]   = useState("");
  const [tab,      setTab]      = useState("agents");
  const [viewId,   setViewId]   = useState(null);
  const [modal,    setModal]    = useState(null); // null | "new" | user-obj
  const [form,     setForm]     = useState({ full_name: "", email: "", role: "agent", is_active: true, phone: "", id_number: "" });
  const [fErr,     setFErr]     = useState("");
  const [fLoading, setFLoading] = useState(false);
  const [newUserPw, setNewUserPw] = useState(null); // { name, password } shown after create
  const [delId,    setDelId]    = useState(null);

  const loadUsers = useCallback(() => {
    setLoading(true); setErrMsg("");
    api.get("/users")
      .then(r => { setUsers(r.data.users || []); setLoading(false); })
      .catch(e => { setErrMsg(e.response?.data?.error || "Failed to load users"); setLoading(false); });
  }, []);

  useEffect(() => {
    refreshUser()
      .then(u => { if (u) { setMyRole(safe(u.role)); setMyId(u.id); } })
      .catch(() => {})
      .finally(loadUsers);
  }, []); // eslint-disable-line

  const q = search.toLowerCase();
  const match = (u) => !q || safe(u.full_name).toLowerCase().includes(q) || safe(u.email).toLowerCase().includes(q);

  const agents    = users.filter(u => u.role === "agent"      && match(u));
  const admins    = users.filter(u => u.role === "admin"      && match(u));
  const superAdms = users.filter(u => u.role === "superadmin" && match(u));

  const tabs = [
    { key: "agents",      label: "Agents",       data: agents,    count: agents.length },
    ...(isSuperAdmin ? [
      { key: "admins",      label: "Admins",       data: admins,    count: admins.length },
      { key: "superadmins", label: "Super Admins", data: superAdms, count: superAdms.length },
    ] : []),
  ];
  const currentTab = tabs.find(t => t.key === tab) || tabs[0];

  const openCreate = () => {
    setForm({ full_name: "", email: "", role: "agent", is_active: true, phone: "", id_number: "" });
    setFErr(""); setModal("new");
  };
  const openEdit = (u) => {
    setForm({ full_name: u.full_name, email: u.email, role: u.role, is_active: u.is_active, phone: u.phone || "", id_number: u.id_number || "" });
    setFErr(""); setModal(u);
  };

  const saveForm = async () => {
    setFErr(""); setFLoading(true);
    try {
      if (modal === "new") {
        const r = await api.post("/users", form);
        // Show password modal
        setNewUserPw({ name: r.data.user.full_name, password: r.data.user.initial_password });
        setModal(null); loadUsers();
      } else {
        await api.put(`/users/${modal.id}`, form);
        setModal(null); loadUsers();
      }
    } catch (e) { setFErr(e.response?.data?.error || e.response?.data?.errors?.[0]?.msg || "Failed"); }
    finally { setFLoading(false); }
  };

  const doDelete = async () => {
    try { await api.delete(`/users/${delId}`); setDelId(null); loadUsers(); }
    catch (e) { alert(e.response?.data?.error || "Delete failed"); }
  };

  const StatusBadge = ({ u }) => {
    if (u.pending_login)
      return <span className="badge" style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}>⏳ Pending Login</span>;
    if (u.approval_status === "pending")
      return <span className="badge" style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}>⏳ Pending</span>;
    if (u.password_expired)
      return <span className="badge" style={{ background: "rgba(239,68,68,0.12)", color: "var(--red)" }}>🔑 Pw Expired</span>;
    return <span className="badge" style={{ background: u.is_active ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)", color: u.is_active ? "var(--green)" : "var(--red)" }}>
      {u.is_active ? "Active" : "Inactive"}
    </span>;
  };

  const UserRow = ({ u, idx, total }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderBottom: idx < total - 1 ? "1px solid var(--border)" : "none", flexWrap: "wrap" }}>
      <div style={{ width: 36, height: 36, borderRadius: "50%", overflow: "hidden", border: `2px solid ${u.role === "superadmin" ? "#8b5cf6" : "var(--accent)"}`, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--accent-glow)", color: "var(--accent)", fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>
        {u.photo_url && isSuperAdmin ? <img src={u.photo_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : safe(u.full_name)[0]?.toUpperCase() || "?"}
      </div>
      <div style={{ flex: 1, minWidth: 140 }}>
        <div style={{ fontWeight: 600, fontSize: "0.875rem", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {u.full_name}
          <span className="badge" style={{ ...ROLE_STYLE[u.role], fontSize: "0.6rem" }}>{ROLE_LABEL[u.role] || u.role}</span>
        </div>
        <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>{u.email}</div>
        {u.last_login_at && <div style={{ fontSize: "0.67rem", color: "var(--text-muted)", opacity: 0.7 }}>Last login: {new Date(u.last_login_at).toLocaleDateString()}</div>}
      </div>
      <StatusBadge u={u} />
      <div style={{ display: "flex", gap: 5 }}>
        <button className="btn btn-ghost btn-sm" onClick={() => setViewId(u.id)}>View</button>
        <button className="btn btn-ghost btn-sm" onClick={() => openEdit(u)}>Edit</button>
        {u.id !== myId && u.role !== "superadmin" && <button className="btn btn-danger btn-sm" onClick={() => setDelId(u.id)}>Del</button>}
      </div>
    </div>
  );

  return (
    <>
      <div className="page-header"><h1>Team</h1><p>Manage your sales team</p></div>
      <div className="page-content">
        <PendingApprovals onChanged={loadUsers} />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
          <input className="search-input" placeholder="Search name or email…" value={search} onChange={e => setSearch(e.target.value)} style={{ maxWidth: 260 }} />
          <button className="btn btn-primary btn-sm" onClick={openCreate}>+ Add User</button>
        </div>

        {isSuperAdmin && (
          <div style={{ display: "flex", borderBottom: "1px solid var(--border)", marginBottom: 16 }}>
            {tabs.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)}
                style={{ padding: "8px 18px", background: "none", border: "none", cursor: "pointer", marginBottom: -1, fontSize: "0.875rem", fontWeight: tab === t.key ? 700 : 400, color: tab === t.key ? "var(--accent)" : "var(--text-muted)", borderBottom: tab === t.key ? "2px solid var(--accent)" : "2px solid transparent" }}>
                {t.label} <span style={{ opacity: 0.6, fontSize: "0.75rem" }}>({t.count})</span>
              </button>
            ))}
          </div>
        )}

        <div className="card" style={{ padding: 0 }}>
          <div style={{ padding: "0 20px" }}>
            {loading ? (
              <div className="loading-screen" style={{ minHeight: 160 }}><div className="spinner" /></div>
            ) : errMsg ? (
              <div style={{ padding: "20px 0", textAlign: "center" }}>
                <div className="alert alert-error">{errMsg}</div>
                <button className="btn btn-secondary btn-sm" style={{ marginTop: 10 }} onClick={loadUsers}>Retry</button>
              </div>
            ) : currentTab.data.length === 0 ? (
              <div style={{ padding: "28px 0", textAlign: "center", color: "var(--text-muted)", fontSize: "0.875rem" }}>
                No {currentTab.label.toLowerCase()} found
              </div>
            ) : (
              currentTab.data.map((u, i, arr) => <UserRow key={u.id} u={u} idx={i} total={arr.length} />)
            )}
          </div>
        </div>
      </div>

      {viewId && <AgentModal agentId={viewId} isSuperAdmin={isSuperAdmin} myId={myId} onClose={() => setViewId(null)} onEdit={u => { setViewId(null); openEdit(u); }} onChanged={loadUsers} />}

      {/* Create / Edit modal */}
      {modal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{modal === "new" ? "Add User" : `Edit ${safe(form.full_name)}`}</h3>
              <button className="modal-close" onClick={() => setModal(null)}>✕</button>
            </div>
            {modal === "new" && (
              <div style={{ padding: "8px 12px", background: "rgba(0,212,255,0.06)", borderRadius: 6, marginBottom: 14, fontSize: "0.8rem", color: "var(--text-muted)", lineHeight: 1.5 }}>
                💡 A secure password will be auto-generated and shown to you after creating the account.
              </div>
            )}
            {fErr && <div className="alert alert-error">{fErr}</div>}
            <div className="modal-form">
              <div className="form-group"><label className="form-label">Full Name</label><input className="form-input" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Email</label><input type="email" className="form-input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">ID Number</label><input className="form-input" value={form.id_number} onChange={e => setForm({ ...form, id_number: e.target.value })} /></div>
              {modal !== "new" && (
                <div className="form-group"><label className="form-label">New Password (blank = keep)</label><input type="password" className="form-input" value={form.password || ""} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="••••••••" /></div>
              )}
              {isSuperAdmin && <div className="form-group"><label className="form-label">Role</label><select className="form-select" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}><option value="agent">Agent</option><option value="admin">Admin</option></select></div>}
              {modal !== "new" && <div className="form-group"><label className="form-label">Status</label><select className="form-select" value={form.is_active ? "1" : "0"} onChange={e => setForm({ ...form, is_active: e.target.value === "1" })}><option value="1">Active</option><option value="0">Inactive</option></select></div>}
            </div>
            <div className="modal-actions" style={{ marginTop: 20 }}>
              <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveForm} disabled={fLoading}>{fLoading ? "Saving…" : modal === "new" ? "Create User" : "Update"}</button>
            </div>
          </div>
        </div>
      )}

      {/* New user password reveal modal */}
      {newUserPw && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>✓ User Created</h3>
            </div>
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: 14 }}>
              <strong style={{ color: "var(--text)" }}>{newUserPw.name}</strong> has been added.
              Share the login details below — the password disappears after they log in for the first time.
            </p>
            <div style={{ background: "var(--bg-hover)", border: "1px solid var(--border)", borderRadius: 8, padding: "14px 16px", marginBottom: 16 }}>
              <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)", marginBottom: 8 }}>AUTO-GENERATED PASSWORD</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <code style={{ fontFamily: "var(--font-mono)", fontSize: "1.5rem", fontWeight: 700, letterSpacing: "0.08em", color: "var(--accent)" }}>
                  {newUserPw.password}
                </code>
                <CopyButton text={newUserPw.password} />
              </div>
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginBottom: 20, lineHeight: 1.5 }}>
              🔑 The agent status will show <strong>Pending Login</strong> until they log in and change this password.
              You can also view it by clicking <strong>View</strong> on their profile.
            </div>
            <div className="modal-actions">
              <button className="btn btn-primary" style={{ width: "100%", justifyContent: "center" }} onClick={() => setNewUserPw(null)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {delId && (
        <div className="modal-overlay" onClick={() => setDelId(null)}>
          <div className="modal" style={{ maxWidth: 360 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3>Delete User</h3><button className="modal-close" onClick={() => setDelId(null)}>✕</button></div>
            <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>Permanently deletes the user. Their leads are preserved and can be reassigned.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setDelId(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={doDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
