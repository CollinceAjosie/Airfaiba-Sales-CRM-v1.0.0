import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api/client";
import { applySettings, getLogoForTheme } from "../lib/applySettings";

export default function SignupPage() {
  const [branding, setBranding] = useState({ site_name: "Airfaiba Sales CRM", logo_url: "", theme: "dark" });
  const [rawSettings, setRawSettings] = useState({});
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", id_number: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.get("/settings").then((r) => {
      const s = r.data.settings;
      setRawSettings(s);
      setBranding({ site_name: s.site_name || "Airfaiba Sales CRM", logo_url: getLogoForTheme(s), theme: s.theme || "dark" });
      applySettings(s);
    }).catch(() => {});
  }, []);

  const toggleTheme = () => {
    const next = branding.theme === "dark" ? "light" : "dark";
    const fakeS = { ...rawSettings, theme: next };
    setBranding(b => ({ ...b, theme: next, logo_url: getLogoForTheme(fakeS) }));
    applySettings(fakeS);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.confirm) { setError("Passwords do not match"); return; }
    if (form.password.length < 8) { setError("Password must be at least 8 characters"); return; }
    setLoading(true);
    try {
      await api.post("/auth/signup", {
        full_name: form.full_name, email: form.email,
        password: form.password, phone: form.phone, id_number: form.id_number,
      });
      setSuccess(true);
    } catch (err) {
      setError(err.response?.data?.errors?.[0]?.msg || err.response?.data?.error || "Sign-up failed");
    } finally { setLoading(false); }
  };

  return (
    <div className="login-page">
      <div className="login-box" style={{ position: "relative" }}>
        {/* Theme toggle */}
        <button onClick={toggleTheme} style={{
          position: "absolute", top: 16, right: 16,
          background: "var(--bg-hover)", border: "1px solid var(--border)",
          borderRadius: 20, padding: "4px 12px", cursor: "pointer",
          fontSize: "0.75rem", color: "var(--text-muted)",
        }}>{branding.theme === "dark" ? "☀️ Light" : "🌙 Dark"}</button>

        <div className="login-logo">
          {branding.logo_url
            ? <img src={branding.logo_url} alt={branding.site_name} style={{ maxHeight: 64, maxWidth: 220, objectFit: "contain", marginBottom: 8 }} />
            : <h1>{branding.site_name}</h1>
          }
          <p>Agent Sign Up</p>
        </div>

        {success ? (
          <div style={{ textAlign: "center", padding: "16px 0" }}>
            <div style={{ fontSize: "2.5rem", marginBottom: 12 }}>⏳</div>
            <h3 style={{ marginBottom: 8 }}>Request Submitted</h3>
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", lineHeight: 1.6, marginBottom: 20 }}>
              Your sign-up request has been sent to the admin team. You'll be notified once your account is approved.
            </p>
            <Link to="/login" className="btn btn-primary" style={{ display: "inline-block", textDecoration: "none" }}>
              Back to Sign In
            </Link>
          </div>
        ) : (
          <>
            {error && <div className="alert alert-error">{error}</div>}
            <form onSubmit={handleSubmit} className="login-form">
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input className="form-input" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} placeholder="Jane Doe" required autoFocus />
              </div>
              <div className="form-group">
                <label className="form-label">Email</label>
                <input type="email" className="form-input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="jane@company.com" required />
              </div>
              <div className="form-group">
                <label className="form-label">Phone Number</label>
                <input className="form-input" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+254..." required />
              </div>
              <div className="form-group">
                <label className="form-label">National ID Number</label>
                <input className="form-input" value={form.id_number} onChange={e => setForm({ ...form, id_number: e.target.value })} placeholder="12345678" required />
              </div>
              <div className="form-group">
                <label className="form-label">Password</label>
                <input type="password" className="form-input" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="Minimum 8 characters" required />
              </div>
              <div className="form-group">
                <label className="form-label">Confirm Password</label>
                <input type="password" className="form-input" value={form.confirm} onChange={e => setForm({ ...form, confirm: e.target.value })} placeholder="••••••••" required />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: "100%", justifyContent: "center", marginTop: 8 }}>
                {loading ? "Submitting..." : "Submit Sign-Up Request"}
              </button>
            </form>
            <div style={{ marginTop: 16, textAlign: "center" }}>
              <Link to="/login" style={{ fontSize: "0.82rem", color: "var(--text-muted)", textDecoration: "none" }}>
                ← Back to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
