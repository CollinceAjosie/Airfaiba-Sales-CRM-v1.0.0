/**
 * useAutoRefresh — Runs a callback on a regular interval without
 * interrupting any open modals / form inputs.
 *
 * @param {Function} fetchFn   — async function that fetches fresh data
 * @param {number}   interval  — milliseconds between refreshes (default 30 s)
 * @param {boolean}  enabled   — pause refresh when a modal is open (default true)
 *
 * Usage:
 *   const { lastRefreshed } = useAutoRefresh(fetchData, 30_000, !modalOpen);
 */
import { useEffect, useRef, useState } from "react";

export function useAutoRefresh(fetchFn, interval = 30_000, enabled = true) {
  const timerRef = useRef(null);
  const [lastRefreshed, setLastRefreshed] = useState(null);

  useEffect(() => {
    // Clear any existing timer when dependencies change
    if (timerRef.current) clearInterval(timerRef.current);

    if (!enabled || !fetchFn) return;

    timerRef.current = setInterval(async () => {
      try {
        await fetchFn();           // silent background fetch
        setLastRefreshed(new Date());
      } catch {
        /* silently ignore background refresh errors */
      }
    }, interval);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [fetchFn, interval, enabled]);

  return { lastRefreshed };
}
