import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/client";

const fmtMoney = (n) => `KES ${Math.round(parseFloat(n || 0)).toLocaleString("en-KE")}`;

export default function LeadDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [lead, setLead] = useState(null);
  const [activity, setActivity] = useState([]);
  const [stages, setStages] = useState([]);
  const [packages, setPackages] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState(null);
  const [statusNote, setStatusNote] = useState("");

  const isAdmin = ["admin","superadmin"].includes(user?.role);

  const fetchLead = async () => {
    setLoading(true);
    try {
      const [lRes, sRes, pRes] = await Promise.all([
        api.get(`/leads/${id}`),
        api.get("/stages"),
        api.get("/packages"),
      ]);
      setLead(lRes.data.lead);
      setActivity(lRes.data.activity);
      setStages(sRes.data.stages);
      setPackages(pRes.data.packages);
      setForm({
        full_name: lRes.data.lead.full_name,
        primary_phone: lRes.data.lead.primary_phone,
        alternate_phone: lRes.data.lead.alternate_phone || "",
        location_description: lRes.data.lead.location_description || "",
        notes: lRes.data.lead.notes || "",
        loss_reason: lRes.data.lead.loss_reason || "",
        package_id: lRes.data.lead.package_id || "",
        status_id: lRes.data.lead.status_id || "",
        agent_id: lRes.data.lead.agent_id || "",
      });
      if (isAdmin) {
        const aRes = await api.get("/users/agents");
        setAgents(aRes.data.agents);
      }
    } catch (err) {
      setError("Failed to load lead");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchLead(); }, [id]);

  const handleSave = async (e) => {
    e.preventDefault();
    setError(""); setSuccess(""); setSaving(true);
    try {
      const payload = { ...form, note: statusNote, loss_reason: form.loss_reason };
      if (!payload.package_id) delete payload.package_id;
      if (!payload.status_id) delete payload.status_id;
      if (!payload.agent_id) delete payload.agent_id;
      await api.put(`/leads/${id}`, payload);
      setSuccess("Lead updated successfully");
      setStatusNote("");
      fetchLead();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="loading-screen"><div className="spinner" /></div>;
  if (!lead || !form) return <div className="page-header"><h1>Lead not found</h1></div>;

  const availableStages = stages.filter((s) => s.is_active && (isAdmin || !s.is_conversion));

  return (
    <>
      <div className="page-header">
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate(-1)}>← Back</button>
          <div>
            <h1>{lead.full_name}</h1>
            <p>Lead #{lead.id} · Created {new Date(lead.created_at).toLocaleDateString()}</p>
          </div>
        </div>
      </div>

      <div className="page-content">
        {/* mobile-stack makes this single column on mobile */}
        <div className="grid-2 mobile-stack" style={{ gap: 20, alignItems: "start" }}>

          {/* Left: form */}
          <div>
            {error && <div className="alert alert-error">{error}</div>}
            {success && <div className="alert alert-success">{success}</div>}
            <form onSubmit={handleSave}>
              <div className="card">
                <div className="card-title">Lead Information</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div className="form-group">
                    <label className="form-label">Full Name</label>
                    <input className="form-input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Optional" />
                  </div>
                  {/* grid-2 inside modal collapses to 1 col on mobile via CSS */}
                  <div className="grid-2">
                    <div className="form-group">
                      <label className="form-label">Primary Phone</label>
                      <input className="form-input" value={form.primary_phone} onChange={(e) => setForm({ ...form, primary_phone: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Alternate Phone</label>
                      <input className="form-input" value={form.alternate_phone} onChange={(e) => setForm({ ...form, alternate_phone: e.target.value })} />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Location</label>
                    <textarea className="form-textarea" value={form.location_description} onChange={(e) => setForm({ ...form, location_description: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Notes</label>
                    <textarea className="form-textarea" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Extra information about this lead..." rows={3} />
                  </div>
                  {lead.is_loss && (
                    <div className="form-group">
                      <label className="form-label" style={{ color: "var(--red)" }}>Loss Reason</label>
                      <textarea className="form-textarea" value={form.loss_reason} onChange={(e) => setForm({ ...form, loss_reason: e.target.value })} placeholder="Why was this lead lost?" rows={2} style={{ borderColor: "rgba(239,68,68,0.4)" }} />
                    </div>
                  )}
                  <div className="grid-2">
                    <div className="form-group">
                      <label className="form-label">Package</label>
                      <select className="form-select" value={form.package_id} onChange={(e) => setForm({ ...form, package_id: e.target.value })}>
                        <option value="">-- Package --</option>
                        {packages.map((p) => (
                          <option key={p.id} value={p.id}>{p.name} (KES {Math.round(p.price).toLocaleString("en-KE")})</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">
                        Stage {!isAdmin && <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>(admin converts)</span>}
                      </label>
                      <select className="form-select" value={form.status_id} onChange={(e) => setForm({ ...form, status_id: e.target.value })}>
                        <option value="">-- Stage --</option>
                        {availableStages.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {isAdmin && (
                    <div className="form-group">
                      <label className="form-label">Assigned Agent</label>
                      <select className="form-select" value={form.agent_id} onChange={(e) => setForm({ ...form, agent_id: e.target.value })}>
                        <option value="">-- Agent --</option>
                        {agents.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="form-group">
                    <label className="form-label">Status Change Note</label>
                    <input className="form-input" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} placeholder="Optional note for this update..." />
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? "Saving..." : "Save Changes"}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>Cancel</button>
              </div>
            </form>
          </div>

          {/* Right: commission + activity */}
          <div>
            {lead.is_conversion && lead.package_name && (
              <div className="card" style={{ marginBottom: 16, borderColor: "rgba(16,185,129,0.4)", background: "rgba(16,185,129,0.05)" }}>
                <div className="card-title" style={{ color: "var(--green)" }}>Conversion — Commission</div>
                <div style={{ fontSize: "1.5rem", fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--green)" }}>
                  {fmtMoney(lead.commission_amount)}
                </div>
                <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: 4 }}>{lead.package_name}</div>
              </div>
            )}
            <div className="card">
              <div className="card-title">Activity Log</div>
              {activity.length === 0 ? (
                <div style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>No activity yet</div>
              ) : (
                <div className="activity-timeline">
                  {activity.map((item) => (
                    <div key={item.id} className="activity-item">
                      <div className="activity-dot" />
                      <div className="activity-content">
                        <div className="activity-title">
                          {item.old_status_name ? (
                            <span>
                              <span style={{ color: "var(--text-muted)" }}>{item.old_status_name}</span>
                              {" → "}
                              <span style={{ color: "var(--accent)" }}>{item.new_status_name || "—"}</span>
                            </span>
                          ) : (
                            <span style={{ color: "var(--green)" }}>Lead created</span>
                          )}
                          {item.note && (
                            <div style={{ color: "var(--text-muted)", fontSize: "0.8rem", marginTop: 2 }}>"{item.note}"</div>
                          )}
                        </div>
                        <div className="activity-time">
                          {item.user_name} · {new Date(item.created_at).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </>
  );
}
