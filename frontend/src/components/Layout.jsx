import { Outlet, NavLink, useNavigate } from "react-router-dom";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { usePushNotifications } from "../hooks/usePushNotifications";
import { useIdleTimeout } from "../hooks/useIdleTimeout";
import api from "../api/client";
import { applySettings, getLogoForTheme } from "../lib/applySettings";
import { usePWAInstall } from "../hooks/usePWAInstall";

const THEME_KEY = "crm_theme";

const NAV_ITEMS_AGENT = [
  { to: "/dashboard", icon: "◈", label: "Dashboard" },
  { to: "/leads",     icon: "◉", label: "Leads" },
  { to: "/analytics", icon: "◭", label: "Analytics" },
  { to: "/settings",  icon: "⚙", label: "Settings" },
  { to: "/about",     icon: "◎", label: "Profile" },
];

const NAV_ITEMS_ADMIN = [
  { to: "/dashboard", icon: "◈", label: "Dashboard" },
  { to: "/leads",     icon: "◉", label: "Leads" },
  { to: "/users",     icon: "◎", label: "Team" },
  { to: "/analytics", icon: "◭", label: "Analytics" },
  { to: "/stages",    icon: "◐", label: "Stages" },
  { to: "/packages",  icon: "◑", label: "Packages" },
  { to: "/settings",  icon: "⚙", label: "Settings" },
  { to: "/about",     icon: "◎", label: "Profile" },
  { to: "/logs",      icon: "◫", label: "Logs",   superadminOnly: true },
  { to: "/backup",    icon: "⬡", label: "Backup", superadminOnly: true },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const [menuOpen,       setMenuOpen]       = useState(false);
  const [siteName,       setSiteName]       = useState("Airfaiba Sales CRM");
  const [rawSettings,    setRawSettings]    = useState({});
  const [sessionTimeout, setSessionTimeout] = useState(0);
  const [installDismissed, setInstallDismissed] = useState(false);

  // ── Theme: read from localStorage (for superadmin persisted choice)
  //   For non-superadmin users, theme is always pulled fresh from server settings
  const [currentTheme, setCurrentTheme] = useState(() => {
    return localStorage.getItem(THEME_KEY) || "dark";
  });

  // Apply saved theme immediately on first paint to avoid flash
  useEffect(() => {
    applySettings({ theme: currentTheme });
  }, []); // eslint-disable-line

  // Logo derived from rawSettings + currentTheme (always in sync)
  const logoUrl = getLogoForTheme(rawSettings, currentTheme);
  // App icon (for mobile topbar favicon feel)
  const appIconUrl = rawSettings.app_icon_url || "";

  const navigate = useNavigate();
  const navItems = ["admin","superadmin"].includes(user?.role) ? NAV_ITEMS_ADMIN : NAV_ITEMS_AGENT;
  const filteredNav = navItems.filter(item => !item.superadminOnly || user?.role === "superadmin");

  const { unsubscribe } = usePushNotifications(user);
  const handleTimeout = useCallback(async () => { await unsubscribe(); await logout(); }, [logout, unsubscribe]);
  const { warning, resetTimer } = useIdleTimeout(sessionTimeout, handleTimeout);
  const { canInstall, install, isInstalled } = usePWAInstall();

  // Load settings — but NEVER let server theme override user's localStorage choice
  useEffect(() => {
    api.get("/settings").then((r) => {
      const s = r.data.settings || {};
      if (s.site_name) setSiteName(s.site_name);
      setSessionTimeout(parseInt(s.session_timeout) || 0);
      setRawSettings(s);

      // Dynamically update the browser tab favicon when an app icon is configured
      if (s.app_icon_url) {
        const links = document.querySelectorAll("link[rel~='icon']");
        links.forEach(link => { link.href = s.app_icon_url; });
        // Create favicon link if none exists
        if (!links.length) {
          const link = document.createElement("link");
          link.rel  = "icon";
          link.type = "image/png";
          link.href = s.app_icon_url;
          document.head.appendChild(link);
        }
      }

      // Superadmin: respect their locally stored theme preference
      // All other roles: always use the server-configured theme (global)
      const isSuperAdmin = user?.role === "superadmin";
      const savedTheme   = isSuperAdmin ? localStorage.getItem(THEME_KEY) : null;
      const activeTheme  = savedTheme || s.theme || "dark";
      setCurrentTheme(activeTheme);
      applySettings({ ...s, theme: activeTheme });
    }).catch(() => {});
  }, []); // eslint-disable-line

  const handleLogout = async () => { await unsubscribe(); await logout(); };

  const toggleTheme = () => {
    // Only superadmins can toggle theme (button is hidden for others)
    if (user?.role !== "superadmin") return;
    const next = currentTheme === "dark" ? "light" : "dark";
    setCurrentTheme(next);
    localStorage.setItem(THEME_KEY, next);
    applySettings({ ...rawSettings, theme: next });
  };

  // ── Logo elements ──
  const logoEl = logoUrl
    ? <img src={logoUrl} alt={siteName} style={{ maxHeight: 40, maxWidth: 160, objectFit: "contain" }} />
    : <h2 style={{ fontSize: "1rem", margin: 0 }}>{siteName}</h2>;

  const mobileLogoEl = logoUrl
    ? <img src={logoUrl} alt={siteName} style={{ maxHeight: 32, maxWidth: 130, objectFit: "contain" }} />
    : <span className="mobile-logo">{siteName.split(" ")[0]}</span>;

  return (
    <div className="app-layout">

      {/* ── Idle warning banner ── */}
      {warning && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 9999, background: "var(--yellow)", color: "#0a0e1a", padding: "10px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, fontSize: "0.875rem", fontWeight: 600 }}>
          <span>⚠ Inactive — you'll be logged out in 1 minute</span>
          <button onClick={resetTimer} style={{ background: "#0a0e1a", color: "var(--yellow)", border: "none", borderRadius: 6, padding: "4px 14px", cursor: "pointer", fontWeight: 700 }}>Stay logged in</button>
        </div>
      )}

      {/* ── PWA install prompt ── */}
      {canInstall && !isInstalled && !installDismissed && (
        <div style={{ position: "fixed", bottom: 72, left: "50%", transform: "translateX(-50%)", zIndex: 300, background: "var(--bg-card)", border: "1px solid rgba(0,212,255,0.35)", borderRadius: 12, padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, boxShadow: "0 8px 32px rgba(0,0,0,0.4)", maxWidth: "calc(100vw - 32px)", width: 340 }}>
          <img src="/icon-192.png" alt="" style={{ width: 36, height: 36, borderRadius: 8, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: "0.85rem" }}>Install {siteName}</div>
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", lineHeight: 1.3 }}>Add to home screen for the best experience</div>
          </div>
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            <button onClick={install} style={{ background: "var(--accent)", color: "#0a0e1a", border: "none", borderRadius: 7, padding: "6px 12px", fontWeight: 700, fontSize: "0.78rem", cursor: "pointer" }}>Install</button>
            <button onClick={() => setInstallDismissed(true)} style={{ background: "none", border: "1px solid var(--border)", borderRadius: 7, padding: "6px 8px", color: "var(--text-muted)", fontSize: "0.78rem", cursor: "pointer" }}>✕</button>
          </div>
        </div>
      )}

      {/* ── Desktop sidebar ── */}
      <aside className="sidebar" style={{ top: warning ? 40 : 0 }}>
        <div className="sidebar-logo" onClick={() => navigate("/dashboard")} style={{ cursor: "pointer" }}>
          {logoEl}
        </div>
        <nav className="sidebar-nav">
          {filteredNav.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => isActive ? "active" : ""}>
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="user-name">{user?.full_name}</div>
            <div className="user-role">{user?.role}</div>
          </div>
        </div>
      </aside>

      {/* ── Desktop top-right: theme + sign out ── */}
      <div className="desktop-topbar-controls" style={{ position: "fixed", top: warning ? 52 : 12, right: 16, zIndex: 200, display: "flex", alignItems: "center", gap: 8 }}>
        {/* Theme toggle — visible only to superadmin (they control global theme) */}
        {user?.role === "superadmin" && (
          <button onClick={toggleTheme} title={currentTheme === "dark" ? "Switch to Light" : "Switch to Dark"}
            style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--bg-card)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: "1rem", color: "var(--text-muted)", transition: "border-color 0.15s, color 0.15s" }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = "var(--accent)"; e.currentTarget.style.color = "var(--accent)"; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--text-muted)"; }}>
            {currentTheme === "dark" ? "☀" : "🌙"}
          </button>
        )}
        <button onClick={handleLogout} title="Sign Out"
          style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--bg-card)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: "1.1rem", color: "var(--text-muted)", transition: "border-color 0.15s, color 0.15s" }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(239,68,68,0.5)"; e.currentTarget.style.color = "var(--red)"; }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--text-muted)"; }}>
          ⏻
        </button>
      </div>

      {/* ── Mobile topbar ── */}
      <header className="mobile-topbar" style={{ top: warning ? 40 : 0 }}>
        <div onClick={() => navigate("/dashboard")} style={{ cursor: "pointer", display: "flex", alignItems: "center" }}>
          {mobileLogoEl}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {/* Mobile theme toggle — superadmin only */}
          {user?.role === "superadmin" && (
            <button onClick={toggleTheme} style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1rem", color: "var(--text-muted)", padding: "4px 6px", display: "flex", alignItems: "center" }}>
              {currentTheme === "dark" ? "☀" : "🌙"}
            </button>
          )}
          <button className="mobile-menu-btn" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? "✕" : "☰"}
          </button>
        </div>
      </header>

      {/* ── Mobile slide-in menu ── */}
      {menuOpen && (
        <div className="mobile-menu-overlay" onClick={() => setMenuOpen(false)}>
          <div className="mobile-menu" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: "12px 16px 8px", fontSize: "0.75rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
              {user?.full_name} · {user?.role}
            </div>
            {filteredNav.map((item) => (
              <NavLink key={item.to} to={item.to}
                className={({ isActive }) => "mobile-menu-item" + (isActive ? " active" : "")}
                onClick={() => setMenuOpen(false)}>
                <span className="nav-icon">{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            ))}
            <button className="mobile-menu-item mobile-logout" onClick={handleLogout}>
              <span className="nav-icon">⏻</span>
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      <main className="main-content">
        <Outlet />
      </main>

      {/* ── Mobile bottom nav ── */}
      {/* Shows 4 nav items + power logout. Use smaller font so all 5 fit. */}
      <nav className="mobile-bottomnav">
        {filteredNav.slice(0, 4).map((item) => (
          <NavLink key={item.to} to={item.to}
            className={({ isActive }) => "bottom-nav-item" + (isActive ? " active" : "")}>
            <span className="bottom-nav-icon">{item.icon}</span>
            <span className="bottom-nav-label">{item.label}</span>
          </NavLink>
        ))}
        {/* Mobile logout — X icon as requested */}
        <button className="bottom-nav-item bottom-nav-logout" onClick={handleLogout} title="Sign Out">
          <span className="bottom-nav-icon" style={{ fontSize: "1.1rem", fontWeight: 700 }}>✕</span>
          <span className="bottom-nav-label">Logout</span>
        </button>
      </nav>
    </div>
  );
}
