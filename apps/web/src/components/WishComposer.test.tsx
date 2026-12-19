import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HttpNookApiClient, type NookApiClient } from "@/api/client";
import { DEFAULT_SCENE_MANIFEST } from "@/art/manifest";
import type { BootstrapResponse } from "@/contracts/api";
import { WishComposer } from "./WishComposer";

const mockUseApi = vi.fn();
vi.mock("@/api/ApiProvider", () => ({
  useApi: () => mockUseApi(),
}));

function makeClient() {
  return new HttpNookApiClient("https://example.invalid", () => "unused");
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mockUseApi.mockReset();
});

it("retries a lost response with the same key and no anonymous identity or auth header", async () => {
  mockUseApi.mockReturnValue({ client: makeClient() });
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

it("counts down on 429 RATE_LIMITED, keeps the draft, and retries with the same key", async () => {
  mockUseApi.mockReturnValue({ client: makeClient() });
  vi.useFakeTimers();
  try {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    const receipt = { ornament: { id: "o2", placementKey: "slot_02", styleId: "bell" } };
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: "RATE_LIMITED", requestId: "r1", retryable: true, retryAfterSeconds: 3 },
          }),
          { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "3" } }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(receipt), { status: 201 }));
    vi.stubGlobal("fetch", request);
    const success = vi.fn();
    render(
      <WishComposer
        treeOwnerName="Guest tree"
        treeToken="fixture"
        revealAt="2026-12-25T00:00:00Z"
        manifest={DEFAULT_SCENE_MANIFEST}
        supportedOrnamentIds={["bell"]}
        maxWishLength={400}
        maxGuestNameLength={40}
        onCancel={vi.fn()}
        onSuccess={success}
      />
    );
    fireEvent.click(screen.getByRole("radio"));
    fireEvent.click(screen.getByText("Write your wish"));
    fireEvent.change(screen.getByLabelText("Your wish"), { target: { value: "Patient wish" } });
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByText("Preview wish"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Hang on tree" }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByRole("alert").textContent).toBe(
      "Too many wishes right now. You can retry in 3s."
    );
    const retryBtn = screen.getByRole("button", { name: "Retry in 3s" }) as HTMLButtonElement;
    expect(retryBtn.disabled).toBe(true);
    expect(screen.getByText("Patient wish")).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect((screen.getByRole("button", { name: "Retry in 2s" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect((screen.getByRole("button", { name: "Retry in 1s" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    const enabledRetry = screen.getByRole("button", { name: "Retry" }) as HTMLButtonElement;
    expect(enabledRetry.disabled).toBe(false);
    expect(screen.getByRole("alert").textContent).toBe(
      "Too many requests right now. Please wait a moment."
    );

    await act(async () => {
      fireEvent.click(enabledRetry);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(success).toHaveBeenCalledTimes(1);
    const keys = request.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get("Idempotency-Key")
    );
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  } finally {
    vi.useRealTimers();
  }
});

it("re-uploads an expired cached attachment instead of looping on INVALID_INPUT", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const bootstrap = {
    capabilities: { photoWishes: true, voiceNoteWishes: false, doodleWishes: false, anonymousThreads: false, liveSync: false },
    limits: {
      maxOrnamentsPerTree: 40,
      maxWishLength: 400,
      maxGuestNameLength: 40,
      minExchangeMembers: 4,
      maxExchangeMembers: 20,
      refreshSeconds: 30,
      wishMedia: {
        maxAttachmentsPerWish: 1,
        image: { maxCount: 1, maxBytes: 1024 * 1024, allowedMediaTypes: ["image/png"] },
      },
    },
  } as BootstrapResponse;

  const createWishUploadGrant = vi.fn()
    .mockResolvedValueOnce({
      mediaId: "m_old",
      uploadUrl: "/v1/staging/" + "a".repeat(64),
      requiredHeaders: { "Content-Type": "image/png", "Idempotency-Key": "k1" },
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      maxBytes: 1024,
    })
    .mockResolvedValueOnce({
      mediaId: "m_new",
      uploadUrl: "/v1/staging/" + "b".repeat(64),
      requiredHeaders: { "Content-Type": "image/png", "Idempotency-Key": "k2" },
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      maxBytes: 1024,
    });
  const uploadWishMediaBlob = vi.fn().mockResolvedValue(undefined);
  const completeWishUpload = vi.fn()
    .mockResolvedValueOnce({ mediaId: "m_old", state: "approved" })
    .mockResolvedValueOnce({ mediaId: "m_new", state: "approved" });
  const submitWish = vi.fn()
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce({ ornament: { id: "o3", placementKey: "slot_03", styleId: "bell" }, createdAt: "2026-12-20T00:00:00Z" });
  const client = { createWishUploadGrant, uploadWishMediaBlob, completeWishUpload, submitWish } as unknown as NookApiClient;
  mockUseApi.mockReturnValue({ client, bootstrap });

  const success = vi.fn();
  const { container } = render(
    <WishComposer
      treeOwnerName="Guest tree"
      treeToken="fixture"
      revealAt="2026-12-25T00:00:00Z"
      manifest={DEFAULT_SCENE_MANIFEST}
      supportedOrnamentIds={["bell"]}
      maxWishLength={400}
      maxGuestNameLength={40}
      onCancel={vi.fn()}
      onSuccess={success}
    />
  );

  fireEvent.click(screen.getByRole("radio"));
  fireEvent.click(screen.getByText("Write your wish"));
  fireEvent.change(screen.getByLabelText("Your wish"), { target: { value: "Photo wish" } });
  fireEvent.click(screen.getByRole("switch"));
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(fileInput, { target: { files: [new File(["png"], "pic.png", { type: "image/png" })] } });
  fireEvent.click(await screen.findByRole("button", { name: "Attach photo" }));
  fireEvent.click(screen.getByText("Preview wish"));

  fireEvent.click(screen.getByRole("button", { name: "Hang on tree" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
  expect(createWishUploadGrant).toHaveBeenCalledTimes(2);
  expect(submitWish.mock.calls[1]?.[0].attachments).toEqual(["m_new"]);
});
