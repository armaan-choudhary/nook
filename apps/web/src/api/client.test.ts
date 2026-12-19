import { afterEach, expect, it, vi } from "vitest";
import { ApiError, HttpNookApiClient } from "./client";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("throws ApiError instead of SyntaxError on non-JSON 502 responses", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>502</html>", { status: 502 })));
  const client = new HttpNookApiClient("https://api.example.com", () => "tok");
  await expect(client.getBootstrap()).rejects.toMatchObject({
    name: "ApiError",
    status: 502,
    code: "TEMPORARILY_UNAVAILABLE",
    retryable: true,
  });
});

it("preserves VERSION_CONFLICT error code on uploadWishMediaBlob 409", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: "VERSION_CONFLICT", requestId: "req1", retryable: false } }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      )
    )
  );
  const client = new HttpNookApiClient("https://api.example.com", () => "tok");
  const err = await client
    .uploadWishMediaBlob(
      {
        mediaId: "m1",
        uploadUrl: "/v1/staging/" + "0".repeat(64),
        requiredHeaders: { "Content-Type": "image/png", "Idempotency-Key": "k1" },
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        maxBytes: 1024,
      },
      new Blob(["abc"], { type: "image/png" })
    )
    .catch((e) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect(err.code).toBe("VERSION_CONFLICT");
  expect(err.requestId).toBe("req1");
});

it("invokes onUnauthorized on 401 SIGN_IN_REQUIRED for matching token", async () => {
  const onUnauthorized = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: "SIGN_IN_REQUIRED", requestId: "r1", retryable: false } }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    )
  );
  const client = new HttpNookApiClient("https://api.example.com", () => "expired", onUnauthorized);
  await expect(client.getMe()).rejects.toMatchObject({ status: 401, code: "SIGN_IN_REQUIRED" });
  expect(onUnauthorized).toHaveBeenCalledTimes(1);
});
