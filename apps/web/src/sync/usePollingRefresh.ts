import { useEffect, useRef } from "react";

export interface PollingRefreshOptions {
  intervalSeconds: number;
  enabled: boolean;
}

/**
 * Refreshes data on window focus, online recovery, and visibility-aware
 * jittered polling (±15%) while the tab is visible and polling is enabled.
 */
export function usePollingRefresh(
  onRefresh: () => void | Promise<void>,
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

    const triggerRefresh = () => {
      if (disposed) return;
      void Promise.resolve(onRefreshRef.current()).catch(() => undefined);
    };

    const computeDelayMs = () => {
      const baseMs = Math.max(1000, intervalSeconds * 1000);
      const jitterMultiplier = 0.85 + Math.random() * 0.3;
      return Math.round(baseMs * jitterMultiplier);
    };

    const scheduleNext = () => {
      clearTimer();
      if (disposed || document.visibilityState !== "visible") {
        return;
      }
      timeoutId = setTimeout(() => {
        timeoutId = null;
        triggerRefresh();
        scheduleNext();
      }, computeDelayMs());
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        scheduleNext();
      } else {
        clearTimer();
      }
    };

    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        triggerRefresh();
      }
    };

    const handleOnline = () => {
      triggerRefresh();
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    if (document.visibilityState === "visible") {
      scheduleNext();
    }

    return () => {
      disposed = true;
      clearTimer();
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled, intervalSeconds]);
}
