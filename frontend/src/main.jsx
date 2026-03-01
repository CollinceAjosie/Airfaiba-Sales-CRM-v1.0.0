import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

/* ── Service Worker registration ──────────────────────────────────── */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      // Check if already registered (avoid double-registration)
      const existing = await navigator.serviceWorker.getRegistration("/");
      if (existing) {
        console.log("[SW] Already registered:", existing.scope);
        existing.update(); // check for updates
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      console.log("[SW] Registered:", reg.scope);
    } catch (err) {
      console.warn("[SW] Registration failed:", err.message);
    }
  });
}
