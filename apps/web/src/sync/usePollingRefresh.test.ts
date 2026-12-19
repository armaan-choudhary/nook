import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePollingRefresh } from "./usePollingRefresh";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("pauses while hidden, refreshes on resume and respects Retry-After on reconnect", async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  const refresh = vi.fn().mockResolvedValueOnce(15).mockResolvedValue(undefined);
  renderHook(() => usePollingRefresh(refresh, { enabled: true, intervalSeconds: 5 }));
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(10000);
  expect(refresh).not.toHaveBeenCalled();
  visibility.mockReturnValue("visible");
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(refresh).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(14999);
  expect(refresh).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(refresh).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(refresh).toHaveBeenCalledTimes(3);
});
