import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { useApi, type ApiContextValue } from "@/api/ApiProvider";
import type { OwnerOrnament } from "@/contracts/api";
import { OrnamentInspector } from "./OrnamentInspector";

vi.mock("@/api/ApiProvider", () => ({ useApi: vi.fn() }));

afterEach(cleanup);

it("keeps unwrap burst and avoids refetching when parent flips state to opened", async () => {
  const getWish = vi.fn().mockResolvedValue({
    wishId: "w1",
    ornamentId: "o1",
    senderLabel: "Maya",
    isAnonymous: false,
    text: "Happy winter!",
    revealAt: "2026-12-24T00:00:00Z",
    openedAt: null,
  });
  const markWishRead = vi.fn().mockResolvedValue({ openedAt: "2026-12-25T00:00:00Z" });
  vi.mocked(useApi).mockReturnValue({ client: { getWish, markWishRead } } as unknown as ApiContextValue);

  const baseOrnament: OwnerOrnament = {
    id: "o1",
    styleId: "penguin",
    placementKey: "slot_01",
    wishId: "w1",
    senderLabel: "Maya",
    isAnonymous: false,
    revealAt: "2026-12-24T00:00:00Z",
    state: "revealable",
    createdAt: "2026-12-20T00:00:00Z",
  };
  const onUpdated = vi.fn();
  const { container, rerender } = render(
    <OrnamentInspector
      treeId="t1"
      treeVersion={1}
      ornament={baseOrnament}
      serverNowIso="2026-12-25T00:00:00Z"
      onClose={vi.fn()}
      onUpdated={onUpdated}
    />
  );

  await screen.findByText("Happy winter!");
  await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
  expect(container.querySelector(".nook-unwrap-burst")).not.toBeNull();

  rerender(
    <OrnamentInspector
      treeId="t1"
      treeVersion={2}
      ornament={{ ...baseOrnament, state: "opened" }}
      serverNowIso="2026-12-25T00:00:00Z"
      onClose={vi.fn()}
      onUpdated={onUpdated}
    />
  );

  expect(getWish).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Happy winter!")).toBeTruthy();
  expect(container.querySelector(".nook-unwrap-burst")).not.toBeNull();
});
