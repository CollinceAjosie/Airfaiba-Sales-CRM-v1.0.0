/**
 * copyToClipboard — works on HTTPS (navigator.clipboard) and HTTP fallback (execCommand)
 * Returns true on success, false on failure.
 */
export async function copyToClipboard(text) {
  // Modern API — HTTPS or localhost
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to execCommand
    }
  }

  // Fallback for HTTP deployments
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
