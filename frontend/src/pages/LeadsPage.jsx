/**
 * LeadsPage.jsx
 *
 * Displays all leads with:
 * - Background auto-refresh every 30 seconds (paused when any modal is open)
 * - Proper Lost status display: "Lost: <reason>"
 * - Working Lost button with required reason dialog
 * - Export to CSV and XLSX
 */
import { useEffect, useState, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import { copyToClipboard } from "../lib/clipboard";
import api from "../api/client";

/** How often to silently refresh lead data in the background (ms) */
const REFRESH_INTERVAL = 30_000;

/* ════════════════════════════════════════════════════════════════════
   EXPORT HELPERS
   Pure-JS CSV and XLSX generation — no external dependencies needed.
   XLSX is built manually as XML (Office Open XML SpreadsheetML).
═══════════════════════════════════════════════════════════════════════ */

/** Escape a value for CSV: wrap in quotes if it contains comma/newline/quote */
function csvEscape(val) {
  const s = val == null ? "" : String(val);
  if (s.includes(",") || s.includes("\n") || s.includes('"')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * exportCSV — downloads all leads as a plain-text CSV file.
 * @param {Array} leads — lead rows from the API
 */
function exportCSV(leads) {
  const headers = [
    "ID", "Full Name", "Primary Phone", "Alternate Phone",
    "Location", "Package", "Stage", "Status",
    "Agent", "Loss Reason", "Notes", "Created At",
  ];

  const rows = leads.map(l => [
    l.id,
    l.full_name || "",
    l.primary_phone || "",
    l.alternate_phone || "",
    l.location_description || "",
    l.package_name || "",
    l.status_name || "",
    l.is_conversion ? "Converted" : l.is_loss ? `Lost: ${l.loss_reason || ""}` : "Active",
    l.agent_name || "",
    l.loss_reason || "",
    (l.notes || "").replace(/\n/g, " "),
    new Date(l.created_at).toLocaleString("en-KE"),
  ]);

  const csv = [headers, ...rows]
    .map(row => row.map(csvEscape).join(","))
    .join("\r\n");

  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement("a"), { href: url, download: `leads-export-${todayStr()}.csv` });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
}

/** Return YYYY-MM-DD string for today (used in filenames) */
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * exportXLSX — generates a minimal XLSX (Office Open XML) file
 * and downloads it. No third-party library required.
 * @param {Array} leads — lead rows from the API
 */
function exportXLSX(leads) {
  // Column definitions
  const columns = [
    { header: "ID",            key: l => l.id },
    { header: "Full Name",     key: l => l.full_name || "" },
    { header: "Primary Phone", key: l => l.primary_phone || "" },
    { header: "Alt Phone",     key: l => l.alternate_phone || "" },
    { header: "Location",      key: l => l.location_description || "" },
    { header: "Package",       key: l => l.package_name || "" },
    { header: "Stage",         key: l => l.status_name || "" },
    { header: "Status",        key: l => l.is_conversion ? "Converted" : l.is_loss ? `Lost: ${l.loss_reason || ""}` : "Active" },
    { header: "Agent",         key: l => l.agent_name || "" },
    { header: "Loss Reason",   key: l => l.loss_reason || "" },
    { header: "Notes",         key: l => (l.notes || "").replace(/\n/g, " ") },
    { header: "Created At",    key: l => new Date(l.created_at).toLocaleString("en-KE") },
  ];

  /* Build SpreadsheetML XML for the worksheet */
  const esc = (s) => String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const cell = (col, row, value) => {
    const addr = `${String.fromCharCode(64 + col)}${row}`;
    const v    = esc(value);
    return `<c r="${addr}" t="inlineStr"><is><t>${v}</t></is></c>`;
  };

  let rows = "";

  // Header row (row 1)
  rows += `<row r="1">${columns.map((c, ci) => cell(ci + 1, 1, c.header)).join("")}</row>`;

  // Data rows
  leads.forEach((lead, ri) => {
    const rowNum = ri + 2;
    rows += `<row r="${rowNum}">${
      columns.map((c, ci) => cell(ci + 1, rowNum, c.key(lead))).join("")
    }</row>`;
  });

  const wsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rows}</sheetData>
</worksheet>`;

  const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const topRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  /* Pack into a ZIP (XLSX is just a ZIP). Use a simple manual ZIP builder. */
  const files = [
    { name: "[Content_Types].xml",              data: contentTypes },
    { name: "_rels/.rels",                      data: topRels },
    { name: "xl/workbook.xml",                  data: wbXml },
    { name: "xl/_rels/workbook.xml.rels",       data: relsXml },
    { name: "xl/worksheets/sheet1.xml",         data: wsXml },
  ];

  const zip = buildZip(files);
  const blob = new Blob([zip], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement("a"), { href: url, download: `leads-export-${todayStr()}.xlsx` });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
}

/* ── Minimal ZIP builder (no external library required) ─────────────── */
function buildZip(files) {
  const enc      = new TextEncoder();
  const parts    = [];
  const central  = [];
  let   offset   = 0;

  const crc32 = (bytes) => {
    let crc = -1;
    for (const b of bytes) {
      crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ b) & 0xff];
    }
    return (crc ^ -1) >>> 0;
  };

  /* Initialise CRC table */
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[n] = c;
  }

  const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
  const u16 = (n) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n, true); return b; };

  for (const { name, data } of files) {
    const nameBytes = enc.encode(name);
    const body      = enc.encode(data);
    const crc       = crc32(body);
    const local     = new Uint8Array([
      0x50,0x4b,0x03,0x04,           // local file sig
      20,0,                          // version needed
      0,0,                           // flags
      0,0,                           // compression (store)
      0,0,0,0,                       // mod time/date
      ...u32(crc),
      ...u32(body.length),
      ...u32(body.length),
      ...u16(nameBytes.length),
      0,0,                           // extra len
      ...nameBytes,
    ]);

    parts.push(local, body);

    central.push(new Uint8Array([
      0x50,0x4b,0x01,0x02,           // central dir sig
      20,0,20,0,                     // version made by, needed
      0,0,0,0,                       // flags, compression
      0,0,0,0,                       // mod time/date
      ...u32(crc),
      ...u32(body.length),
      ...u32(body.length),
      ...u16(nameBytes.length),
      0,0,0,0,0,0,                   // extra, comment, disk start, int/ext attr
      ...u32(0),
      ...u32(offset),
      ...nameBytes,
    ]));

    offset += local.length + body.length;
  }

  /* Concatenate everything */
  const centralData   = concat(central);
  const endOfCentral  = new Uint8Array([
    0x50,0x4b,0x05,0x06,   // EOCD sig
    0,0,0,0,               // disk numbers
    ...u16(files.length),
    ...u16(files.length),
    ...u32(centralData.length),
    ...u32(offset),
    0,0,                   // comment len
  ]);

  return concat([...parts, centralData, endOfCentral]);
}

function concat(arrays) {
  const total  = arrays.reduce((n, a) => n + a.length, 0);
  const result = new Uint8Array(total);
  let pos = 0;
  for (const a of arrays) { result.set(a, pos); pos += a.length; }
  return result;
}


/* ════════════════════════════════════════════════════════════════════
   MODAL COMPONENTS
═══════════════════════════════════════════════════════════════════════ */

/* ── Loss Reason Modal ───────────────────────────────────────────── */
function LossModal({ lead, lossStage, onClose, onSave }) {
  const [reason,  setReason]  = useState("");
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");

  const handleConfirm = async () => {
    if (!reason.trim()) {
      setError("Please enter a reason for marking this lead as lost.");
      return;
    }
    setLoading(true); setError("");
    try {
      await api.put(`/leads/${lead.id}`, {
        full_name:            lead.full_name,
        primary_phone:        lead.primary_phone,
        alternate_phone:      lead.alternate_phone,
        location_description: lead.location_description,
        notes:                lead.notes,
        package_id:           lead.package_id,
        status_id:            lossStage.id,
        loss_reason:          reason.trim(),
        // Activity log note includes the reason so it appears in history
        note: `Marked as lost — Reason: ${reason.trim()}`,
      });
      onSave();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to mark as lost");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Mark Lead as Lost</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <p style={{ color: "var(--text-muted)", marginBottom: 14, fontSize: "0.875rem" }}>
          You're marking{" "}
          <strong style={{ color: "var(--text)" }}>{lead.full_name || `Lead #${lead.id}`}</strong>{" "}
          as lost. The status will change to{" "}
          <em style={{ color: "var(--red)" }}>Lost: &lt;your reason&gt;</em>.
        </p>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="form-group">
          <label className="form-label">
            Reason for Loss <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <textarea
            className="form-textarea"
            rows={3}
            placeholder="e.g. Price too high · Went with competitor · No response after 5 attempts…"
            value={reason}
            onChange={e => setReason(e.target.value)}
            autoFocus
            style={{ borderColor: error && !reason.trim() ? "rgba(239,68,68,0.5)" : undefined }}
          />
          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: 4 }}>
            This reason will be stored and shown on the lead as "Lost: {reason || "…"}"
          </div>
        </div>
        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-danger" onClick={handleConfirm} disabled={loading}>
            {loading ? "Saving…" : "✗ Confirm Lost"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Pending Transfer Code Modal ─────────────────────────────────── */
function PendingTransferModal({ transfer, lead, isAdmin, currentUserId, onClose, onCancelled }) {
  const [code,       setCode]       = useState(null);
  const [loading,    setLoading]    = useState(true);
  const [cancelling, setCancelling] = useState(false);

  const canCancel = isAdmin || transfer.from_agent_id === currentUserId;

  useEffect(() => {
    api.get(`/transfers/${transfer.transfer_id}/code`)
      .then(r => setCode(r.data.code))
      .catch(() => setCode("ERROR"))
      .finally(() => setLoading(false));
  }, [transfer.transfer_id]);

  const handleCancel = async () => {
    if (!confirm("Cancel this transfer?")) return;
    setCancelling(true);
    try {
      await api.delete(`/transfers/${transfer.transfer_id}`);
      onCancelled();
      onClose();
    } catch (err) {
      alert(err.response?.data?.error || "Failed to cancel");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Transfer Pending</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: 16 }}>
          <strong style={{ color: "var(--text)" }}>{lead.full_name || `Lead #${lead.id}`}</strong>{" "}
          has an active transfer. Share this code with the receiving agent.
        </p>
        {loading ? (
          <div style={{ textAlign: "center", padding: "20px 0" }}><div className="spinner" /></div>
        ) : (
          <div style={{ textAlign: "center" }}>
            <div style={{
              fontFamily: "var(--font-mono)", fontSize: "2.8rem", fontWeight: 900,
              color: "var(--accent)", letterSpacing: 10, padding: "20px 0 14px",
              background: "var(--bg)", borderRadius: 12, border: "2px solid var(--accent)", marginBottom: 12,
            }}>{code}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: 16 }}>
              Expires: {new Date(transfer.expires_at).toLocaleString()}
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => copyToClipboard(code)}>
              📋 Copy Code
            </button>
          </div>
        )}
        <div className="modal-actions" style={{ marginTop: 20 }}>
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
          {canCancel && (
            <button className="btn btn-danger" onClick={handleCancel} disabled={cancelling}>
              {cancelling ? "Cancelling…" : "✗ Cancel Transfer"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Accept Transfer Modal ───────────────────────────────────────── */
function AcceptTransferModal({ onClose, onSave }) {
  const [code,    setCode]    = useState("");
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");
  const [success, setSuccess] = useState("");

  const handle = async () => {
    setLoading(true); setError("");
    try {
      const r = await api.post("/transfers/accept", { code: code.trim().toUpperCase() });
      setSuccess(`Lead "${r.data.lead_name || `#${r.data.lead_id}`}" is now yours!`);
      onSave();
    } catch (err) {
      setError(err.response?.data?.error || "Invalid or expired code");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 380 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Accept Lead Transfer</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        {success ? (
          <div style={{ textAlign: "center", padding: "16px 0" }}>
            <div style={{ fontSize: "2rem", marginBottom: 8 }}>✅</div>
            <p style={{ color: "var(--green)", fontWeight: 600 }}>{success}</p>
            <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: 14 }}>
              Enter the 6-character code shared with you by another agent.
            </p>
            {error && <div className="alert alert-error">{error}</div>}
            <div className="form-group">
              <input
                className="form-input"
                value={code}
                onChange={e => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. A3F7C2"
                style={{ fontFamily: "var(--font-mono)", fontSize: "1.4rem", letterSpacing: 6, textAlign: "center" }}
                maxLength={6}
                autoFocus
              />
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
              <button className="btn btn-primary" onClick={handle} disabled={loading || code.length < 6}>
                {loading ? "Checking…" : "Accept Transfer"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Initiate Transfer Modal ─────────────────────────────────────── */
function InitiateTransferModal({ lead, onClose, onSave }) {
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");
  const [code,    setCode]    = useState(null);

  const initiate = async () => {
    setLoading(true); setError("");
    try {
      const r = await api.post("/transfers/initiate", { lead_id: lead.id });
      setCode(r.data.code);
      onSave();
    } catch (err) {
      setError(err.response?.data?.error || "Failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Transfer Lead</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        {code ? (
          <div style={{ textAlign: "center" }}>
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: 16 }}>
              Share this code with the receiving agent. It expires in 24 hours.
            </p>
            <div style={{
              fontFamily: "var(--font-mono)", fontSize: "2.8rem", fontWeight: 900,
              color: "var(--accent)", letterSpacing: 10, padding: "20px 0 14px",
              background: "var(--bg)", borderRadius: 12, border: "2px solid var(--accent)", marginBottom: 12,
            }}>{code}</div>
            <button className="btn btn-secondary btn-sm" onClick={() => copyToClipboard(code)}>
              📋 Copy Code
            </button>
            <div style={{ marginTop: 16 }}>
              <button className="btn btn-primary" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : (
          <>
            {error && <div className="alert alert-error">{error}</div>}
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: 20 }}>
              Transfer{" "}
              <strong style={{ color: "var(--text)" }}>{lead.full_name || `Lead #${lead.id}`}</strong>{" "}
              to another agent? A 6-character code will be generated.
            </p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
              <button className="btn btn-primary" onClick={initiate} disabled={loading}>
                {loading ? "Generating…" : "Generate Transfer Code"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Lead Create / Edit Modal ────────────────────────────────────── */
function LeadModal({ lead, stages, packages, agents, isAdmin, onClose, onSave }) {
  const { user } = useAuth();
  const [form, setForm] = useState(lead ? {
    full_name:            lead.full_name || "",
    primary_phone:        lead.primary_phone || "",
    alternate_phone:      lead.alternate_phone || "",
    location_description: lead.location_description || "",
    notes:                lead.notes || "",
    package_id:           lead.package_id || "",
    status_id:            lead.status_id || "",
    agent_id:             lead.agent_id || "",
  } : {
    full_name: "", primary_phone: "", alternate_phone: "",
    location_description: "", notes: "", package_id: "",
    status_id: "", agent_id: isAdmin ? "" : user.id,
  });
  const [lossReason, setLossReason] = useState(lead?.loss_reason || "");
  const [error,   setError]   = useState("");
  const [loading, setLoading] = useState(false);

  const selectedStage  = stages.find(s => String(s.id) === String(form.status_id));
  const isMarkingLoss  = selectedStage?.is_loss && String(form.status_id) !== String(lead?.status_id);
  const availableStages = stages.filter(s =>
    s.is_active && (isAdmin || (!s.is_conversion && !s.is_loss))
  );

  const handleSubmit = async (e) => {
    e.preventDefault(); setError(""); setLoading(true);
    try {
      if (isMarkingLoss && !lossReason.trim()) {
        setError("A reason is required when marking a lead as lost.");
        setLoading(false);
        return;
      }
      const payload = { ...form };
      if (!payload.package_id) delete payload.package_id;
      if (!payload.status_id)  delete payload.status_id;
      if (!payload.agent_id)   delete payload.agent_id;
      if (isMarkingLoss) {
        payload.loss_reason = lossReason.trim();
        payload.note = `Marked as lost — Reason: ${lossReason.trim()}`;
      }
      if (lead) await api.put(`/leads/${lead.id}`, payload);
      else      await api.post("/leads", payload);
      onSave(); onClose();
    } catch (err) {
      setError(err.response?.data?.error || "Failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>{lead ? "Edit Lead" : "New Lead"}</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input className="form-input" value={form.full_name} onChange={e => setForm({...form, full_name: e.target.value})} placeholder="Jane Doe" />
            </div>
            <div className="form-group">
              <label className="form-label">Primary Phone</label>
              <input className="form-input" value={form.primary_phone} onChange={e => setForm({...form, primary_phone: e.target.value})} placeholder="+254…" />
            </div>
            <div className="form-group">
              <label className="form-label">Alternate Phone</label>
              <input className="form-input" value={form.alternate_phone} onChange={e => setForm({...form, alternate_phone: e.target.value})} placeholder="Optional" />
            </div>
            <div className="form-group">
              <label className="form-label">Package</label>
              <select className="form-select" value={form.package_id} onChange={e => setForm({...form, package_id: e.target.value})}>
                <option value="">— Select Package —</option>
                {packages.map(p => <option key={p.id} value={p.id}>{p.name} (KES {Math.round(p.price).toLocaleString("en-KE")})</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Stage</label>
              <select className="form-select" value={form.status_id} onChange={e => setForm({...form, status_id: e.target.value})}>
                <option value="">— Select Stage —</option>
                {availableStages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            {isAdmin && (
              <div className="form-group">
                <label className="form-label">Assign Agent</label>
                <select className="form-select" value={form.agent_id} onChange={e => setForm({...form, agent_id: e.target.value})}>
                  <option value="">— Assign to Agent —</option>
                  {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                </select>
              </div>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Location</label>
            <textarea className="form-textarea" value={form.location_description} onChange={e => setForm({...form, location_description: e.target.value})} placeholder="Street, estate, landmarks…" />
          </div>
          <div className="form-group">
            <label className="form-label">Notes</label>
            <textarea className="form-textarea" value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={3} placeholder="Any extra information…" />
          </div>
          {/* Inline loss reason when changing stage to a loss stage */}
          {isMarkingLoss && (
            <div className="form-group">
              <label className="form-label" style={{ color: "var(--red)" }}>Reason for Loss *</label>
              <textarea className="form-textarea" rows={2} value={lossReason}
                onChange={e => setLossReason(e.target.value)}
                placeholder="Required: explain why this lead is being marked lost…"
                style={{ borderColor: "rgba(239,68,68,0.4)" }}
              />
            </div>
          )}
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Saving…" : lead ? "Update Lead" : "Create Lead"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Convert Confirm Modal ───────────────────────────────────────── */
function ConvertModal({ lead, stages, onClose, onSave }) {
  const conversionStage = stages.find(s => s.is_conversion);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");

  const handleConvert = async () => {
    if (!conversionStage) return;
    setLoading(true); setError("");
    try {
      await api.put(`/leads/${lead.id}`, {
        full_name: lead.full_name, primary_phone: lead.primary_phone,
        alternate_phone: lead.alternate_phone,
        location_description: lead.location_description,
        notes: lead.notes, package_id: lead.package_id,
        status_id: conversionStage.id, note: "Converted",
      });
      onSave(); onClose();
    } catch (err) {
      setError(err.response?.data?.error || "Conversion failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Convert Lead</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        {!conversionStage
          ? <div className="alert alert-error">No conversion stage configured.</div>
          : (
            <p style={{ color: "var(--text-muted)", marginBottom: 8 }}>
              Convert{" "}
              <strong style={{ color: "var(--text)" }}>{lead.full_name || "this lead"}</strong>{" "}
              to{" "}
              <strong style={{ color: "var(--green)" }}>{conversionStage.name}</strong>?
            </p>
          )
        }
        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={handleConvert}
            disabled={loading || !conversionStage}
            style={{ background: "var(--green)", color: "#fff" }}>
            {loading ? "Converting…" : "✓ Confirm Convert"}
          </button>
        </div>
      </div>
    </div>
  );
}


/* ════════════════════════════════════════════════════════════════════
   MAIN PAGE
═══════════════════════════════════════════════════════════════════════ */
export default function LeadsPage() {
  const { user } = useAuth();
  const isAdmin  = ["admin", "superadmin"].includes(user?.role);

  /* ── Data state ── */
  const [leads,    setLeads]    = useState([]);
  const [stages,   setStages]   = useState([]);
  const [packages, setPackages] = useState([]);
  const [agents,   setAgents]   = useState([]);
  const [loading,  setLoading]  = useState(true);

  /* ── Filter state ── */
  const [search,      setSearch]      = useState("");
  const [filterStage, setFilterStage] = useState("");

  /* ── Modal state ── */
  const [editLead,       setEditLead]       = useState(null);  // null | "new" | lead
  const [convertLead,    setConvertLead]    = useState(null);
  const [lossLead,       setLossLead]       = useState(null);
  const [transferLead,   setTransferLead]   = useState(null);
  const [pendingTransfer,setPendingTransfer]= useState(null);
  const [acceptModal,    setAcceptModal]    = useState(false);
  const [deleteId,       setDeleteId]       = useState(null);

  /* Is any modal open? (pauses auto-refresh so it can't clear forms) */
  const anyModalOpen = !!(
    editLead || convertLead || lossLead ||
    transferLead || pendingTransfer || acceptModal || deleteId
  );

  /* Auto-open new lead modal when navigated from Dashboard (+New Lead button) */
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setEditLead("new");
      setSearchParams({}, { replace: true });
    }
  }, []); // eslint-disable-line

  /* Find the "Lost" stage once stages are loaded */
  const lossStage = stages.find(s => s.is_loss);

  /* ── Fetch all data ── */
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [lRes, sRes, pRes] = await Promise.all([
        api.get("/leads"), api.get("/stages"), api.get("/packages"),
      ]);
      setLeads(lRes.data.leads);
      setStages(sRes.data.stages);
      setPackages(pRes.data.packages);
      if (isAdmin) {
        const aRes = await api.get("/users/agents");
        setAgents(aRes.data.agents);
      }
    } catch (err) {
      console.error("[Leads] fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  /* Background auto-refresh — paused when a modal is open */
  useAutoRefresh(fetchAll, REFRESH_INTERVAL, !anyModalOpen);

  /* ── Helpers ── */
  const handleDelete = async (id) => {
    try {
      await api.delete(`/leads/${id}`);
      setDeleteId(null);
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.error || "Delete failed");
    }
  };

  /* Apply search + stage filter */
  const filtered = leads.filter(l => {
    const q = search.toLowerCase();
    const matchSearch = !q ||
      (l.full_name || "").toLowerCase().includes(q) ||
      (l.primary_phone || "").includes(q);
    const matchStage = !filterStage || String(l.status_id) === filterStage;
    return matchSearch && matchStage;
  });

  /** Return inline style for a stage badge based on the lead's stage colour */
  const stageStyle = (lead) => !lead.status_color ? {} : {
    background: lead.status_color + "22",
    color:      lead.status_color,
    border:     `1px solid ${lead.status_color}55`,
  };

  /**
   * Build the human-readable status label shown in the Status column.
   * Lost leads show "Lost: <reason>" as required.
   */
  const statusLabel = (lead) => {
    if (lead.is_loss) {
      return lead.loss_reason ? `Lost: ${lead.loss_reason}` : "Lost";
    }
    return lead.status_name || "—";
  };

  /* ── Render ── */
  return (
    <>
      {/* ── Page header ── */}
      <div className="page-header">
        <h1>Leads</h1>
        <p>{isAdmin ? "All leads across all agents" : "Your active leads"}</p>
      </div>

      <div className="page-content">
        {/* ── Toolbar: search, stage filter, export, new lead ── */}
        <div className="actions-bar">
          <div className="actions-bar-left">
            <input
              className="search-input"
              placeholder="Search name or phone…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <select
              className="form-select"
              value={filterStage}
              onChange={e => setFilterStage(e.target.value)}
              style={{ width: "auto" }}
            >
              <option value="">All Stages</option>
              {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {/* Export buttons */}
            <div style={{ display: "flex", gap: 4 }}>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => exportCSV(filtered)}
                title="Export visible leads as CSV"
              >
                ⬇ CSV
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => exportXLSX(filtered)}
                title="Export visible leads as Excel (.xlsx)"
              >
                ⬇ Excel
              </button>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => setAcceptModal(true)}>
              📥 Accept Transfer
            </button>
            <button className="btn btn-primary" onClick={() => setEditLead("new")}>
              + New Lead
            </button>
          </div>
        </div>

        {/* ── Lead table ── */}
        <div className="card" style={{ padding: 0 }}>
          {loading ? (
            <div className="loading-screen" style={{ minHeight: 200 }}>
              <div className="spinner" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">◉</div>
              <h3>No leads found</h3>
              <p>{isAdmin ? "Create the first lead" : "Add your first lead to get started"}</p>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Package</th>
                    {/* Status column shows "Lost: <reason>" for lost leads */}
                    <th>Status</th>
                    {isAdmin && <th>Agent</th>}
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(lead => {
                    const hasPending    = !!lead.pending_transfer;
                    const isMyTransfer  = hasPending && lead.pending_transfer.from_agent_id === user?.id;
                    const canCancelTx   = hasPending && (isAdmin || isMyTransfer);

                    return (
                      <tr key={lead.id}>
                        <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: "var(--text-muted)" }}>
                          #{lead.id}
                        </td>
                        <td>
                          <Link to={`/leads/${lead.id}`} style={{ textDecoration: "none", color: "var(--text)", fontWeight: 500 }}>
                            {lead.full_name || <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>Unnamed</span>}
                          </Link>
                          {lead.location_description && (
                            <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: 2 }}>
                              {lead.location_description.slice(0, 38)}
                              {lead.location_description.length > 38 ? "…" : ""}
                            </div>
                          )}
                        </td>
                        <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}>
                          {lead.primary_phone || "—"}
                        </td>
                        <td style={{ fontSize: "0.82rem" }}>
                          {lead.package_name || <span style={{ color: "var(--text-muted)" }}>—</span>}
                        </td>

                        {/* Status / stage column */}
                        <td>
                          {hasPending ? (
                            /* Pending transfer chip */
                            <button
                              onClick={() => setPendingTransfer({ transfer: lead.pending_transfer, lead })}
                              style={{
                                background: "rgba(245,158,11,0.15)", color: "#f59e0b",
                                border: "1px solid rgba(245,158,11,0.4)",
                                borderRadius: 20, padding: "3px 10px", fontSize: "0.72rem",
                                fontWeight: 600, cursor: "pointer",
                              }}
                            >
                              ↔ Pending Transfer
                            </button>
                          ) : lead.is_loss ? (
                            /* Lost: show "Lost: <reason>" */
                            <div>
                              <span className="badge" style={{ background: "rgba(239,68,68,0.1)", color: "var(--red)", border: "1px solid rgba(239,68,68,0.3)" }}>
                                ✗ {statusLabel(lead).length > 30 ? statusLabel(lead).slice(0, 30) + "…" : statusLabel(lead)}
                              </span>
                            </div>
                          ) : lead.status_name ? (
                            <span className="badge" style={stageStyle(lead)}>{lead.status_name}</span>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>—</span>
                          )}
                        </td>

                        {isAdmin && (
                          <td style={{ fontSize: "0.8rem" }}>
                            {lead.agent_name}
                            {!lead.agent_id && (
                              <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", display: "block" }}>
                                (deleted)
                              </span>
                            )}
                          </td>
                        )}

                        <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: "var(--text-muted)" }}>
                          {new Date(lead.created_at).toLocaleDateString()}
                        </td>

                        <td>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                            {/* Convert — admin only, active non-converted non-lost leads */}
                            {isAdmin && !lead.is_conversion && !lead.is_loss && !hasPending && (
                              <button
                                className="btn btn-sm"
                                style={{ background: "rgba(16,185,129,0.15)", color: "var(--green)", border: "1px solid rgba(16,185,129,0.3)" }}
                                onClick={() => setConvertLead(lead)}
                              >✓ Convert</button>
                            )}
                            {/* Lost — available to all users; opens reason dialog */}
                            {!lead.is_conversion && !lead.is_loss && !hasPending && (
                              <button
                                className="btn btn-sm"
                                style={{ background: "rgba(239,68,68,0.12)", color: "var(--red)", border: "1px solid rgba(239,68,68,0.3)" }}
                                onClick={() => {
                                  if (!lossStage) {
                                    alert("No 'Lost' stage is configured. Go to Stages and mark one stage as the loss stage.");
                                    return;
                                  }
                                  setLossLead(lead);
                                }}
                              >✗ Lost</button>
                            )}
                            {/* Conversion badge */}
                            {lead.is_conversion && (
                              <span className="badge" style={{ background: "rgba(16,185,129,0.1)", color: "var(--green)" }}>✓ Converted</span>
                            )}
                            {/* Transfer — active leads only */}
                            {!lead.is_conversion && !lead.is_loss && !hasPending && (
                              <button className="btn btn-ghost btn-sm" onClick={() => setTransferLead(lead)}>
                                ↔ Transfer
                              </button>
                            )}
                            {/* Cancel pending transfer */}
                            {hasPending && canCancelTx && (
                              <button
                                className="btn btn-danger btn-sm"
                                onClick={() => setPendingTransfer({ transfer: lead.pending_transfer, lead })}
                              >✗ Cancel Tx</button>
                            )}
                            <button className="btn btn-ghost btn-sm" onClick={() => setEditLead(lead)}>Edit</button>
                            {isAdmin && (
                              <button className="btn btn-danger btn-sm" onClick={() => setDeleteId(lead.id)}>Del</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── Modals ── */}
      {editLead && (
        <LeadModal
          lead={editLead === "new" ? null : editLead}
          stages={stages} packages={packages} agents={agents}
          isAdmin={isAdmin} onClose={() => setEditLead(null)} onSave={fetchAll}
        />
      )}
      {convertLead && (
        <ConvertModal lead={convertLead} stages={stages}
          onClose={() => setConvertLead(null)} onSave={fetchAll} />
      )}
      {/* Loss modal — only rendered once a loss stage is confirmed to exist */}
      {lossLead && lossStage && (
        <LossModal lead={lossLead} lossStage={lossStage}
          onClose={() => setLossLead(null)} onSave={fetchAll} />
      )}
      {transferLead && (
        <InitiateTransferModal lead={transferLead}
          onClose={() => setTransferLead(null)} onSave={fetchAll} />
      )}
      {acceptModal && (
        <AcceptTransferModal onClose={() => setAcceptModal(false)} onSave={fetchAll} />
      )}
      {pendingTransfer && (
        <PendingTransferModal
          transfer={pendingTransfer.transfer}
          lead={pendingTransfer.lead}
          isAdmin={isAdmin}
          currentUserId={user?.id}
          onClose={() => setPendingTransfer(null)}
          onCancelled={fetchAll}
        />
      )}
      {deleteId && (
        <div className="modal-overlay" onClick={() => setDeleteId(null)}>
          <div className="modal" style={{ maxWidth: 380 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Delete Lead</h3>
              <button className="modal-close" onClick={() => setDeleteId(null)}>✕</button>
            </div>
            <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>
              Are you sure? This cannot be undone.
            </p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setDeleteId(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={() => handleDelete(deleteId)}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
