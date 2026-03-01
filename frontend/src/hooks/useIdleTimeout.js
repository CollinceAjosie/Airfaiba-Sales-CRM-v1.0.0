import { useEffect, useRef, useState, useCallback } from "react";

export function useIdleTimeout(timeoutMinutes, onTimeout) {
  const timerRef = useRef(null);
  const [warning, setWarning] = useState(false); // show 1-min warning
  const warningRef = useRef(null);

  const reset = useCallback(() => {
    setWarning(false);
    clearTimeout(timerRef.current);
    clearTimeout(warningRef.current);

    if (!timeoutMinutes || timeoutMinutes <= 0) return;

    const ms = timeoutMinutes * 60 * 1000;
    const warnMs = Math.max(ms - 60000, 0); // 1 min before

    warningRef.current = setTimeout(() => setWarning(true), warnMs);
    timerRef.current = setTimeout(() => { setWarning(false); onTimeout(); }, ms);
  }, [timeoutMinutes, onTimeout]);

  useEffect(() => {
    if (!timeoutMinutes || timeoutMinutes <= 0) return;
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click"];
    const handler = () => reset();
    events.forEach((e) => window.addEventListener(e, handler, { passive: true }));
    reset();
    return () => {
      events.forEach((e) => window.removeEventListener(e, handler));
      clearTimeout(timerRef.current);
      clearTimeout(warningRef.current);
    };
  }, [reset, timeoutMinutes]);

  return { warning, resetTimer: reset };
}
