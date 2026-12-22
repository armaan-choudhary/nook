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

it("allows cross-origin https upload without leaking Authorization", async () => {
  const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchSpy);
  const client = new HttpNookApiClient("https://api.example.com", () => "secret-bearer");
  await client.uploadWishMediaBlob(
    {
      mediaId: "m1",
      uploadUrl: "https://storage.example.supabase.co/storage/v1/object/upload/sign/nook-clean/abc?token=sig",
      requiredHeaders: { "Content-Type": "image/png", Authorization: "Bearer leak" },
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      maxBytes: 1024,
    },
    new Blob(["abc"], { type: "image/png" })
  );
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  const init = fetchSpy.mock.calls[0]?.[1] as RequestInit;
  const headers = new Headers(init.headers);
  expect(headers.get("Authorization")).toBeNull();
  expect(headers.get("Content-Type")).toBe("image/png");
  expect(init.credentials).toBe("omit");
  expect(init.redirect).toBe("error");
});

it("rejects cross-origin http and javascript upload URLs", async () => {
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  const client = new HttpNookApiClient("https://api.example.com", () => "tok");
  for (const uploadUrl of ["http://evil.example.com/upload", "javascript:alert(1)"]) {
    await expect(
      client.uploadWishMediaBlob(
        {
          mediaId: "m1",
          uploadUrl,
          requiredHeaders: { "Content-Type": "image/png" },
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          maxBytes: 1024,
        },
        new Blob(["abc"], { type: "image/png" })
      )
    ).rejects.toMatchObject({ status: 400, code: "INVALID_INPUT" });
  }
  expect(fetchSpy).not.toHaveBeenCalled();
});

it("fetches cross-origin https attachment without Authorization header", async () => {
  const storageUrl = "https://storage.example.supabase.co/storage/v1/object/sign/nook-clean/1?token=sig";
  const fetchSpy = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ readUrl: storageUrl, expiresAt: new Date(Date.now() + 60_000).toISOString(), contentType: "image/png" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    )
    .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "image/png" } }));
  vi.stubGlobal("fetch", fetchSpy);
  const createObjectURL = vi.fn().mockReturnValue("blob:mock-url");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL }));
  const client = new HttpNookApiClient("https://api.example.com", () => "secret-bearer");
  const result = await client.getWishAttachmentReadUrl("t1", "w1", "m1");
  expect(result.readUrl).toBe("blob:mock-url");
  const storageInit = fetchSpy.mock.calls[1]?.[1] as RequestInit;
  expect(storageInit.headers).toBeUndefined();
  expect(storageInit.credentials).toBe("omit");
  expect(storageInit.redirect).toBe("error");
});
