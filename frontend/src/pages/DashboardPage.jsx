/**
 * DashboardPage.jsx
 *
 * Shows a personalised welcome header for the logged-in user,
 * followed by today's stats and agent/admin tables.
 *
 * Auto-refreshes every 30 seconds in the background.
 */
import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import api from "../api/client";

/* ── Helpers ── */
const fmt      = (n) => (typeof n === "number" ? n.toLocaleString() : "0");
const fmtMoney = (n) => `KES ${Math.round(parseFloat(n || 0)).toLocaleString("en-KE")}`;

/** Human-readable role display labels */
const ROLE_LABEL = {
  superadmin: "Super Admin",
  admin:      "Admin",
  agent:      "Sales Agent",
};

/** Background-refresh interval in ms (30 seconds) */
const REFRESH_INTERVAL = 30_000;

export default function DashboardPage() {
  const { user }    = useAuth();
  const navigate    = useNavigate();
  const isAdmin     = ["admin", "superadmin"].includes(user?.role);

  const [data,       setData]       = useState(null);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  /* ── Fetch dashboard data ── */
  const fetchDashboard = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    try {
      const endpoint = isAdmin ? "/dashboard/admin" : "/dashboard/agent";
      const r = await api.get(endpoint);
      setData(r.data);
    } catch (err) {
      console.error("[Dashboard] fetch error:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin]);

  /* Initial load */
  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  /* Background auto-refresh — silent fetch every 30 s */
  useAutoRefresh(() => fetchDashboard(true), REFRESH_INTERVAL);

  /* ── Render ── */
  return (
    <>
      {/* ── Page header with personalised welcome ── */}
      <div className="page-header">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>

          {/* Welcome block — shows logged-in user's name and role */}
          <div>
            <h1 style={{ marginBottom: 2 }}>
              Welcome back, {user?.full_name || "…"}
            </h1>
            <p style={{ color: "var(--text-muted)", fontSize: "0.88rem", margin: 0 }}>
              {ROLE_LABEL[user?.role] || user?.role || "—"} &nbsp;·&nbsp;{" "}
              {new Date().toLocaleDateString("en-KE", {
                weekday: "long", day: "numeric", month: "long", year: "numeric",
              })}
            </p>
          </div>

          {/* Right side: refresh status + buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {refreshing && (
              <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                Refreshing…
              </span>
            )}
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => fetchDashboard(true)}
              disabled={refreshing}
            >
              <span style={{
                display: "inline-block",
                animation: refreshing ? "spin 0.8s linear infinite" : "none",
                marginRight: 4,
              }}>↻</span>
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            <button
              className="btn btn-primary btn-sm new-lead-btn"
              onClick={() => navigate("/leads?new=1")}
              style={{ fontWeight: 700 }}
            >
              + New Lead
            </button>
          </div>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="page-content">
        {loading ? (
          <div className="loading-screen" style={{ minHeight: 300 }}>
            <div className="spinner" />
          </div>
        ) : !data ? null : (
          <>
            {/* ── Top stat cards ── */}
            <div className="grid-4" style={{ marginBottom: 24 }}>
              <div className="stat-card">
                <div className="stat-label">Today's Leads</div>
                <div className="stat-value">{fmt(data.today_leads)}</div>
                <div className="stat-sub">New leads added today</div>
              </div>

              <div className="stat-card" style={{ borderColor: "rgba(0,212,255,0.3)", background: "rgba(0,212,255,0.04)" }}>
                <div className="stat-label" style={{ color: "var(--accent)" }}>Active Leads</div>
                <div className="stat-value" style={{ color: "var(--accent)" }}>{fmt(data.active_leads)}</div>
                <div className="stat-sub">In progress — not lost or converted</div>
              </div>

              <div className="stat-card" style={{ borderColor: "rgba(16,185,129,0.4)", background: "rgba(16,185,129,0.05)" }}>
                <div className="stat-label" style={{ color: "var(--green)" }}>
                  {isAdmin ? "Today's Commission Due" : "Today's Commission"}
                </div>
                <div className="stat-value" style={{ fontSize: "1.4rem", color: "var(--green)" }}>
                  {fmtMoney(data.today_commission)}
                </div>
                <div className="stat-sub">{isAdmin ? "All agents combined" : "Your earnings today"}</div>
              </div>

              {!isAdmin && (
                <div className="stat-card">
                  <div className="stat-label">Total Leads</div>
                  <div className="stat-value">{fmt(data.total_leads)}</div>
                  <div className="stat-sub">All time</div>
                </div>
              )}
              {isAdmin && (
                <div className="stat-card">
                  <div className="stat-label">Today's Conversions</div>
                  <div className="stat-value" style={{ color: "var(--green)" }}>{fmt(data.today_conversions)}</div>
                  <div className="stat-sub">Converted today</div>
                </div>
              )}
            </div>

            {/* ── Admin: per-agent tables ── */}
            {isAdmin && (
              <div className="grid-2" style={{ gap: 16 }}>
                {/* Today's leads per agent */}
                <div className="card" style={{ padding: 0 }}>
                  <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
                    <div className="card-title" style={{ marginBottom: 0 }}>Today's Leads per Agent</div>
                  </div>
                  {data.today_leads_per_agent?.length === 0 ? (
                    <div className="empty-state" style={{ padding: "32px 20px" }}>
                      <div style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>No leads added today</div>
                    </div>
                  ) : (
                    <div style={{ padding: "8px 0" }}>
                      {data.today_leads_per_agent?.map((a, i) => (
                        <div key={a.id} style={{
                          display: "flex", alignItems: "center", gap: 12,
                          padding: "10px 20px",
                          borderBottom: i < data.today_leads_per_agent.length - 1 ? "1px solid var(--border)" : "none",
                        }}>
                          <div style={{
                            width: 30, height: 30, borderRadius: "50%",
                            background: "var(--accent-glow)", border: "1px solid var(--accent)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontFamily: "var(--font-mono)", fontSize: "0.7rem", color: "var(--accent)", flexShrink: 0,
                          }}>{i + 1}</div>
                          <div style={{ flex: 1, fontSize: "0.875rem", fontWeight: 500 }}>{a.agent_name}</div>
                          <div style={{
                            fontFamily: "var(--font-mono)", fontSize: "0.85rem",
                            color: parseInt(a.lead_count) > 0 ? "var(--accent)" : "var(--text-muted)",
                            fontWeight: 700,
                          }}>{a.lead_count}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Today's commission per agent */}
                <div className="card" style={{ padding: 0 }}>
                  <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
                    <div className="card-title" style={{ marginBottom: 0 }}>Today's Commission per Agent</div>
                  </div>
                  {data.today_commission_per_agent?.every(a => parseFloat(a.commission) === 0) ? (
                    <div className="empty-state" style={{ padding: "32px 20px" }}>
                      <div style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>No conversions today</div>
                    </div>
                  ) : (
                    <div style={{ padding: "8px 0" }}>
                      {data.today_commission_per_agent?.map((a, i) => (
                        <div key={a.id} style={{
                          display: "flex", alignItems: "center", gap: 12,
                          padding: "10px 20px",
                          borderBottom: i < data.today_commission_per_agent.length - 1 ? "1px solid var(--border)" : "none",
                        }}>
                          <div style={{
                            width: 30, height: 30, borderRadius: "50%",
                            background: parseFloat(a.commission) > 0 ? "rgba(16,185,129,0.1)" : "var(--bg)",
                            border: `1px solid ${parseFloat(a.commission) > 0 ? "var(--green)" : "var(--border)"}`,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontFamily: "var(--font-mono)", fontSize: "0.7rem",
                            color: parseFloat(a.commission) > 0 ? "var(--green)" : "var(--text-muted)", flexShrink: 0,
                          }}>{i + 1}</div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: "0.875rem", fontWeight: 500 }}>{a.agent_name}</div>
                            <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                              {a.conversions} conversion{a.conversions !== 1 ? "s" : ""}
                            </div>
                          </div>
                          <div style={{
                            fontFamily: "var(--font-mono)", fontSize: "0.82rem",
                            color: parseFloat(a.commission) > 0 ? "var(--green)" : "var(--text-muted)",
                            fontWeight: 700,
                          }}>{fmtMoney(a.commission)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── Agent: personal summary ── */}
            {!isAdmin && (
              <div className="card">
                <div className="card-title">Your Summary</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {[
                    ["Total Leads (All Time)",       fmt(data.total_leads)],
                    ["Total Conversions (All Time)",  fmt(data.total_conversions)],
                  ].map(([label, val]) => (
                    <div key={label} style={{
                      display: "flex", justifyContent: "space-between", alignItems: "center",
                      padding: "8px 0", borderBottom: "1px solid var(--border)",
                    }}>
                      <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>{label}</span>
                      <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>{val}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
