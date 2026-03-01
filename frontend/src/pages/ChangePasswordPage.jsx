import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/client";

export default function ChangePasswordPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ current: "", new_: "", confirm: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const isExpired   = user?.password_expired;
  const isFirstTime = user?.must_change_password && !user?.self_signup && !isExpired;

  const title    = isExpired   ? "Password Expired"
                 : isFirstTime ? "Set Your Password"
                 : "Change Password";
  const subtitle = isExpired   ? "Your password has been expired by an admin. Please set a new one to continue."
                 : isFirstTime ? "Your account was created by an admin. Set your own password before continuing."
                 : "Choose a new password for your account.";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.new_ !== form.confirm) { setError("Passwords don't match"); return; }
    if (form.new_.length < 8) { setError("Minimum 8 characters"); return; }
    setLoading(true);
    try {
      await api.post("/settings/change-password", { current_password: form.current, new_password: form.new_ });
      await api.put("/settings/clear-password-flag");
      await refreshUser();
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.error || "Failed to change password");
    } finally { setLoading(false); }
  };

  return (
    <div className="login-page">
      <div className="login-box">
        <div className="login-logo">
          <h1>{title}</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginTop: 6, lineHeight: 1.5 }}>{subtitle}</p>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label className="form-label">Current Password</label>
            <input type="password" className="form-input" value={form.current}
              onChange={e => setForm({ ...form, current: e.target.value })} placeholder="••••••••" required />
          </div>
          <div className="form-group">
            <label className="form-label">New Password</label>
            <input type="password" className="form-input" value={form.new_}
              onChange={e => setForm({ ...form, new_: e.target.value })} placeholder="Min 8 characters" required />
          </div>
          <div className="form-group">
            <label className="form-label">Confirm New Password</label>
            <input type="password" className="form-input" value={form.confirm}
              onChange={e => setForm({ ...form, confirm: e.target.value })} placeholder="••••••••" required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}
            style={{ width: "100%", justifyContent: "center", marginTop: 8 }}>
            {loading ? "Updating…" : "Set New Password"}
          </button>
        </form>
      </div>
    </div>
  );
}
