import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { coalesceHints } from "./useLiveChanges";
import { usePollingRefresh } from "./usePollingRefresh";

afterEach(() => vi.useRealTimers());

it("combines bursts, ignores replays and cancels pending work", () => {
  vi.useFakeTimers();
  const refresh = vi.fn();
  const hints = coalesceHints(refresh);
  for (let i = 0; i < 10000; i++) hints.accept(String(i));
  vi.advanceTimersByTime(1300);
  hints.accept("9999");
  vi.advanceTimersByTime(1300);
  hints.accept("next");
  hints.cancel();
  vi.advanceTimersByTime(1300);
  expect(refresh).toHaveBeenCalledTimes(1);
});

it("queues only one follow-up read while a slow request is in flight", async () => {
  vi.useFakeTimers();
  let release!: () => void;
  const refresh = vi.fn().mockReturnValueOnce(new Promise<void>(resolve => { release = resolve; }));
  const hook = renderHook(() => usePollingRefresh(refresh, { enabled: true, intervalSeconds: 60, initial: true }));
  for (let i = 0; i < 500; i++) window.dispatchEvent(new Event("nook:change"));
  expect(refresh).toHaveBeenCalledTimes(1);
  release();
  await vi.advanceTimersByTimeAsync(1000);
  expect(refresh).toHaveBeenCalledTimes(2);
  hook.unmount();
});
