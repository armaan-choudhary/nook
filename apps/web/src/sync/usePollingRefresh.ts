import { useEffect, useRef } from "react";

export interface PollingRefreshOptions {
  intervalSeconds: number;
  enabled: boolean;
}

/**
 * Refreshes data on window focus, online recovery, and visibility-aware
 * jittered polling (±15%) while visible. A handled failure returns the
 * requested minimum wait in seconds (zero for ordinary backoff).
 */
export function usePollingRefresh(
  onRefresh: () => void | Promise<void | number>,
  options: PollingRefreshOptions
): void {
  const { intervalSeconds, enabled } = options;
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const clearTimer = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    let generation = 0;
    let failures = 0;
    let retryAt = 0;

    function scheduleNext() {
      clearTimer();
      if (disposed || document.visibilityState !== "visible" || !navigator.onLine) return;
      const base = Math.max(1000, intervalSeconds * 1000);
      const delay = Math.round(base * 2 ** failures * (0.85 + Math.random() * 0.3));
      timeoutId = setTimeout(triggerRefresh, Math.max(delay, retryAt - performance.now()));
    }

    async function triggerRefresh() {
      clearTimer();
      if (disposed || document.visibilityState !== "visible" || !navigator.onLine) return;
      if (retryAt > performance.now()) {
        timeoutId = setTimeout(triggerRefresh, retryAt - performance.now());
        return;
      }
      const current = ++generation;
      let retry: number | void;
      try {
        retry = await onRefreshRef.current();
      } catch {
        retry = 0;
      }
      if (disposed || current !== generation) return;
      failures = typeof retry === "number" ? Math.min(failures + 1, 4) : 0;
      retryAt = performance.now() + (retry || 0) * 1000;
      scheduleNext();
    }

    window.addEventListener("focus", triggerRefresh);
    window.addEventListener("online", triggerRefresh);
    window.addEventListener("offline", clearTimer);
    document.addEventListener("visibilitychange", triggerRefresh);
    scheduleNext();

    return () => {
      disposed = true;
      clearTimer();
      window.removeEventListener("focus", triggerRefresh);
      window.removeEventListener("online", triggerRefresh);
      window.removeEventListener("offline", clearTimer);
      document.removeEventListener("visibilitychange", triggerRefresh);
    };
  }, [enabled, intervalSeconds]);
}
