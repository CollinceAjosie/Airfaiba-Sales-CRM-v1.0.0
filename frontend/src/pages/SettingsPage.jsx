import { useEffect, useState, useRef, useCallback } from "react";
import { applySettings as applySharedSettings, getLogoForTheme } from "../lib/applySettings";
import { useAutoRefresh } from "../hooks/useAutoRefresh";

const THEME_KEY = "crm_theme";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";

const TIMEZONES = [
  "Africa/Nairobi","Africa/Lagos","Africa/Cairo","Africa/Johannesburg",
  "Africa/Accra","Africa/Dar_es_Salaam","Africa/Kampala","Africa/Kigali",
  "Europe/London","Europe/Paris","Europe/Berlin",
  "America/New_York","America/Los_Angeles","America/Chicago",
  "Asia/Dubai","Asia/Kolkata","Asia/Singapore","UTC",
];

const ACCENT_PRESETS = [
  { label: "Cyan",   value: "#00d4ff" },
  { label: "Green",  value: "#10b981" },
  { label: "Purple", value: "#8b5cf6" },
  { label: "Orange", value: "#f97316" },
  { label: "Pink",   value: "#ec4899" },
  { label: "Yellow", value: "#f59e0b" },
  { label: "Red",    value: "#ef4444" },
  { label: "Blue",   value: "#3b82f6" },
];

const TIMEOUT_OPTIONS = [
  { value: "0",   label: "Never" },
  { value: "5",   label: "5 minutes" },
  { value: "10",  label: "10 minutes" },
  { value: "15",  label: "15 minutes" },
  { value: "30",  label: "30 minutes" },
  { value: "60",  label: "1 hour" },
  { value: "120", label: "2 hours" },
  { value: "480", label: "8 hours" },
];

function Section({ title, subtitle, children }) {
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: "1px solid var(--border)" }}>
        <div style={{ fontWeight: 700, fontSize: "1rem", marginBottom: 4 }}>{title}</div>
        {subtitle && <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>{subtitle}</div>}
      </div>
      {children}
    </div>
  );
}

function SaveButton({ loading, saved, onClick, label = "Save Changes" }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 20 }}>
      <button className="btn btn-primary" onClick={onClick} disabled={loading}>
        {loading ? "Saving..." : label}
      </button>
      {saved && <span style={{ color: "var(--green)", fontSize: "0.85rem" }}>✓ Saved</span>}
    </div>
  );
}

function applyAccent(color) {
  if (!color) return;
  const hex = color.replace("#", "");
  const r = parseInt(hex.slice(0,2),16), g = parseInt(hex.slice(2,4),16), b = parseInt(hex.slice(4,6),16);
  document.documentElement.style.setProperty("--accent", color);
  document.documentElement.style.setProperty("--accent-glow", `rgba(${r},${g},${b},0.15)`);
  document.documentElement.style.setProperty("--accent-dim", color);
}

function applyTheme(theme) {
  if (theme === "light") {
    document.documentElement.style.setProperty("--bg", "#f1f5f9");
    document.documentElement.style.setProperty("--bg-card", "#ffffff");
    document.documentElement.style.setProperty("--bg-hover", "#f8fafc");
    document.documentElement.style.setProperty("--border", "#e2e8f0");
    document.documentElement.style.setProperty("--border-light", "#cbd5e1");
    document.documentElement.style.setProperty("--text", "#0f172a");
    document.documentElement.style.setProperty("--text-muted", "#64748b");
    document.documentElement.style.setProperty("--text-dim", "#475569");
  } else {
    document.documentElement.style.setProperty("--bg", "#0a0e1a");
    document.documentElement.style.setProperty("--bg-card", "#111827");
    document.documentElement.style.setProperty("--bg-hover", "#1a2236");
    document.documentElement.style.setProperty("--border", "#1e2d45");
    document.documentElement.style.setProperty("--border-light", "#243354");
    document.documentElement.style.setProperty("--text", "#e2e8f0");
    document.documentElement.style.setProperty("--text-muted", "#64748b");
    document.documentElement.style.setProperty("--text-dim", "#94a3b8");
  }
}

function LogoUploadBox({ label, themeHint, value, onChange }) {
  const ref = useRef();
  const bg = themeHint === "light" ? "#f1f5f9" : "#0a0e1a";
  const border = themeHint === "light" ? "#e2e8f0" : "#1e2d45";
  return (
    <div>
      <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: 8 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{
          width: 90, height: 56, borderRadius: "var(--radius)", border: `2px dashed ${border}`,
          background: bg, display: "flex", alignItems: "center", justifyContent: "center",
          overflow: "hidden", flexShrink: 0,
        }}>
          {value
            ? <img src={value} alt="logo" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", padding: 4 }} />
            : <span style={{ color: "#64748b", fontSize: "1.4rem" }}>⊕</span>
          }
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-secondary btn-sm" onClick={() => ref.current.click()}>Upload</button>
          {value && <button className="btn btn-ghost btn-sm" onClick={() => onChange("")}>Remove</button>}
        </div>
      </div>
      <input ref={ref} type="file" accept="image/*" style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files[0];
          if (!file) return;
          if (file.size > 500 * 1024) { alert("Max 500KB"); return; }
          const reader = new FileReader();
          reader.onload = (ev) => onChange(ev.target.result);
          reader.readAsDataURL(file);
        }}
      />
    </div>
  );
}


// ── App Icon Upload ──────────────────────────────────────────────
function AppIconUpload({ value, onChange, disabled }) {
  const ref = useRef();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <div style={{
        width: 72, height: 72, borderRadius: 16,
        border: "2px dashed var(--border)",
        background: "var(--bg)", display: "flex", alignItems: "center",
        justifyContent: "center", overflow: "hidden", flexShrink: 0,
      }}>
        {value
          ? <img src={value} alt="App icon" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <span style={{ fontSize: "2rem", color: "var(--text-muted)" }}>⊕</span>
        }
      </div>
      {!disabled && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => ref.current.click()}>
            {value ? "Replace Icon" : "Upload Icon"}
          </button>
          {value && (
            <button className="btn btn-ghost btn-sm" onClick={() => onChange("")}>Remove</button>
          )}
          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", lineHeight: 1.4 }}>
            Square · PNG · Max 500KB
          </div>
        </div>
      )}
      {disabled && value && (
        <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Icon is set</div>
      )}
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files[0]; if (!file) return;
          if (file.size > 500 * 1024) { alert("Max 500KB"); return; }
          const reader = new FileReader();
          reader.onload = (ev) => onChange(ev.target.result);
          reader.readAsDataURL(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// ── Admin Manager ────────────────────────────────────────────────
function AdminsSection() {
  const { user: currentUser } = useAuth();
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [form, setForm] = useState({ full_name: "", email: "", password: "", is_active: true });
  const [formError, setFormError] = useState("");
  const [formLoading, setFormLoading] = useState(false);

  const fetchAdmins = async () => {
    setLoading(true);
    try {
      const r = await api.get("/users");
      setAdmins(r.data.users.filter(u => u.role === "admin"));
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { fetchAdmins(); }, []);

  const handleSubmit = async () => {
    setFormError(""); setFormLoading(true);
    try {
      const payload = { ...form, role: "admin" };
      if (!payload.password) delete payload.password;
      if (modal === "new") await api.post("/users", { ...payload, password: form.password });
      else await api.put(`/users/${modal.id}`, payload);
      setModal(null);
      fetchAdmins();
    } catch (err) {
      setFormError(err.response?.data?.error || err.response?.data?.errors?.[0]?.msg || "Failed");
    } finally { setFormLoading(false); }
  };

  const handleDelete = async () => {
    try { await api.delete(`/users/${deleteId}`); setDeleteId(null); fetchAdmins(); }
    catch (err) { alert(err.response?.data?.error || "Delete failed"); }
  };

  return (
    <Section title="Admin Accounts" subtitle="Manage who has admin access to the CRM">
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <button className="btn btn-primary btn-sm" onClick={() => {
          setForm({ full_name: "", email: "", password: "", is_active: true });
          setFormError("");
          setModal("new");
        }}>+ Add Admin</button>
      </div>

      {loading ? <div style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Loading...</div> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
          {admins.map((a, i) => (
            <div key={a.id} style={{
              display: "flex", alignItems: "center", gap: 12, padding: "10px 0",
              borderBottom: i < admins.length - 1 ? "1px solid var(--border)" : "none",
            }}>
              <div style={{
                width: 34, height: 34, borderRadius: "50%",
                background: "rgba(139,92,246,0.15)", border: "1px solid rgba(139,92,246,0.4)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontFamily: "var(--font-mono)", fontSize: "0.8rem", color: "var(--purple)", flexShrink: 0,
              }}>{a.full_name[0].toUpperCase()}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: "0.875rem", fontWeight: 600 }}>{a.full_name}
                  {a.id === currentUser.id && (
                    <span className="badge" style={{ background: "var(--accent-glow)", color: "var(--accent)", marginLeft: 8, fontSize: "0.65rem" }}>YOU</span>
                  )}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>{a.email}</div>
              </div>
              <span className="badge" style={{
                background: a.is_active ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)",
                color: a.is_active ? "var(--green)" : "var(--red)",
              }}>{a.is_active ? "Active" : "Inactive"}</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => {
                  setForm({ full_name: a.full_name, email: a.email, password: "", is_active: a.is_active });
                  setFormError("");
                  setModal(a);
                }}>Edit</button>
                {a.id !== currentUser.id && (
                  <button className="btn btn-danger btn-sm" onClick={() => setDeleteId(a.id)}>Del</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modal && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{modal === "new" ? "New Admin" : "Edit Admin"}</h3>
              <button className="modal-close" onClick={() => setModal(null)}>✕</button>
            </div>
            {formError && <div className="alert alert-error">{formError}</div>}
            <div className="modal-form">
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input className="form-input" value={form.full_name} onChange={(e) => setForm({...form, full_name: e.target.value})} placeholder="John Doe" />
              </div>
              <div className="form-group">
                <label className="form-label">Email</label>
                <input className="form-input" type="email" value={form.email} onChange={(e) => setForm({...form, email: e.target.value})} placeholder="admin@company.com" />
              </div>
              <div className="form-group">
                <label className="form-label">{modal === "new" ? "Password" : "New Password (leave blank to keep)"}</label>
                <input className="form-input" type="password" value={form.password} onChange={(e) => setForm({...form, password: e.target.value})} placeholder="••••••••" />
              </div>
              {modal !== "new" && (
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={form.is_active ? "1" : "0"} onChange={(e) => setForm({...form, is_active: e.target.value === "1"})}>
                    <option value="1">Active</option>
                    <option value="0">Inactive</option>
                  </select>
                </div>
              )}
            </div>
            <div className="modal-actions" style={{ marginTop: 20 }}>
              <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSubmit} disabled={formLoading}>
                {formLoading ? "Saving..." : modal === "new" ? "Create Admin" : "Update Admin"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteId && (
        <div className="modal-overlay" onClick={() => setDeleteId(null)}>
          <div className="modal" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Delete Admin</h3>
              <button className="modal-close" onClick={() => setDeleteId(null)}>✕</button>
            </div>
            <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>This will permanently delete this admin account.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setDeleteId(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={handleDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

// ── Main ─────────────────────────────────────────────────────────
export default function SettingsPage() {
  const { user } = useAuth();
  const isAdmin      = ["admin","superadmin"].includes(user?.role);
  // Only superadmin can change branding and system theme
  const isSuperAdmin = user?.role === "superadmin";

  const [settings, setSettings] = useState({
    site_name: "Airfaiba Sales CRM", timezone: "Africa/Nairobi",
    accent_color: "#00d4ff", theme: "dark",
    logo_url: "", logo_url_light: "", app_icon_url: "", session_timeout: "30",
  });
  const [loading, setLoading] = useState(true);

  const [saving, setSaving] = useState({});
  const [saved, setSaved] = useState({});

  const [pw, setPw] = useState({ current: "", new: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwSaved, setPwSaved] = useState(false);
  const [pwError, setPwError] = useState("");

  const [notifStatus, setNotifStatus] = useState("default"); // default | granted | denied

  /* Load settings from server; wrapped in useCallback for auto-refresh */
  const loadSettings = useCallback(() => {
    api.get("/settings").then((r) => {
      const s = r.data.settings;
      setSettings((prev) => ({ ...prev, ...s }));
      if (s.accent_color) applyAccent(s.accent_color);
      // Only apply theme from server if current user is NOT superadmin
      // (superadmin's theme is controlled by their own toggle)
      if (s.theme && typeof window !== "undefined") {
        const isSuperAdmin = document.documentElement.dataset.role === "superadmin";
        if (!isSuperAdmin) applyTheme(s.theme);
      }
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []); // eslint-disable-line

  useEffect(() => {
    loadSettings();
    if ("Notification" in window) setNotifStatus(Notification.permission);
  }, [loadSettings]);

  /* Silently re-check settings every 60 s — reflects superadmin changes globally */
  useAutoRefresh(loadSettings, 60_000);

  const saveSection = async (sectionKey, keys) => {
    setSaving((p) => ({ ...p, [sectionKey]: true }));
    setSaved((p) => ({ ...p, [sectionKey]: false }));
    const payload = {};
    keys.forEach((k) => { payload[k] = settings[k]; });
    try {
      const r = await api.put("/settings", payload);
      setSettings((prev) => ({ ...prev, ...r.data.settings }));
      setSaved((p) => ({ ...p, [sectionKey]: true }));
      setTimeout(() => setSaved((p) => ({ ...p, [sectionKey]: false })), 3000);
    } catch (err) { alert(err.response?.data?.error || "Save failed"); }
    finally { setSaving((p) => ({ ...p, [sectionKey]: false })); }
  };

  const handlePasswordChange = async () => {
    setPwError("");
    if (pw.new !== pw.confirm) { setPwError("Passwords don't match"); return; }
    if (pw.new.length < 8) { setPwError("Minimum 8 characters"); return; }
    setPwSaving(true);
    try {
      await api.post("/settings/change-password", { current_password: pw.current, new_password: pw.new });
      setPw({ current: "", new: "", confirm: "" });
      setPwSaved(true);
      setTimeout(() => setPwSaved(false), 3000);
    } catch (err) { setPwError(err.response?.data?.error || "Failed"); }
    finally { setPwSaving(false); }
  };

  const requestNotificationPermission = async () => {
    const perm = await Notification.requestPermission();
    setNotifStatus(perm);
    if (perm === "granted") {
      // Trigger the push hook registration (just reload will do it)
      window.location.reload();
    }
  };

  if (loading) return <div className="loading-screen"><div className="spinner" /></div>;

  return (
    <>
      <div className="page-header">
        <h1>Settings</h1>
        <p>Configure your CRM</p>
      </div>
      <div className="page-content" style={{ maxWidth: 720 }}>

        {/* ── GENERAL ── */}
        <Section title="General" subtitle="Basic CRM configuration">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="form-group">
              <label className="form-label">Site Name</label>
              <input className="form-input" value={settings.site_name}
                onChange={(e) => setSettings({...settings, site_name: e.target.value})}
                disabled={!isAdmin} placeholder="My CRM" />
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>Shown in the sidebar and browser tab</div>
            </div>
            <div className="form-group">
              <label className="form-label">Timezone</label>
              <select className="form-select" value={settings.timezone}
                onChange={(e) => setSettings({...settings, timezone: e.target.value})}
                disabled={!isAdmin}>
                {TIMEZONES.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
              </select>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>Used for today's stats and commission reset</div>
            </div>
            <div className="form-group">
              <label className="form-label">Session Timeout</label>
              <select className="form-select" value={settings.session_timeout}
                onChange={(e) => setSettings({...settings, session_timeout: e.target.value})}
                disabled={!isAdmin}>
                {TIMEOUT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>Auto-logout after this period of inactivity</div>
            </div>
          </div>
          {isAdmin && (
            <SaveButton loading={saving.general} saved={saved.general}
              onClick={() => saveSection("general", ["site_name", "timezone", "session_timeout"])} />
          )}
        </Section>

        {/* ── LOGO ── */}
        <Section title="Branding" subtitle="Logos and app icon">
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontWeight: 600, fontSize: "0.85rem", marginBottom: 12 }}>Sidebar / Header Logos</div>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginBottom: 8 }}>
              <LogoUploadBox label="Dark Theme Logo" themeHint="dark"
                value={settings.logo_url}
                onChange={(v) => setSettings({...settings, logo_url: v})} />
              <LogoUploadBox label="Light Theme Logo" themeHint="light"
                value={settings.logo_url_light}
                onChange={(v) => setSettings({...settings, logo_url_light: v})} />
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>
              PNG, JPG or SVG · Max 500KB each · Recommended 200×60px
            </div>
          </div>

          <div style={{ paddingTop: 16, borderTop: "1px solid var(--border)" }}>
            <div style={{ fontWeight: 600, fontSize: "0.85rem", marginBottom: 6 }}>App Icon</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: 12 }}>
              Shown in the mobile top bar. Square image, at least 128×128px. PNG recommended.
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <AppIconUpload
                value={settings.app_icon_url}
                onChange={(v) => setSettings({...settings, app_icon_url: v})}
                disabled={!isSuperAdmin}
              />
            </div>
          </div>

          {isSuperAdmin && (
            <SaveButton loading={saving.logo} saved={saved.logo}
              onClick={() => saveSection("logo", ["logo_url", "logo_url_light", "app_icon_url"])} label="Save Branding" />
          )}
          {!isSuperAdmin && (
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 14 }}>
              🔒 Only Superadmin can change logos and the app icon.
            </p>
          )}
        </Section>

        {/* ── APPEARANCE ── */}
        <Section title="Appearance" subtitle="Theme and accent colour">
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div className="form-group">
              <label className="form-label">Theme</label>
              <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                {["dark","light"].map((t) => (
                  <button key={t} onClick={() => { if (!isSuperAdmin) return; setSettings({...settings, theme: t}); applyTheme(t); localStorage.setItem(THEME_KEY, t); }}
                    style={{
                      flex: 1, padding: 14,
                      border: `2px solid ${settings.theme === t ? "var(--accent)" : "var(--border)"}`,
                      borderRadius: "var(--radius)",
                      background: t === "dark" ? "#0a0e1a" : "#f1f5f9",
                      color: t === "dark" ? "#e2e8f0" : "#0f172a",
                      cursor: isAdmin ? "pointer" : "not-allowed",
                      fontWeight: 600, fontSize: "0.875rem",
                    }}>
                    {t === "dark" ? "🌙 Dark" : "☀️ Light"}
                  </button>
                ))}
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Accent Colour</label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                {ACCENT_PRESETS.map((p) => (
                  <button key={p.value} title={p.label}
                    onClick={() => { if (!isSuperAdmin) return; setSettings({...settings, accent_color: p.value}); applyAccent(p.value); }}
                    style={{
                      width: 36, height: 36, borderRadius: "50%", background: p.value, flexShrink: 0,
                      border: settings.accent_color === p.value ? "3px solid var(--text)" : "3px solid transparent",
                      cursor: isAdmin ? "pointer" : "not-allowed",
                    }} />
                ))}
                <div style={{ position: "relative", width: 36, height: 36 }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: "50%",
                    background: "conic-gradient(red,yellow,lime,cyan,blue,magenta,red)",
                    border: !ACCENT_PRESETS.find(p => p.value === settings.accent_color)
                      ? "3px solid var(--text)" : "3px solid transparent",
                    cursor: isAdmin ? "pointer" : "not-allowed",
                  }} title="Custom" />
                  {isAdmin && (
                    <input type="color" value={settings.accent_color}
                      onChange={(e) => { setSettings({...settings, accent_color: e.target.value}); applyAccent(e.target.value); }}
                      style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", cursor: "pointer", borderRadius: "50%" }} />
                  )}
                </div>
              </div>
              <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 22, height: 22, borderRadius: 6, background: settings.accent_color }} />
                <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem", color: "var(--text-muted)" }}>{settings.accent_color}</span>
              </div>
            </div>
          </div>
          {isSuperAdmin && (
            <SaveButton loading={saving.appearance} saved={saved.appearance}
              onClick={() => saveSection("appearance", ["theme", "accent_color"])} />
          )}
          {!isSuperAdmin && (
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 14 }}>
              🔒 Only Superadmin can change the system theme and accent colour.
            </p>
          )}
        </Section>

        {/* ── NOTIFICATIONS ── */}
        <Section title="Push Notifications" subtitle="Browser notifications for leads and activity">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div>
              <div style={{ fontSize: "0.875rem", marginBottom: 4 }}>
                Status: <span style={{
                  fontWeight: 700,
                  color: notifStatus === "granted" ? "var(--green)" : notifStatus === "denied" ? "var(--red)" : "var(--text-muted)"
                }}>
                  {notifStatus === "granted" ? "✓ Enabled" : notifStatus === "denied" ? "✗ Blocked" : "Not set up"}
                </span>
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                {notifStatus === "denied"
                  ? "Notifications are blocked. Update your browser site settings to allow them."
                  : notifStatus === "granted"
                  ? "You'll receive alerts for lead assignments, conversions and more."
                  : "Enable to get alerts for lead activity relevant to you."}
              </div>
            </div>
            {notifStatus !== "granted" && notifStatus !== "denied" && (
              <button className="btn btn-primary btn-sm" onClick={requestNotificationPermission}>
                Enable Notifications
              </button>
            )}
          </div>
        </Section>

        {/* ── ADMINS (admin only) ── */}
        {isAdmin && <AdminsSection />}

        {/* ── PASSWORD ── */}
        <Section title="Change Password" subtitle="Update your login password">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {pwError && <div className="alert alert-error">{pwError}</div>}
            <div className="form-group">
              <label className="form-label">Current Password</label>
              <input className="form-input" type="password" value={pw.current}
                onChange={(e) => setPw({...pw, current: e.target.value})} placeholder="••••••••" />
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">New Password</label>
                <input className="form-input" type="password" value={pw.new}
                  onChange={(e) => setPw({...pw, new: e.target.value})} placeholder="••••••••" />
              </div>
              <div className="form-group">
                <label className="form-label">Confirm Password</label>
                <input className="form-input" type="password" value={pw.confirm}
                  onChange={(e) => setPw({...pw, confirm: e.target.value})} placeholder="••••••••" />
              </div>
            </div>
          </div>
          <SaveButton loading={pwSaving} saved={pwSaved} onClick={handlePasswordChange} label="Update Password" />
        </Section>

        {/* ── ABOUT ── */}
        <Section title="About">
          {[["Application", settings.site_name], ["Version","1.0.0"], ["Timezone", settings.timezone],
            ["Your Role", user?.role], ["Logged in as", user?.email]
          ].map(([label, val]) => (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
              <span style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>{label}</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.82rem" }}>{val}</span>
            </div>
          ))}
        </Section>

      </div>
    </>
  );
}
