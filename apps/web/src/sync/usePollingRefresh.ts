import { useEffect, useRef } from "react";

export interface PollingRefreshOptions {
  intervalSeconds: number;
  enabled: boolean;
  live?: boolean;
  initial?: boolean;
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
  const { intervalSeconds, enabled, live = true, initial = false } = options;
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
  });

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
    let running = false;
    let queued = false;
    let failures = 0;
    let retryAt = 0;

    function scheduleNext() {
      clearTimer();
      if (disposed || document.visibilityState !== "visible" || !navigator.onLine) return;
      const base = Math.max(1000, intervalSeconds * 1000);
      const delay = Math.round(base * 2 ** failures * (0.85 + Math.random() * 0.3));
      timeoutId = setTimeout(triggerRefresh, Math.max(delay, retryAt - performance.now()));
    }

    async function triggerRefresh(event?: Event) {
      clearTimer();
      if (disposed || document.visibilityState !== "visible" || !navigator.onLine) return;
      if (retryAt > performance.now()) {
        timeoutId = setTimeout(triggerRefresh, retryAt - performance.now());
        return;
      }
      if (running && event?.type === "nook:change") {
        queued = true;
        return;
      }
      const current = ++generation;
      running = true;
      let retry: number | void;
      try {
        retry = await onRefreshRef.current();
      } catch {
        retry = 0;
      }
      if (disposed || current !== generation) return;
      running = false;
      failures = typeof retry === "number" ? Math.min(failures + 1, 4) : 0;
      retryAt = performance.now() + (retry || 0) * 1000;
      if (queued && failures === 0) {
        timeoutId = setTimeout(triggerRefresh, 250 + Math.random() * 500);
      } else scheduleNext();
      queued = false;
    }

    if (live) window.addEventListener("nook:change", triggerRefresh);
    window.addEventListener("focus", triggerRefresh);
    window.addEventListener("online", triggerRefresh);
    window.addEventListener("offline", clearTimer);
    document.addEventListener("visibilitychange", triggerRefresh);
    if (initial) void triggerRefresh();
    else scheduleNext();

    return () => {
      disposed = true;
      clearTimer();
      window.removeEventListener("nook:change", triggerRefresh);
      window.removeEventListener("focus", triggerRefresh);
      window.removeEventListener("online", triggerRefresh);
      window.removeEventListener("offline", clearTimer);
      document.removeEventListener("visibilitychange", triggerRefresh);
    };
  }, [enabled, intervalSeconds, live, initial]);
}
