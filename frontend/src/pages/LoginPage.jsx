import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/client";
import { applySettings, getLogoForTheme } from "../lib/applySettings";

export default function LoginPage() {
  const [branding, setBranding] = useState({ site_name: "Airfaiba Sales CRM", logo_url: "" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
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
    setError(""); setLoading(true);
    try {
      await login(email, password);
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.error || "Login failed");
    } finally { setLoading(false); }
  };

  return (
    <div className="login-page">
      <div className="login-box">
        <div className="login-logo">
          {branding.logo_url
            ? <img src={branding.logo_url} alt={branding.site_name} style={{ maxHeight: 64, maxWidth: 220, objectFit: "contain", marginBottom: 8 }} />
            : <h1>{branding.site_name}</h1>
          }
          <p>Sales Lead Management</p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label className="form-label">Email</label>
            <input type="email" className="form-input" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" required autoFocus />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input type="password" className="form-input" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: "100%", justifyContent: "center", marginTop: 8 }}>
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 6, alignItems: "center" }}>
          <Link to="/signup" style={{ fontSize: "0.85rem", color: "var(--accent)", textDecoration: "none", fontWeight: 500 }}>
            Agent sign up →
          </Link>
          <Link to="/setup" style={{ fontSize: "0.78rem", color: "var(--text-muted)", textDecoration: "none" }}>
            Create first admin
          </Link>
        </div>
      </div>
    </div>
  );
}
