import { useEffect, useState, useCallback } from "react";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import api from "../api/client";

function PackageModal({ pkg, onClose, onSave }) {
  const [form, setForm] = useState(
    pkg
      ? { name: pkg.name, price: pkg.price, commission_amount: pkg.commission_amount, is_active: pkg.is_active }
      : { name: "", price: "", commission_amount: "", is_active: true }
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload = { ...form, price: parseFloat(form.price), commission_amount: parseFloat(form.commission_amount) };
      if (pkg) {
        await api.put(`/packages/${pkg.id}`, payload);
      } else {
        await api.post("/packages", payload);
      }
      onSave();
      onClose();
    } catch (err) {
      setError(err.response?.data?.errors?.[0]?.msg || err.response?.data?.error || "Failed to save");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h3>{pkg ? "Edit Package" : "New Package"}</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Package Name</label>
            <input className="form-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="e.g. Premium 100Mbps" />
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Price (KES)</label>
              <input type="number" className="form-input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required min={0} step={0.01} placeholder="0.00" />
            </div>
            <div className="form-group">
              <label className="form-label">Commission (KES)</label>
              <input type="number" className="form-input" value={form.commission_amount} onChange={(e) => setForm({ ...form, commission_amount: e.target.value })} required min={0} step={0.01} placeholder="0.00" />
            </div>
          </div>
          {pkg && (
            <label className="toggle">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              <span>Active Package</span>
            </label>
          )}
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Saving..." : pkg ? "Update" : "Create"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function PackagesPage() {
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [deleteId, setDeleteId] = useState(null);

  const fetchPackages = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get("/packages");
      setPackages(r.data.packages);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchPackages(); }, [fetchPackages]);

  // Background silent refresh every 60 s
  useAutoRefresh(fetchPackages, 60_000);

  const handleDelete = async (id) => {
    try {
      await api.delete(`/packages/${id}`);
      setDeleteId(null);
      fetchPackages();
    } catch (err) {
      alert(err.response?.data?.error || "Delete failed");
    }
  };

  const fmtMoney = (n) => `KES ${parseFloat(n || 0).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;

  return (
    <>
      <div className="page-header">
        <h1>Packages</h1>
        <p>Manage Airfaiba service packages and commission rates</p>
      </div>
      <div className="page-content">
        <div className="actions-bar">
          <div />
          <button className="btn btn-primary" onClick={() => setModal("new")}>+ Add Package</button>
        </div>

        <div className="card" style={{ padding: 0 }}>
          {loading ? (
            <div className="loading-screen" style={{ minHeight: 200 }}><div className="spinner" /></div>
          ) : packages.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">◑</div>
              <h3>No packages yet</h3>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Package Name</th>
                    <th>Price</th>
                    <th>Commission</th>
                    <th>Commission %</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {packages.map((p) => (
                    <tr key={p.id}>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--text-muted)" }}>#{p.id}</td>
                      <td className="lead-name">{p.name}</td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>{fmtMoney(p.price)}</td>
                      <td style={{ fontFamily: "var(--font-mono)", color: "var(--green)" }}>{fmtMoney(p.commission_amount)}</td>
                      <td style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                        {p.price > 0 ? ((p.commission_amount / p.price) * 100).toFixed(1) : 0}%
                      </td>
                      <td>
                        <span className="badge" style={{
                          background: p.is_active ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)",
                          color: p.is_active ? "var(--green)" : "var(--red)",
                        }}>
                          {p.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => setModal(p)}>Edit</button>
                          <button className="btn btn-danger btn-sm" onClick={() => setDeleteId(p.id)}>Del</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {modal && (
          <PackageModal
            pkg={modal === "new" ? null : modal}
            onClose={() => setModal(null)}
            onSave={fetchPackages}
          />
        )}

        {deleteId && (
          <div className="modal-overlay" onClick={() => setDeleteId(null)}>
            <div className="modal" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3>Delete Package</h3>
                <button className="modal-close" onClick={() => setDeleteId(null)}>✕</button>
              </div>
              <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>
                Leads using this package will have their package cleared.
              </p>
              <div className="modal-actions">
                <button className="btn btn-secondary" onClick={() => setDeleteId(null)}>Cancel</button>
                <button className="btn btn-danger" onClick={() => handleDelete(deleteId)}>Delete</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
