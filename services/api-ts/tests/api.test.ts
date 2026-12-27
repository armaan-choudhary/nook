import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import sharp from "sharp";
import { parse as parseYaml } from "yaml";
import { configure, toFetchHandler, type ApiHandler, type ApiResponse } from "../app.js";
import { LocalFeed, SupabaseRealtimeBroadcaster, recipients } from "../live.js";
import { cleanMedia } from "../media_cleaner.js";
import { SupabaseMediaStorage, type MediaBlobStorage } from "../media.js";
import { SQLiteStore, setWrite, type RecordData, type Writes } from "../storage.js";
import { sha256Hex } from "../trees.js";

class MemoryMediaStorage implements MediaBlobStorage {
  readonly blobs = new Map<string, { bytes: Buffer; contentType: string }>();
  async putClean(key: string, bytes: Buffer, contentType: string): Promise<void> {
    this.blobs.set(key, { bytes: Buffer.from(bytes), contentType });
  }
  async getClean(key: string): Promise<Buffer | null> {
    return this.blobs.get(key)?.bytes ?? null;
  }
  async deleteClean(key: string): Promise<void> {
    this.blobs.delete(key);
  }
}

async function call(
  handler: ApiHandler,
  method: string,
  path: string,
  options: {
    token?: string;
    body?: RecordData | Buffer;
    headers?: Record<string, string>;
    query?: Record<string, string>;
    sourceIp?: string;
  } = {}
): Promise<ApiResponse & { json: RecordData }> {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(options.headers ?? {})) {
    headers[k.toLowerCase()] = v;
  }
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  let body: string | Buffer = "";
  if (Buffer.isBuffer(options.body)) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers["content-type"] = headers["content-type"] ?? "application/json";
    body = JSON.stringify(options.body);
  }
  const res = await handler({
    method,
    path,
    headers,
    query: options.query ?? {},
    body,
    sourceIp: options.sourceIp ?? "198.51.100.10",
  });
  let json: RecordData = {};
  if (!Buffer.isBuffer(res.body) && res.body) {
    json = JSON.parse(res.body) as RecordData;
  }
  return { ...res, json };
}

function makeLocalEnv() {
  const dir = mkdtempSync(join(tmpdir(), "nook-api-test-"));
  const store = new SQLiteStore(join(dir, "db.sqlite"));
  let current = new Date("2026-12-19T10:00:00.000Z");
  const feed = new LocalFeed();
  const tokens: Record<string, string> = {
    tok_owner: "owner-sub",
    tok_a: "a-sub",
    tok_b: "b-sub",
    tok_c: "c-sub",
    tok_d: "d-sub",
  };
  const handler = configure(
    { STAGE: "local", WEB_ORIGIN: "http://localhost:3000" },
    {
      store,
      secret: randomBytes(32),
      identities: tokens,
      clock: () => current,
      localFeed: feed,
    }
  );
  return {
    handler,
    store,
    feed,
    setClock: (iso: string) => {
      current = new Date(iso);
    },
    cleanup: async () => {
      await store.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe("configuration and security boundaries", () => {
  it("fails closed on invalid stages, missing hosted config, and dev flags", () => {
    assert.throws(() => configure({ STAGE: "weird" }), /Unknown STAGE/);
    assert.throws(
      () => configure({ STAGE: "prod", WEB_ORIGIN: "http://localhost:3000" }),
      /Invalid WEB_ORIGIN/
    );
    assert.throws(
      () => configure({ STAGE: "prod", WEB_ORIGIN: "https://nook.example.com" }),
      /Missing hosted settings/
    );
    assert.throws(
      () =>
        configure({
          STAGE: "prod",
          WEB_ORIGIN: "https://nook.example.com",
          DEV_BYPASS: "1",
        }),
      /Development settings forbidden/
    );
  });

  it("redacts unexpected backend errors as 503 TEMPORARILY_UNAVAILABLE", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nook-redact-"));
    const store = new SQLiteStore(join(dir, "db.sqlite"));
    const brokenStore = {
      ...store,
      get: async () => {
        throw new Error("SECRET_DB_PASSWORD_LEAK");
      },
      query: store.query.bind(store),
      snapshot: store.snapshot.bind(store),
      commit: store.commit.bind(store),
    };
    const handler = configure(
      { STAGE: "local", WEB_ORIGIN: "http://localhost:3000" },
      { store: brokenStore, secret: randomBytes(32), identities: { t: "u" } }
    );
    try {
      const res = await call(handler, "GET", "/v1/me", { token: "t" });
      assert.equal(res.statusCode, 503);
      assert.equal(res.json.error.code, "TEMPORARILY_UNAVAILABLE");
      assert.ok(!JSON.stringify(res.json).includes("SECRET_DB_PASSWORD_LEAK"));
    } finally {
      await store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("trees, sealed wishes, privacy, and media", () => {
  it("runs full tree + guest wish + sealing + read + removal + appearance lifecycle", async () => {
    const env = makeLocalEnv();
    try {
      const boot = await call(env.handler, "GET", "/v1/bootstrap");
      assert.equal(boot.statusCode, 200);
      assert.equal(boot.headers["cache-control"], "private, no-store");
      assert.equal(boot.json.capabilities.photoWishes, true);
      assert.equal(boot.json.capabilities.anonymousThreads, true);
      assert.equal(boot.json.capabilities.liveSync, true);

      // Profile
      const prof = await call(env.handler, "GET", "/v1/me", { token: "tok_owner" });
      assert.equal(prof.statusCode, 200);
      assert.equal(prof.json.userId, sha256Hex("owner-sub"));
      const patched = await call(env.handler, "PATCH", "/v1/me", {
        token: "tok_owner",
        body: { displayName: "Aarav", expectedVersion: prof.json.version },
      });
      assert.equal(patched.statusCode, 200);
      assert.equal(patched.json.displayName, "Aarav");

      // Create tree + idempotent replay
      const created = await call(env.handler, "POST", "/v1/trees", {
        token: "tok_owner",
        headers: { "Idempotency-Key": "create-1" },
        body: { seasonId: "winter-2026", styleId: "spruce" },
      });
      assert.equal(created.statusCode, 201);
      const treeId = created.json.id as string;

      const replayed = await call(env.handler, "POST", "/v1/trees", {
        token: "tok_owner",
        headers: { "Idempotency-Key": "create-1" },
        body: { seasonId: "winter-2026", styleId: "spruce" },
      });
      assert.equal(replayed.statusCode, 201);
      assert.equal(replayed.json.id, treeId);

      // Appearance validation
      const customized = await call(env.handler, "PATCH", `/v1/trees/${treeId}`, {
        token: "tok_owner",
        body: {
          styleId: "spruce",
          expectedVersion: created.json.version,
          appearance: {
            version: 1,
            tree: "trees/woodland-fir",
            topper: "toppers/lilac-star",
            pet: "pets/fox",
            petName: "Rusty",
            lights: "candlelight",
            decor: { leftOuter: "decor/snowman" },
          },
        },
      });
      assert.equal(customized.statusCode, 200);
      assert.equal(customized.json.appearance.petName, "Rusty");

      // Issue share link
      const link = await call(env.handler, "POST", `/v1/trees/${treeId}/links`, {
        token: "tok_owner",
        headers: { "Idempotency-Key": "link-1" },
        body: { expectedVersion: customized.json.version },
      });
      assert.equal(link.statusCode, 200);
      const token = (link.json.shareUrl as string).split("#token=")[1]!;

      // Upload image attachment via same-origin staging proxy
      const rawPng = await sharp({
        create: { width: 100, height: 80, channels: 4, background: { r: 100, g: 150, b: 200, alpha: 1 } },
      })
        .png()
        .toBuffer();

      const grant = await call(env.handler, "POST", "/v1/visits/uploads", {
        headers: { "Idempotency-Key": "up-1" },
        body: {
          treeToken: token,
          kind: "image",
          mediaType: "image/png",
          sizeBytes: rawPng.length,
        },
      });
      assert.equal(grant.statusCode, 200);
      assert.ok((grant.json.uploadUrl as string).startsWith("/v1/staging/"));

      const putRes = await call(env.handler, "PUT", grant.json.uploadUrl as string, {
        headers: grant.json.requiredHeaders as Record<string, string>,
        body: rawPng,
      });
      assert.equal(putRes.statusCode, 204);

      const statusRes = await call(env.handler, "POST", "/v1/visits/uploads/status", {
        body: { treeToken: token, mediaId: grant.json.mediaId },
      });
      assert.equal(statusRes.statusCode, 200);
      assert.equal(statusRes.json.state, "approved");

      // Guest submits named wish with attachment
      const wishRes = await call(env.handler, "POST", "/v1/visits/wishes", {
        headers: { "Idempotency-Key": "wish-1" },
        body: {
          treeToken: token,
          styleId: "penguin",
          text: "Happy winter!",
          senderMode: "named",
          senderLabel: "Sam",
          attachments: [grant.json.mediaId],
        },
      });
      assert.equal(wishRes.statusCode, 201);

      // Guest visit MUST NOT expose wish text, wishId, senderLabel, or owner metadata
      const visit = await call(env.handler, "POST", "/v1/visits", {
        body: { token },
      });
      assert.equal(visit.statusCode, 200);
      assert.equal(visit.json.ornaments.length, 1);
      assert.deepEqual(Object.keys(visit.json.ornaments[0]).sort(), [
        "id",
        "placementKey",
        "styleId",
      ]);

      // Owner cannot read sealed wish before revealAt
      const ownerTree = await call(env.handler, "GET", "/v1/me/tree", {
        token: "tok_owner",
        query: { seasonId: "winter-2026" },
      });
      const wishId = ownerTree.json.ornaments[0].wishId as string;
      const sealed = await call(env.handler, "GET", `/v1/trees/${treeId}/wishes/${wishId}`, {
        token: "tok_owner",
      });
      assert.equal(sealed.statusCode, 423);
      assert.equal(sealed.json.error.code, "SEALED");

      // Wishes remain sealed through the winter-2026 countdown until 2026-12-31T18:30:00Z (Jan 1 IST).
      const scheduledReveal = "2026-12-31T18:30:00Z";
      env.setClock("2026-12-25T18:30:00Z");
      const bootstrap = await call(env.handler, "GET", "/v1/bootstrap");
      assert.equal(bootstrap.json.season.wishRevealAt, scheduledReveal);
      const guest = await call(env.handler, "POST", "/v1/visits", { body: { token } });
      assert.equal(guest.json.revealAt, scheduledReveal);
      assert.equal(guest.json.canContribute, true);
      const stillSealed = await call(env.handler, "GET", `/v1/trees/${treeId}/wishes/${wishId}`, {
        token: "tok_owner",
      });
      assert.equal(stillSealed.statusCode, 423);
      assert.equal(stillSealed.json.error.code, "SEALED");

      // Advance past the scheduled New Year reveal instant -> owner opens wish & attachment.
      env.setClock("2027-01-01T10:00:00.000Z");
      const ready = await call(env.handler, "GET", "/v1/me/tree", {
        token: "tok_owner", query: { seasonId: "winter-2026" },
      });
      assert.equal(ready.json.ornaments[0].state, "revealable");
      assert.equal(ready.json.ornaments[0].revealAt, scheduledReveal);
      const other = await call(env.handler, "GET", `/v1/trees/${treeId}/wishes/${wishId}`, { token: "tok_a" });
      assert.notEqual(other.statusCode, 200);
      const opened = await call(env.handler, "GET", `/v1/trees/${treeId}/wishes/${wishId}`, {
        token: "tok_owner",
      });
      assert.equal(opened.statusCode, 200);
      assert.equal(opened.json.text, "Happy winter!");
      assert.equal(opened.json.attachments[0].mediaType, "image/webp");

      const readGrant = await call(
        env.handler,
        "GET",
        `/v1/trees/${treeId}/wishes/${wishId}/attachments/${grant.json.mediaId}`,
        { token: "tok_owner" }
      );
      assert.equal(readGrant.statusCode, 200);
      const readUrl = new URL(readGrant.json.readUrl as string, "http://localhost");
      const mediaBytes = await call(env.handler, "GET", readUrl.pathname, {
        token: "tok_owner",
        query: Object.fromEntries(readUrl.searchParams.entries()),
      });
      assert.equal(mediaBytes.statusCode, 200);
      assert.equal(mediaBytes.headers["content-type"], "image/webp");
      assert.ok(Buffer.isBuffer(mediaBytes.body) && mediaBytes.body.length > 0);

      const normal = await call(env.handler, "GET", "/v1/bootstrap");
      assert.equal(normal.json.season.wishRevealAt, scheduledReveal);

      // Remove ornament + verify clean removal
      const del = await call(
        env.handler,
        "DELETE",
        `/v1/trees/${treeId}/ornaments/${wishRes.json.ornament.id}`,
        {
          token: "tok_owner",
          headers: { "If-Match": String(ownerTree.json.tree.version) },
        }
      );
      assert.equal(del.statusCode, 204);
    } finally {
      await env.cleanup();
    }
  });

  it("strips EXIF metadata and rejects animated/mismatched images", async () => {
    const imgWithExif = await sharp({
      create: { width: 2000, height: 1000, channels: 3, background: { r: 20, g: 40, b: 80 } },
    })
      .withMetadata({ exif: { IFD0: { Artist: "PrivatePerson" } } })
      .jpeg()
      .toBuffer();

    const cleaned = await cleanMedia(imgWithExif, "image/jpeg");
    assert.ok(cleaned);
    assert.equal(cleaned.mediaType, "image/webp");
    const meta = await sharp(cleaned.bytes).metadata();
    assert.equal(meta.width, 1600);
    assert.equal(meta.height, 800);
    assert.equal(meta.exif, undefined);

    // Format mismatch rejected
    const mismatch = await cleanMedia(imgWithExif, "image/png");
    assert.equal(mismatch, null);
  });

  it("works end-to-end with SupabaseMediaStorage adapter in hosted mode", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nook-hosted-media-"));
    const store = new SQLiteStore(join(dir, "db.sqlite"));
    const blobStore = new MemoryMediaStorage();
    const broadcasts: Writes[] = [];
    const now = new Date("2026-12-19T12:00:00.000Z");

    const handler = configure(
      {
        STAGE: "prod",
        WEB_ORIGIN: "https://nook.example.com",
        SUPABASE_URL: "https://demo.supabase.co",
      },
      {
        store,
        secret: randomBytes(32),
        mediaStorage: blobStore,
        verifyToken: async (tok) => (tok === "valid-jwt" ? "uuid-host-1" : null),
        broadcast: async (writes) => {
          broadcasts.push(writes);
        },
      }
    );

    try {
      const fetchHandler = toFetchHandler(handler);
      const bootRes = await fetchHandler(new Request("https://nook.example.com/v1/bootstrap"));
      assert.equal(bootRes.status, 200);
      const boot = (await bootRes.json()) as RecordData;
      assert.equal(boot.capabilities.photoWishes, true);
      assert.equal(boot.capabilities.liveSync, true);
      assert.equal(boot.manifestUrl, "https://nook.example.com/art/manifest.json");

      // Unauthenticated request fails closed
      const unauth = await call(handler, "GET", "/v1/me");
      assert.equal(unauth.statusCode, 401);

      const created = await call(handler, "POST", "/v1/trees", {
        token: "valid-jwt",
        headers: { "Idempotency-Key": "ht1" },
        body: { seasonId: "winter-2026", styleId: "spruce" },
      });
      assert.equal(created.statusCode, 201);
      assert.ok(broadcasts.length >= 1);

      const link = await call(handler, "POST", `/v1/trees/${created.json.id}/links`, {
        token: "valid-jwt",
        headers: { "Idempotency-Key": "hl1" },
        body: { expectedVersion: created.json.version },
      });
      const token = (link.json.shareUrl as string).split("#token=")[1]!;

      const rawPng = await sharp({
        create: { width: 32, height: 32, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } },
      })
        .png()
        .toBuffer();

      const grant = await call(handler, "POST", "/v1/visits/uploads", {
        headers: { "Idempotency-Key": "hu1" },
        body: { treeToken: token, kind: "doodle", mediaType: "image/png", sizeBytes: rawPng.length },
      });
      const put = await call(handler, "PUT", grant.json.uploadUrl as string, {
        headers: grant.json.requiredHeaders as Record<string, string>,
        body: rawPng,
      });
      assert.equal(put.statusCode, 204);
      assert.equal(blobStore.blobs.size, 1);

      // Verify SupabaseMediaStorage URL + headers via mocked fetch
      const calls: Array<{ url: string; method: string; auth: string | null }> = [];
      const supaStorage = new SupabaseMediaStorage({
        supabaseUrl: "https://demo.supabase.co",
        serviceRoleKey: "srv-key",
        bucket: "nook-clean",
        fetchImpl: async (input, init) => {
          const headers = new Headers(init?.headers);
          calls.push({ url: String(input), method: init?.method ?? "GET", auth: headers.get("Authorization") });
          if (init?.method === "GET") return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
          return new Response(null, { status: 200 });
        },
      });
      await supaStorage.putClean("clean/abc", Buffer.from([1, 2, 3]), "image/webp");
      const got = await supaStorage.getClean("clean/abc");
      assert.deepEqual(got, Buffer.from([1, 2, 3]));
      await supaStorage.deleteClean("clean/abc");
      assert.equal(calls.length, 3);
      assert.equal(calls[0]!.url, "https://demo.supabase.co/storage/v1/object/nook-clean/clean/abc");
      assert.equal(calls[0]!.auth, "Bearer srv-key");
      void now;
    } finally {
      await store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("exchanges, threads, and realtime broadcast", () => {
  it("runs draw, assignment isolation, thread messaging, repair, and reveal", async () => {
    const env = makeLocalEnv();
    try {
      const ex = await call(env.handler, "POST", "/v1/exchanges", {
        token: "tok_owner",
        headers: { "Idempotency-Key": "ex1" },
        body: {
          seasonId: "winter-2026",
          name: "Friends 2026",
          budgetMinor: 50000,
          currency: "INR",
          timeZone: "Asia/Kolkata",
          joinUntil: "2026-12-22T00:00:00Z",
          revealAt: "2026-12-25T00:00:00Z",
        },
      });
      assert.equal(ex.statusCode, 201);
      const eid = ex.json.id as string;

      const inv = await call(env.handler, "POST", `/v1/exchanges/${eid}/links`, {
        token: "tok_owner",
        headers: { "Idempotency-Key": "exinv1" },
        body: { expectedVersion: ex.json.version },
      });
      const token = (inv.json.shareUrl as string).split("#token=")[1]!;

      const preview = await call(env.handler, "POST", "/v1/exchange-previews", {
        body: { token },
      });
      assert.equal(preview.statusCode, 200);
      assert.equal(preview.json.canJoin, true);

      for (const [tok, name] of [
        ["tok_a", "Aanya"],
        ["tok_b", "Kabir"],
        ["tok_c", "Dev"],
      ] as const) {
        const joined = await call(env.handler, "POST", "/v1/exchanges/join", {
          token: "tok_a" === tok ? tok : tok,
          headers: { "Idempotency-Key": `join-${tok}` },
          body: { token, displayName: name },
        });
        assert.equal(joined.statusCode, 200);
      }

      const detailBefore = await call(env.handler, "GET", `/v1/exchanges/${eid}`, {
        token: "tok_owner",
      });
      const drawn = await call(env.handler, "POST", `/v1/exchanges/${eid}/draw`, {
        token: "tok_owner",
        headers: { "Idempotency-Key": "draw1" },
        body: { expectedVersion: detailBefore.json.version },
      });
      assert.equal(drawn.statusCode, 200);
      assert.equal(drawn.json.phase, "drawn");

      // Host must never receive full assignment graph
      const detailAfter = await call(env.handler, "GET", `/v1/exchanges/${eid}`, {
        token: "tok_owner",
      });
      assert.equal(detailAfter.json.edges, undefined);

      // Anonymous thread between giver and recipient
      const giving = await call(env.handler, "GET", `/v1/exchanges/${eid}/threads/giving`, {
        token: "tok_owner",
      });
      assert.equal(giving.statusCode, 200);
      const sent = await call(env.handler, "POST", `/v1/exchanges/${eid}/threads/giving`, {
        token: "tok_owner",
        headers: { "Idempotency-Key": "msg1" },
        body: { revision: giving.json.revision, action: "send", text: "Any color preference?" },
      });
      assert.equal(sent.statusCode, 200);
      assert.equal(sent.json.messages.length, 1);

      // Member reveal blocked before revealAt
      const earlyReveal = await call(env.handler, "GET", `/v1/exchanges/${eid}/reveal`, {
        token: "tok_owner",
      });
      assert.equal(earlyReveal.statusCode, 423);

      // Leave causes repair
      const leaving = await call(env.handler, "POST", `/v1/exchanges/${eid}/leave`, {
        token: "tok_b",
        headers: { "Idempotency-Key": "leave-b" },
        body: { expectedVersion: detailAfter.json.version },
      });
      assert.equal(leaving.statusCode, 200);

      // After revealAt, reveal succeeds
      env.setClock("2026-12-26T00:00:00Z");
      const revealed = await call(env.handler, "GET", `/v1/exchanges/${eid}/reveal`, {
        token: "tok_owner",
      });
      assert.equal(revealed.statusCode, 200);
      assert.ok(typeof revealed.json.giverDisplayName === "string");
    } finally {
      await env.cleanup();
    }
  });

  it("broadcasts ONLY opaque nonces to private recipient topics", async () => {
    const writes: Writes = new Map();
    setWrite(writes, ["TREE#t1", "META"], 1, { owner: "uid-owner", secretText: "DO_NOT_LEAK" });
    setWrite(writes, ["EX#e1", "STATE"], 1, { members: { "uid-a": {}, "uid-b": {} } });
    setWrite(writes, ["THREAD#r1", "MESSAGES"], 1, { notify: ["uid-c"], text: "SECRET_MSG" });

    assert.deepEqual([...recipients(writes)].sort(), ["uid-a", "uid-b", "uid-c", "uid-owner"]);

    let capturedUrl = "";
    let capturedBody = "";
    const broadcaster = new SupabaseRealtimeBroadcaster({
      supabaseUrl: "https://demo.supabase.co",
      serviceRoleKey: "srv-secret",
      fetchImpl: async (url, init) => {
        capturedUrl = String(url);
        capturedBody = String(init?.body ?? "");
        return new Response(null, { status: 202 });
      },
    });
    await broadcaster.publish(writes);

    assert.equal(capturedUrl, "https://demo.supabase.co/realtime/v1/api/broadcast");
    assert.ok(!capturedBody.includes("DO_NOT_LEAK"));
    assert.ok(!capturedBody.includes("SECRET_MSG"));
    const parsed = JSON.parse(capturedBody) as {
      messages: Array<{ topic: string; event: string; payload: Record<string, unknown>; private: boolean }>;
    };
    assert.equal(parsed.messages.length, 4);
    for (const msg of parsed.messages) {
      assert.ok(msg.topic.startsWith("nook:"));
      assert.equal(msg.event, "change");
      assert.equal(msg.private, true);
      assert.deepEqual(Object.keys(msg.payload), ["nonce"]);
    }
  });

  it("documents all OpenAPI operations cleanly", async () => {
    const spec = parseYaml(readFileSync("contracts/openapi.yaml", "utf8")) as {
      paths: Record<string, Record<string, unknown>>;
    };
    const ops: Array<[string, string]> = [];
    for (const [p, methods] of Object.entries(spec.paths)) {
      for (const m of Object.keys(methods)) {
        if (["get", "post", "put", "patch", "delete"].includes(m)) {
          ops.push([m.toUpperCase(), p]);
        }
      }
    }
    assert.ok(ops.length >= 40, `Expected >= 40 OpenAPI ops, found ${ops.length}`);
  });
});
