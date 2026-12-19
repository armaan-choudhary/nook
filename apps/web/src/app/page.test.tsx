import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createFixtureApiClient } from "@/fixtures/fixtureApiClient";
import { useApi, type ApiContextValue } from "@/api/ApiProvider";
import HomePage from "./page";

vi.mock("@/components/Snowfall", () => ({ Snowfall: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/api/ApiProvider", () => ({ useApi: vi.fn() }));
vi.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ userId: "u_aarav", isAuthenticated: true, sessionVersion: 1 }),
}));

it("evicts a removed membership even when the assignment and an older list arrive late", async () => {
  const client = createFixtureApiClient(() => "u_aarav");
  const bootstrap = await client.getBootstrap();
  vi.mocked(useApi).mockReturnValue({ client, bootstrap } as ApiContextValue);
  const previous = await client.getMeExchanges(bootstrap.season.id);
  const card = await client.getAssignment(previous.exchanges[0]!.id);
  let release!: () => void;
  const delay = new Promise<void>(resolve => { release = resolve; });
  const assignment = vi.spyOn(client, "getAssignment").mockImplementation(async () => {
    await delay;
    return card;
  });
  const { container } = render(<HomePage />);
  fireEvent.click(await screen.findByRole("button", { name: /Winter Hearth Exchange/ }));
  await waitFor(() => expect(assignment).toHaveBeenCalled());
  vi.spyOn(client, "getMeExchanges")
    .mockImplementationOnce(async () => { await delay; return previous; })
    .mockResolvedValue({ ...previous, exchanges: [] });
  fireEvent.focus(window);
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(container.querySelector(".nook-scene-gift")).toBeNull());
  await act(async () => { release(); });
  expect(screen.queryByText("Reveal your recipient")).toBeNull();
  expect(screen.queryByText(/Winter Hearth Exchange/)).toBeNull();
  expect(screen.queryByLabelText("Gift ideas")).toBeNull();
  expect(container.querySelector(".nook-scene-gift")).toBeNull();
});

it("falls back for retired appearance IDs and clears the old scene on a season change", async () => {
  const client = createFixtureApiClient(() => "u_aarav");
  const bootstrap = await client.getBootstrap();
  const data = await client.getMeTree(bootstrap.season.id);
  vi.spyOn(client, "getMeTree").mockResolvedValueOnce({
    ...data, tree: { ...data.tree!, appearance: {
      version: 1, tree: "trees/retired", lights: "original", pet: "none", petName: "", topper: "star", decor: {},
    } },
  });
  vi.mocked(useApi).mockReturnValue({ client, bootstrap } as ApiContextValue);
  const { container, rerender } = render(<HomePage />);
  await screen.findByRole("button", { name: /Winter Hearth Exchange/ });
  expect(container.querySelector(".nook-scene-tree-img")?.getAttribute("src")).toMatch(/spruce/);
  const next = { ...bootstrap, season: { ...bootstrap.season, id: "next" } };
  vi.mocked(useApi).mockReturnValue({ client, bootstrap: next } as ApiContextValue);
  rerender(<HomePage />);
  await screen.findByRole("button", { name: "Grow my seasonal tree" });
  expect(container.querySelector(".nook-scene-gift, .nook-scene-ornament")).toBeNull();
});
