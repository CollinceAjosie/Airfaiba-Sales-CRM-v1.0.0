import { useEffect, useRef } from "react";
import api from "../api/client";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export function usePushNotifications(user) {
  const subRef = useRef(null);

  useEffect(() => {
    if (!user) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;

    async function setup() {
      try {
        // Reuse the SW already registered by main.jsx — don't register a second time
        await navigator.serviceWorker.ready;
        const reg = await navigator.serviceWorker.getRegistration("/");
        if (!reg) return;

        const permission = Notification.permission;
        if (permission !== "granted") return; // user must enable via Settings page

        const { data } = await api.get("/push/vapid-public-key");
        const existing = await reg.pushManager.getSubscription();
        let sub = existing;
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(data.publicKey),
          });
        }
        subRef.current = sub;
        await api.post("/push/subscribe", { subscription: sub.toJSON() });
      } catch (err) {
        console.warn("[Push] Setup failed:", err.message);
      }
    }

    setup();
  }, [user?.id]);

  const unsubscribe = async () => {
    try {
      if (subRef.current) {
        await api.post("/push/unsubscribe", { endpoint: subRef.current.endpoint });
        await subRef.current.unsubscribe();
        subRef.current = null;
      }
    } catch (err) {
      console.warn("[Push] Unsubscribe failed:", err.message);
    }
  };

  return { unsubscribe };
}
