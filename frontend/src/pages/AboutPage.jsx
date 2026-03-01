import { useEffect, useState, useRef, useCallback } from "react";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import { useAuth } from "../context/AuthContext";
import api from "../api/client";

const ROLE_LABEL = { superadmin: "Super Admin", admin: "Admin", agent: "Agent" };
const ROLE_COLOR = {
  superadmin: { background: "rgba(139,92,246,0.15)", color: "#8b5cf6" },
  admin:      { background: "rgba(0,212,255,0.12)",  color: "var(--accent)" },
  agent:      { background: "rgba(100,116,139,0.12)", color: "var(--text-muted)" },
};

/* ── Upload status row (agents/admins — no preview shown to them) ─── */
function DocStatusRow({ userId, type, label, hasDoc, onUploaded }) {
  const ref = useRef();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(hasDoc);

  const handleFile = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) { alert("Max 3 MB"); return; }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      setBusy(true);
      try { await api.post(`/users/${userId}/documents`, { type, data_url: ev.target.result }); setDone(true); onUploaded(); }
      catch { alert("Upload failed"); }
      finally { setBusy(false); ref.current.value = ""; }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", borderRadius: 10, background: "var(--bg-hover)", border: `1px solid ${done ? "rgba(16,185,129,0.3)" : "var(--border)"}` }}>
      <div style={{ width: 38, height: 38, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: done ? "1.1rem" : "0.9rem", background: done ? "rgba(16,185,129,0.12)" : "var(--bg)", border: `2px ${done ? "solid" : "dashed"} ${done ? "rgba(16,185,129,0.5)" : "var(--border)"}`, color: done ? "var(--green)" : "var(--text-muted)" }}>
        {done ? "✓" : "📎"}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: "0.82rem" }}>{label}</div>
        <div style={{ fontSize: "0.72rem", marginTop: 2, color: done ? "var(--green)" : "var(--text-muted)" }}>
          {done ? "Uploaded — under admin review" : "Not yet uploaded"}
        </div>
      </div>
      {!done && (
        <button className="btn btn-ghost btn-sm" onClick={() => ref.current.click()} disabled={busy}>
          {busy ? "Uploading…" : "Upload"}
        </button>
      )}
      <input ref={ref} type="file" accept="image/*" style={{ display: "none" }} onChange={handleFile} />
    </div>
  );
}

/* ── Full doc manager for superadmin — lightbox viewer ───────────── */
function DocManager({ userId, agent, onUploaded }) {
  const refs = [useRef(), useRef(), useRef()];
  const [busy, setBusy]       = useState({});
  const [lightbox, setLightbox] = useState(null);

  const docs = [
    { key: "photo",    label: "Passport Photo",  url: agent.photo_url,     ref: refs[0] },
    { key: "id_front", label: "ID Card — Front", url: agent.id_front_url,  ref: refs[1] },
    { key: "id_back",  label: "ID Card — Back",  url: agent.id_back_url,   ref: refs[2] },
  ];

  const upload = (type, ref) => async (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) { alert("Max 3 MB"); return; }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      setBusy(b => ({ ...b, [type]: true }));
      try { await api.post(`/users/${userId}/documents`, { type, data_url: ev.target.result }); onUploaded(); }
      catch { alert("Upload failed"); }
      finally { setBusy(b => ({ ...b, [type]: false })); ref.current.value = ""; }
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {docs.map((d, i) => (
          <div key={d.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderRadius: 10, background: "var(--bg-hover)", border: `1px solid ${d.url ? "rgba(0,212,255,0.2)" : "var(--border)"}` }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: "0.82rem" }}>{d.label}</div>
              <div style={{ fontSize: "0.72rem", color: d.url ? "var(--accent)" : "var(--text-muted)", marginTop: 2 }}>
                {d.url ? "Uploaded" : "Not uploaded"}
              </div>
            </div>
            {d.url ? (
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setLightbox(d)}>👁 View</button>
                <button className="btn btn-ghost btn-sm" onClick={() => refs[i].current.click()} disabled={busy[d.key]}>Replace</button>
              </div>
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => refs[i].current.click()} disabled={busy[d.key]}>
                {busy[d.key] ? "Uploading…" : "Upload"}
              </button>
            )}
            <input ref={refs[i]} type="file" accept="image/*" style={{ display: "none" }} onChange={upload(d.key, refs[i])} />
          </div>
        ))}
      </div>

      {/* Lightbox */}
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
    </>
  );
}

/* ── Main page ───────────────────────────────────────────────────── */
export default function AboutPage() {
  const { user, refreshUser } = useAuth();
  const isSuperAdmin = user?.role === "superadmin";
  const [profile, setProfile]   = useState(null);
  const [loading, setLoading]   = useState(true);
  const [pwForm, setPwForm]     = useState({ current: "", new_pw: "", confirm: "" });
  const [pwErr, setPwErr]       = useState("");
  const [pwOk, setPwOk]         = useState("");
  const [pwBusy, setPwBusy]     = useState(false);

  /* Refresh profile data every 60 s — uses silent background fetch */
  const load = useCallback(() => {
    api.get(`/users/${user.id}/stats`)
      .then(r => { setProfile(r.data); setLoading(false); })
      .catch(() => { setProfile({ agent: user, stats: null }); setLoading(false); });
  }, [user?.id]); // eslint-disable-line

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 60_000);  /* background refresh every 60 s */

  const changePw = async (e) => {
    e.preventDefault(); setPwErr(""); setPwOk("");
    if (pwForm.new_pw !== pwForm.confirm) { setPwErr("Passwords don't match."); return; }
    if (pwForm.new_pw.length < 8) { setPwErr("Min 8 characters."); return; }
    setPwBusy(true);
    try {
      await api.post("/settings/change-password", { current_password: pwForm.current, new_password: pwForm.new_pw });
      setPwOk("Password updated."); setPwForm({ current: "", new_pw: "", confirm: "" }); await refreshUser();
    } catch (e) { setPwErr(e.response?.data?.error || "Failed."); }
    finally { setPwBusy(false); }
  };

  if (loading) return <div className="loading-screen"><div className="spinner" /></div>;

  const agent = profile?.agent || user;
  const stats = profile?.stats;
  const fmtMoney = (n) => `KES ${Math.round(parseFloat(n || 0)).toLocaleString("en-KE")}`;
  const roleStyle = ROLE_COLOR[user.role] || ROLE_COLOR.agent;

  const docDefs = [
    { type: "photo",    label: "Passport Photo",  key: "photo_url"    },
    { type: "id_front", label: "ID Card — Front", key: "id_front_url" },
    { type: "id_back",  label: "ID Card — Back",  key: "id_back_url"  },
  ];

  return (
    <>
      <div className="page-header"><h1>My Profile</h1><p>Account details and settings</p></div>
      <div className="page-content">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, alignItems: "start" }}>

          {/* Left */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Identity */}
            <div className="card">
              <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }}>
                <div style={{ width: 68, height: 68, borderRadius: "50%", overflow: "hidden", border: "3px solid var(--accent)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--accent-glow)", fontFamily: "var(--font-mono)", fontSize: "1.5rem", color: "var(--accent)" }}>
                  {/* Only superadmin sees their own photo */}
                  {(agent.photo_url && isSuperAdmin) ? <img src={agent.photo_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (agent.full_name || "?")[0].toUpperCase()}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: "1.15rem" }}>{agent.full_name}</div>
                  <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <span className="badge" style={roleStyle}>{ROLE_LABEL[user.role] || user.role}</span>
                    <span className="badge" style={{ background: "rgba(16,185,129,0.1)", color: "var(--green)" }}>Active</span>
                  </div>
                </div>
              </div>
              {[["Email", agent.email], ["Phone", agent.phone || "—"], ["National ID", agent.id_number || "—"],
                ["Member Since", new Date(agent.created_at).toLocaleDateString("en-KE", { year: "numeric", month: "long", day: "numeric" })],
                ["Last Login", agent.last_login_at ? new Date(agent.last_login_at).toLocaleString() : "—"],
              ].map(([l, v]) => (
                <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: "0.875rem" }}>
                  <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>{l}</span>
                  <span style={{ fontWeight: 500, textAlign: "right", maxWidth: 220, wordBreak: "break-all" }}>{v}</span>
                </div>
              ))}
            </div>

            {/* Stats */}
            {stats && (
              <div className="card">
                <div className="card-title">Performance</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {[["Total Leads", stats.total_leads], ["Conversions", stats.total_converted],
                    ["Conv. Rate", `${stats.conversion_rate}%`], ["Commission", fmtMoney(stats.total_commission)]].map(([l, v]) => (
                    <div key={l} className="stat-card" style={{ padding: "12px 14px" }}>
                      <div className="stat-label" style={{ fontSize: "0.68rem" }}>{l}</div>
                      <div className="stat-value" style={{ fontSize: "1.05rem" }}>{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Password */}
            <div className="card">
              <div className="card-title">Change Password</div>
              {pwErr && <div className="alert alert-error"   style={{ marginBottom: 12 }}>{pwErr}</div>}
              {pwOk  && <div className="alert alert-success" style={{ marginBottom: 12 }}>{pwOk}</div>}
              <form onSubmit={changePw} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="form-group"><label className="form-label">Current Password</label><input type="password" className="form-input" value={pwForm.current} onChange={e => setPwForm({ ...pwForm, current: e.target.value })} placeholder="••••••••" required /></div>
                <div className="form-group"><label className="form-label">New Password</label><input type="password" className="form-input" value={pwForm.new_pw} onChange={e => setPwForm({ ...pwForm, new_pw: e.target.value })} placeholder="Min 8 characters" required /></div>
                <div className="form-group"><label className="form-label">Confirm</label><input type="password" className="form-input" value={pwForm.confirm} onChange={e => setPwForm({ ...pwForm, confirm: e.target.value })} placeholder="••••••••" required /></div>
                <button type="submit" className="btn btn-primary" disabled={pwBusy} style={{ alignSelf: "flex-start" }}>{pwBusy ? "Updating…" : "Update Password"}</button>
              </form>
            </div>
          </div>

          {/* Right — documents */}
          <div>
            <div className="card">
              <div className="card-title">Identity Documents</div>

              {isSuperAdmin ? (
                /* Superadmin: "View" button triggers lightbox, download available inside */
                <>
                  <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", lineHeight: 1.6, marginBottom: 18 }}>
                    Upload your documents. Click <strong>View</strong> to preview or download any uploaded document.
                  </p>
                  <DocManager userId={user.id} agent={agent} onUploaded={load} />
                </>
              ) : (
                /* Agents/admins: status chips only — no image preview at all */
                <>
                  <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", lineHeight: 1.6, marginBottom: 16 }}>
                    Upload your identity documents below. Once uploaded they are reviewed by the super admin.
                    Uploaded documents are not visible to you — only super admins can view them.
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {docDefs.map(d => (
                      <DocStatusRow key={d.type} userId={user.id} type={d.type} label={d.label} hasDoc={!!agent[d.key]} onUploaded={load} />
                    ))}
                  </div>
                  <div style={{ marginTop: 14, padding: "10px 14px", background: "rgba(100,116,139,0.07)", borderRadius: 8, fontSize: "0.75rem", color: "var(--text-muted)", lineHeight: 1.5 }}>
                    🔒 Documents are stored securely and are only viewable by super admins.
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
