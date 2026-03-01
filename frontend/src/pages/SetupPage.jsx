import { applySettings, getLogoForTheme } from "../lib/applySettings";
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api/client";



export default function SetupPage() {
  const [form, setForm] = useState({ full_name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [branding, setBranding] = useState({ site_name: "Airfaiba Sales CRM", logo_url: "" });
  const navigate = useNavigate();

  useEffect(() => {
    api.get("/settings").then((r) => {
      const s = r.data.settings;
      setBranding({ site_name: s.site_name || "Airfaiba Sales CRM", logo_url: getLogoForTheme(s) });
      applySettings(s);
    }).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api.post("/auth/setup", form);
      setSuccess(true);
      setTimeout(() => navigate("/login"), 2000);
    } catch (err) {
      setError(err.response?.data?.error || "Setup failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-box">
        <div className="login-logo">
          {branding.logo_url ? (
            <img
              src={branding.logo_url}
              alt={branding.site_name}
              style={{ maxHeight: 64, maxWidth: 220, objectFit: "contain", marginBottom: 8 }}
            />
          ) : (
            <h1>{branding.site_name}</h1>
          )}
          <p>Create First Admin Account</p>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">Admin created! Redirecting to login...</div>}
        <form className="login-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input type="text" className="form-input" value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="John Doe" required />
          </div>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input type="email" className="form-input" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="admin@company.com" required />
          </div>
          <div className="form-group">
            <label className="form-label">Password (min 8 chars)</label>
            <input type="password" className="form-input" value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="••••••••" minLength={8} required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading || success}
            style={{ width: "100%", justifyContent: "center", marginTop: 8 }}>
            {loading ? "Creating..." : "Create Admin Account"}
          </button>
        </form>
        <p style={{ marginTop: 20, textAlign: "center", fontSize: "0.8rem", color: "var(--text-muted)" }}>
          Already have an account?{" "}
          <Link to="/login" style={{ color: "var(--accent)" }}>Sign In</Link>
        </p>
      </div>
    </div>
  );
}
