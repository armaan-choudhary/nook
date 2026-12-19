import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useApi, type ApiContextValue } from "@/api/ApiProvider";
import type { ExchangeDetail } from "@/contracts/api";
import { ExchangeLifecycleActions } from "./ExchangeLifecycleActions";

vi.mock("@/api/ApiProvider", () => ({ useApi: vi.fn() }));

afterEach(cleanup);

it("calls onLeft and not onUpdated after ending an exchange", async () => {
  const endExchange = vi.fn().mockResolvedValue({ phase: "ended", version: 2 });
  vi.mocked(useApi).mockReturnValue({ client: { endExchange } } as unknown as ApiContextValue);
  const onLeft = vi.fn();
  const onUpdated = vi.fn();
  const exchange: ExchangeDetail = {
    id: "e1",
    seasonId: "winter-2026",
    name: "Test",
    budgetMinor: 1000,
    currency: "INR",
    timeZone: "UTC",
    joinUntil: "2026-12-20T00:00:00Z",
    revealAt: "2026-12-25T00:00:00Z",
    phase: "open",
    role: "host",
    roster: [],
    shareActive: false,
    needsReview: false,
    allowedActions: ["end"],
    version: 1,
  };
  render(<ExchangeLifecycleActions exchange={exchange} serverNowIso="2026-12-19T00:00:00Z" onLeft={onLeft} onUpdated={onUpdated} />);
  fireEvent.click(screen.getByRole("button", { name: "End exchange" }));
  fireEvent.click(screen.getByRole("button", { name: "End exchange" }));
  await waitFor(() => expect(endExchange).toHaveBeenCalledTimes(1));
  expect(onLeft).toHaveBeenCalledTimes(1);
  expect(onUpdated).not.toHaveBeenCalled();
});
