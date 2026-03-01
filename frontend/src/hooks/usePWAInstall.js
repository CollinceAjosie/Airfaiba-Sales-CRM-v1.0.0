import { useState, useEffect } from "react";

/**
 * usePWAInstall
 * Returns { canInstall, install, isInstalled }
 * - canInstall: true when browser fires beforeinstallprompt
 * - install():  triggers native install dialog
 * - isInstalled: true if running in standalone/TWA mode
 */
export function usePWAInstall() {
  const [prompt,      setPrompt]      = useState(null);
  const [canInstall,  setCanInstall]  = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    // Check if already running as installed PWA
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true; // iOS Safari
    setIsInstalled(standalone);

    const handler = (e) => {
      e.preventDefault();
      setPrompt(e);
      setCanInstall(true);
    };
    window.addEventListener("beforeinstallprompt", handler);

    const installed = () => { setIsInstalled(true); setCanInstall(false); };
    window.addEventListener("appinstalled", installed);

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  const install = async () => {
    if (!prompt) return;
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") {
      setCanInstall(false);
      setIsInstalled(true);
    }
    setPrompt(null);
  };

  return { canInstall, install, isInstalled };
}
