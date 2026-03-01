import { useEffect, useState, useCallback } from "react";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import api from "../api/client";

function StageModal({ stage, onClose, onSave }) {
  const [form, setForm] = useState(
    stage
      ? { name: stage.name, color: stage.color || "#6366f1", sort_order: stage.sort_order, is_conversion: stage.is_conversion, is_loss: stage.is_loss || false, is_active: stage.is_active }
      : { name: "", color: "#6366f1", sort_order: 0, is_conversion: false, is_loss: false, is_active: true }
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (stage) {
        await api.put(`/stages/${stage.id}`, form);
      } else {
        await api.post("/stages", form);
      }
      onSave();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to save");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h3>{stage ? "Edit Stage" : "New Stage"}</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Stage Name</label>
            <input className="form-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="e.g. Site Survey" />
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Color</label>
              <div className="color-input-wrapper">
                <div className="color-preview" style={{ background: form.color }} />
                <input type="color" className="form-input color-input" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} style={{ padding: 4, height: 40 }} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Sort Order</label>
              <input type="number" className="form-input" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: parseInt(e.target.value) })} min={0} />
            </div>
          </div>
          <label className="toggle">
            <input type="checkbox" checked={form.is_conversion} onChange={(e) => setForm({ ...form, is_conversion: e.target.checked, is_loss: false })} />
            <span>Conversion Stage (used for commission)</span>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={form.is_loss || false} onChange={(e) => setForm({ ...form, is_loss: e.target.checked, is_conversion: false })} />
            <span>Loss Stage (marks lead as lost — requires a reason)</span>
          </label>
          {stage && (
            <label className="toggle">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              <span>Active Stage</span>
            </label>
          )}
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Saving..." : stage ? "Update" : "Create"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function StagesPage() {
  const [stages, setStages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [reordering, setReordering] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);

  const fetchStages = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get("/stages");
      setStages(r.data.stages);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStages(); }, [fetchStages]);

  // Background silent refresh every 60 s
  useAutoRefresh(fetchStages, 60_000);

  const handleDelete = async (id) => {
    try {
      await api.delete(`/stages/${id}`);
      setDeleteId(null);
      fetchStages();
    } catch (err) {
      alert(err.response?.data?.error || "Delete failed");
    }
  };

  const handleDragStart = (i) => setDragIndex(i);

  const handleDrop = async (dropIndex) => {
    if (dragIndex === null || dragIndex === dropIndex) return;
    const reordered = [...stages];
    const [moved] = reordered.splice(dragIndex, 1);
    reordered.splice(dropIndex, 0, moved);
    const withOrder = reordered.map((s, i) => ({ ...s, sort_order: i + 1 }));
    setStages(withOrder);
    setDragIndex(null);
    try {
      await api.put("/stages/reorder", { order: withOrder.map((s) => ({ id: s.id, sort_order: s.sort_order })) });
      fetchStages();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <>
      <div className="page-header">
        <h1>Lead Stages</h1>
        <p>Configure your lead pipeline stages. Drag to reorder.</p>
      </div>
      <div className="page-content">
        <div className="actions-bar">
          <div />
          <button className="btn btn-primary" onClick={() => setModal("new")}>+ Add Stage</button>
        </div>

        <div className="card" style={{ padding: 0 }}>
          {loading ? (
            <div className="loading-screen" style={{ minHeight: 200 }}><div className="spinner" /></div>
          ) : stages.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">◐</div>
              <h3>No stages yet</h3>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 40 }}></th>
                    <th>Order</th>
                    <th>Name</th>
                    <th>Color</th>
                    <th>Conversion</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {stages.map((s, i) => (
                    <tr
                      key={s.id}
                      draggable
                      onDragStart={() => handleDragStart(i)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDrop(i)}
                      style={{ cursor: "grab", opacity: dragIndex === i ? 0.5 : 1 }}
                    >
                      <td>
                        <span className="drag-handle">⋮⋮</span>
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>{s.sort_order}</td>
                      <td className="lead-name">{s.name}</td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{ width: 20, height: 20, borderRadius: 4, background: s.color }} />
                          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--text-muted)" }}>{s.color}</span>
                        </div>
                      </td>
                      <td>
                        {s.is_conversion ? (
                          <span className="badge" style={{ background: "rgba(16,185,129,0.15)", color: "var(--green)" }}>✓ Conversion</span>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </td>
                      <td>
                        <span className="badge" style={{
                          background: s.is_active ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)",
                          color: s.is_active ? "var(--green)" : "var(--red)",
                        }}>
                          {s.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => setModal(s)}>Edit</button>
                          <button className="btn btn-danger btn-sm" onClick={() => setDeleteId(s.id)}>Del</button>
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
          <StageModal
            stage={modal === "new" ? null : modal}
            onClose={() => setModal(null)}
            onSave={fetchStages}
          />
        )}

        {deleteId && (
          <div className="modal-overlay" onClick={() => setDeleteId(null)}>
            <div className="modal" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3>Delete Stage</h3>
                <button className="modal-close" onClick={() => setDeleteId(null)}>✕</button>
              </div>
              <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>
                Leads in this stage will have their stage cleared.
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
