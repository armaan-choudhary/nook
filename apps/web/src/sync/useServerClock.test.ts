import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useServerClock } from "./useServerClock";

describe("useServerClock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats days/hours, hours/minutes, minutes/seconds, and Ready", () => {
    const serverNow = "2026-12-18T12:05:00.000Z"; // +5 minutes ahead of local clock
    const { result } = renderHook(() => useServerClock(serverNow));

    expect(result.current.nowMs).toBe(Date.parse(serverNow));

    expect(result.current.formatCountdown("2026-12-20T16:05:00.000Z")).toEqual({
      isReached: false,
      text: "2d 4h",
    });

    expect(result.current.formatCountdown("2026-12-18T15:10:00.000Z")).toEqual({
      isReached: false,
      text: "3h 05m",
    });

    expect(result.current.formatCountdown("2026-12-18T12:17:05.000Z")).toEqual({
      isReached: false,
      text: "12m 05s",
    });

    expect(result.current.formatCountdown("2026-12-18T12:05:00.000Z")).toEqual({
      isReached: true,
      text: "Ready",
    });
  });

  it("ignores a device clock jump after the server sample", () => {
    const { result } = renderHook(() => useServerClock("2026-12-18T12:00:00Z"));
    vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.formatCountdown("2026-12-18T12:00:02Z").isReached).toBe(false);
  });

  it("ticks every 1000ms from the server sample", () => {
    const serverNow = "2026-12-18T12:00:00.000Z";
    const targetIso = "2026-12-18T12:00:02.000Z";
    const { result } = renderHook(() => useServerClock(serverNow));

    expect(result.current.formatCountdown(targetIso)).toEqual({
      isReached: false,
      text: "0m 02s",
    });

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.formatCountdown(targetIso)).toEqual({
      isReached: false,
      text: "0m 01s",
    });

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.formatCountdown(targetIso)).toEqual({
      isReached: true,
      text: "Ready",
    });
  });
});
