import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HttpNookApiClient } from "@/api/client";
import { DEFAULT_SCENE_MANIFEST } from "@/art/manifest";
import { WishComposer } from "./WishComposer";

vi.mock("@/api/ApiProvider", () => ({
  useApi: () => ({ client: new HttpNookApiClient("https://example.invalid", () => "unused") }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("retries a lost response with the same key and no anonymous identity or auth header", async () => {
  // jsdom does not implement the dialog top layer.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const receipt = { ornament: { id: "o1", placementKey: "slot_01", styleId: "bell" } };
  const request = vi.fn<typeof fetch>()
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(new Response(JSON.stringify(receipt)));
  vi.stubGlobal("fetch", request);
  const success = vi.fn();
  render(<WishComposer treeOwnerName="Guest tree" treeToken="fixture" revealAt="2026-12-25T00:00:00Z"
    manifest={DEFAULT_SCENE_MANIFEST} supportedOrnamentIds={["bell"]}
    maxWishLength={400} maxGuestNameLength={40} onCancel={vi.fn()} onSuccess={success} />);
  fireEvent.click(screen.getByRole("radio"));
  fireEvent.click(screen.getByText("Write your wish"));
  fireEvent.change(screen.getByLabelText("Your wish"), { target: { value: "Warm wishes" } });
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Private" } });
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByText("Preview wish"));
  const send = screen.getByRole("button", { name: "Hang on tree" });
  fireEvent.click(send);
  fireEvent.click(send);
  await screen.findByRole("alert");
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Warm wishes")).toBeTruthy();
  fireEvent.click(screen.getByText("Retry"));
  await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledTimes(2);
  const headers = request.mock.calls.map(([, init]) => new Headers(init?.headers));
  const key = headers[0]?.get("Idempotency-Key");
  expect(key).toBeTruthy();
  expect(headers[1]?.get("Idempotency-Key")).toBe(key);
  for (const [, init] of request.mock.calls) {
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
    expect(JSON.parse(String(init?.body))).toEqual({
      treeToken: "fixture", senderMode: "anonymous", styleId: "bell", text: "Warm wishes",
    });
  }
});
