import { useCallback, useEffect, useMemo, useState } from "react";

export interface CountdownDisplay {
  isReached: boolean;
  text: string;
}

export interface ServerClockState {
  nowMs: number;
  formatCountdown: (targetIso: string) => CountdownDisplay;
}

/**
 * Tracks elapsed time from a server sample and ticks once per second for UI countdowns.
 * Never unlocks content client-side; server responses remain authoritative.
 */
export function useServerClock(serverNowIso: string | null): ServerClockState {
  const sample = useMemo(() => {
    const parsed = Date.parse(serverNowIso ?? "");
    return { server: Number.isFinite(parsed) ? parsed : Date.now(), start: performance.now() };
  }, [serverNowIso]);

  const [nowMs, setNowMs] = useState(sample.server);

  useEffect(() => {
    const tick = () => setNowMs(sample.server + (performance.now() - sample.start));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [sample]);

  const formatCountdown = useCallback(
    (targetIso: string): CountdownDisplay => {
      const targetMs = Date.parse(targetIso);
      if (!Number.isFinite(targetMs) || targetMs <= nowMs) {
        return { isReached: true, text: "Ready" };
      }

      const totalSeconds = Math.max(1, Math.ceil((targetMs - nowMs) / 1000));
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      if (days > 0) {
        return { isReached: false, text: `${days}d ${hours}h` };
      }
      if (hours > 0) {
        return {
          isReached: false,
          text: `${hours}h ${String(minutes).padStart(2, "0")}m`,
        };
      }
      return {
        isReached: false,
        text: `${minutes}m ${String(seconds).padStart(2, "0")}s`,
      };
    },
    [nowMs]
  );

  return { nowMs, formatCountdown };
}
