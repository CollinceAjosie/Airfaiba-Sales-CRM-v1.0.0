import { useEffect, useState, useCallback } from "react";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import { useAuth } from "../context/AuthContext";
import api from "../api/client";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, Legend
} from "recharts";

const fmt = (n) => (typeof n === "number" ? n.toLocaleString() : "0");
const fmtMoney = (n) => `KES ${Math.round(parseFloat(n || 0)).toLocaleString("en-KE")}`;

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week",  label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "year",  label: "This Year" },
  { value: "all",   label: "All Time" },
  { value: "custom",label: "Custom" },
];

function formatPeriodLabel(row, period) {
  const d = new Date(row.period);
  if (period === "today") return d.getHours() + ":00";
  if (period === "year" || period === "all") return d.toLocaleDateString("en-KE", { month: "short", year: "numeric" });
  return d.toLocaleDateString("en-KE", { day: "numeric", month: "short" });
}

const TOOLTIP_STYLE = { background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: "0.8rem" };

export default function AnalyticsPage() {
  const { user } = useAuth();
  const isAdmin = ["admin","superadmin"].includes(user?.role);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("month");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (period === "custom" && dateFrom && dateTo) {
        params.set("from", dateFrom);
        params.set("to", dateTo);
      }
      const endpoint = isAdmin ? "/analytics/admin" : "/analytics/agent";
      const r = await api.get(`${endpoint}?${params}`);
      setData(r.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [period, dateFrom, dateTo, isAdmin]);

  useEffect(() => {
    if (period !== "custom") fetchAnalytics();
  }, [period]);

  // Background auto-refresh every 60 s (analytics are heavier, refresh less often)
  useAutoRefresh(fetchAnalytics, 60_000, period !== "custom");

  const leadsChartData = data?.leads_over_time?.map(row => ({
    label: formatPeriodLabel(row, period),
    Leads: parseInt(row.leads),
    Conversions: parseInt(row.conversions),
  })) || [];

  const commissionChartData = data?.commission_over_time?.map(row => ({
    label: formatPeriodLabel(row, period),
    Commission: Math.round(parseFloat(row.commission)),
  })) || [];

  return (
    <>
      <div className="page-header">
        <h1>Analytics</h1>
        <p>Detailed performance statistics</p>
      </div>

      <div className="page-content">
        {/* Period selector */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20, alignItems: "center" }}>
          {PERIODS.map((p) => (
            <button key={p.value} className={`btn btn-sm ${period === p.value ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setPeriod(p.value)}>
              {p.label}
            </button>
          ))}
        </div>

        {/* Custom date range */}
        {period === "custom" && (
          <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div className="form-group" style={{ flex: 1, minWidth: 140 }}>
              <label className="form-label">From</label>
              <input type="date" className="form-input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div className="form-group" style={{ flex: 1, minWidth: 140 }}>
              <label className="form-label">To</label>
              <input type="date" className="form-input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
            <button className="btn btn-primary" onClick={fetchAnalytics} disabled={!dateFrom || !dateTo}>Apply</button>
          </div>
        )}

        {loading ? (
          <div className="loading-screen" style={{ minHeight: 300 }}><div className="spinner" /></div>
        ) : !data ? null : (
          <>
            {/* Summary cards */}
            <div className="grid-4" style={{ marginBottom: 24 }}>
              <div className="stat-card">
                <div className="stat-label">Total Leads</div>
                <div className="stat-value">{fmt(data.summary.total_leads)}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Conversions</div>
                <div className="stat-value" style={{ color: "var(--green)" }}>{fmt(data.summary.total_conversions)}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Conversion Rate</div>
                <div className="stat-value">{data.summary.conversion_rate}%</div>
              </div>
              <div className="stat-card" style={{ borderColor: "rgba(16,185,129,0.4)", background: "rgba(16,185,129,0.05)" }}>
                <div className="stat-label" style={{ color: "var(--green)" }}>Total Commission</div>
                <div className="stat-value" style={{ fontSize: "1.3rem", color: "var(--green)" }}>
                  {fmtMoney(data.summary.total_commission)}
                </div>
              </div>
            </div>

            {/* Charts */}
            {leadsChartData.length > 0 && (
              <div className="grid-2" style={{ gap: 16, marginBottom: 20 }}>
                <div className="card">
                  <div className="card-title">Leads & Conversions Over Time</div>
                  <div style={{ height: 220 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={leadsChartData}>
                        <defs>
                          <linearGradient id="colorLeads" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="var(--accent)" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="colorConv" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" tick={{ fill: "#64748b", fontSize: 10 }} />
                        <YAxis tick={{ fill: "#64748b", fontSize: 10 }} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Legend wrapperStyle={{ fontSize: "0.75rem" }} />
                        <Area type="monotone" dataKey="Leads" stroke="var(--accent)" fill="url(#colorLeads)" strokeWidth={2} />
                        <Area type="monotone" dataKey="Conversions" stroke="#10b981" fill="url(#colorConv)" strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="card">
                  <div className="card-title">Commission Over Time</div>
                  <div style={{ height: 220 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={commissionChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" tick={{ fill: "#64748b", fontSize: 10 }} />
                        <YAxis tick={{ fill: "#64748b", fontSize: 10 }} tickFormatter={(v) => `${(v/1000).toFixed(0)}k`} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [`KES ${v.toLocaleString()}`, "Commission"]} />
                        <Bar dataKey="Commission" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom tables */}
            <div className={isAdmin ? "grid-2" : "grid-2"} style={{ gap: 16, marginBottom: 20 }}>

              {/* Stage breakdown */}
              <div className="card" style={{ padding: 0 }}>
                <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
                  <div className="card-title" style={{ marginBottom: 0 }}>Leads by Stage</div>
                </div>
                <div>
                  {data.stage_breakdown?.map((s, i) => (
                    <div key={i} style={{
                      display: "flex", alignItems: "center", gap: 12, padding: "10px 20px",
                      borderBottom: i < data.stage_breakdown.length - 1 ? "1px solid var(--border)" : "none",
                    }}>
                      <div style={{ width: 10, height: 10, borderRadius: "50%", background: s.color || "#6366f1", flexShrink: 0 }} />
                      <div style={{ flex: 1, fontSize: "0.875rem" }}>{s.name}</div>
                      <div style={{
                        fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: "0.875rem",
                        color: s.is_conversion ? "var(--green)" : "var(--text)",
                      }}>{s.count}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Package breakdown */}
              <div className="card" style={{ padding: 0 }}>
                <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
                  <div className="card-title" style={{ marginBottom: 0 }}>Conversions by Package</div>
                </div>
                <div>
                  {data.package_breakdown?.filter(p => parseInt(p.conversions) > 0).length === 0 ? (
                    <div style={{ padding: "20px", color: "var(--text-muted)", fontSize: "0.875rem" }}>No conversions yet</div>
                  ) : data.package_breakdown?.map((p, i) => (
                    <div key={i} style={{
                      display: "flex", alignItems: "center", gap: 12, padding: "10px 20px",
                      borderBottom: i < data.package_breakdown.length - 1 ? "1px solid var(--border)" : "none",
                    }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: "0.875rem", fontWeight: 500 }}>{p.name}</div>
                        <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>{p.conversions} converted</div>
                      </div>
                      <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.82rem", color: "var(--green)", fontWeight: 700 }}>
                        {fmtMoney(p.commission)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Admin: agent leaderboard */}
            {isAdmin && data.leads_per_agent?.length > 0 && (
              <div className="card" style={{ padding: 0 }}>
                <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
                  <div className="card-title" style={{ marginBottom: 0 }}>Agent Performance</div>
                </div>
                <div className="table-wrapper">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Agent</th>
                        <th>Leads</th>
                        <th>Conversions</th>
                        <th>Conv. Rate</th>
                        <th>Commission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.leads_per_agent.map((a, i) => {
                        const rate = parseInt(a.lead_count) > 0
                          ? ((parseInt(a.conversions) / parseInt(a.lead_count)) * 100).toFixed(0) : 0;
                        return (
                          <tr key={a.id}>
                            <td style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)", fontSize: "0.75rem" }}>{i + 1}</td>
                            <td style={{ fontWeight: 500 }}>{a.agent_name}</td>
                            <td style={{ fontFamily: "var(--font-mono)" }}>{a.lead_count}</td>
                            <td style={{ fontFamily: "var(--font-mono)", color: "var(--green)" }}>{a.conversions}</td>
                            <td>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <div style={{ flex: 1, height: 6, background: "var(--border)", borderRadius: 3 }}>
                                  <div style={{ width: `${rate}%`, height: "100%", background: "var(--green)", borderRadius: 3 }} />
                                </div>
                                <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", width: 34 }}>{rate}%</span>
                              </div>
                            </td>
                            <td style={{ fontFamily: "var(--font-mono)", color: "var(--green)", fontWeight: 700 }}>
                              {fmtMoney(a.commission)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
