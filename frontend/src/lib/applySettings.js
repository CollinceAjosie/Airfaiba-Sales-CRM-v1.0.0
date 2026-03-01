export function applySettings(s) {
  if (s.accent_color) {
    const hex = s.accent_color.replace("#","");
    const r=parseInt(hex.slice(0,2),16), g=parseInt(hex.slice(2,4),16), b=parseInt(hex.slice(4,6),16);
    document.documentElement.style.setProperty("--accent", s.accent_color);
    document.documentElement.style.setProperty("--accent-glow", `rgba(${r},${g},${b},0.15)`);
    document.documentElement.style.setProperty("--accent-dim", s.accent_color);
  }
  if (s.theme === "light") {
    document.documentElement.style.setProperty("--bg","#f1f5f9");
    document.documentElement.style.setProperty("--bg-card","#ffffff");
    document.documentElement.style.setProperty("--bg-hover","#f8fafc");
    document.documentElement.style.setProperty("--border","#e2e8f0");
    document.documentElement.style.setProperty("--border-light","#cbd5e1");
    document.documentElement.style.setProperty("--text","#0f172a");
    document.documentElement.style.setProperty("--text-muted","#64748b");
    document.documentElement.style.setProperty("--text-dim","#475569");
  } else {
    document.documentElement.style.setProperty("--bg","#0a0e1a");
    document.documentElement.style.setProperty("--bg-card","#111827");
    document.documentElement.style.setProperty("--bg-hover","#1a2236");
    document.documentElement.style.setProperty("--border","#1e2d45");
    document.documentElement.style.setProperty("--border-light","#243354");
    document.documentElement.style.setProperty("--text","#e2e8f0");
    document.documentElement.style.setProperty("--text-muted","#64748b");
    document.documentElement.style.setProperty("--text-dim","#94a3b8");
  }
}

/**
 * getLogoForTheme — pass the active theme explicitly so it always matches
 * what the user sees, not what the server stored.
 * @param {object} settings  — raw settings object (has logo_url, logo_url_light)
 * @param {string} activeTheme — "dark" | "light" (from localStorage / state)
 */
export function getLogoForTheme(settings, activeTheme) {
  const theme = activeTheme || settings.theme || "dark";
  if (theme === "light") {
    // Light theme: prefer light logo, fall back to dark logo
    return settings.logo_url_light || settings.logo_url || "";
  }
  // Dark theme: prefer dark logo, fall back to light logo
  return settings.logo_url || settings.logo_url_light || "";
}
