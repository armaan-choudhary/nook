import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import {
  Conflict,
  PostgresStore,
  SQLiteStore,
  setWrite,
  type Store,
  type Writes,
} from "../storage.js";

function runStoreSuite(name: string, makeStore: () => Promise<{ store: Store; cleanup: () => Promise<void> }>) {
  describe(`Store contract (${name})`, () => {
    it("supports get, prefix-ordered query, and metacharacter escaping", async () => {
      const { store, cleanup } = await makeStore();
      const pk = `TREE#${randomUUID()}`;
      try {
        assert.equal(await store.get([pk, "META"]), null);

        const writes: Writes = new Map();
        setWrite(writes, [pk, "ORN#02"], 0, { slot: 2 });
        setWrite(writes, [pk, "ORN#01"], 0, { slot: 1 });
        setWrite(writes, [pk, "ORN_X"], 0, { slot: 99 });
        setWrite(writes, [pk, "ORN%Y"], 0, { slot: 100 });
        setWrite(writes, [pk, "WISH#01"], 0, { text: "secret" });
        await store.commit(writes);

        const meta = await store.get([pk, "ORN#01"]);
        assert.deepEqual(meta, { slot: 1, revision: 1 });

        const ornaments = await store.query(pk, "ORN#");
        assert.deepEqual(
          ornaments.map((r) => r.slot),
          [1, 2]
        );

        const percent = await store.query(pk, "ORN%");
        assert.deepEqual(
          percent.map((r) => r.slot),
          [100]
        );

        const underscore = await store.query(pk, "ORN_");
        assert.deepEqual(
          underscore.map((r) => r.slot),
          [99]
        );
      } finally {
        await cleanup();
      }
    });

    it("supports atomic snapshots, CAS updates, checks, deletes, and conflicts", async () => {
      const { store, cleanup } = await makeStore();
      const pk = `EX#${randomUUID()}`;
      let committedEvents = 0;
      store.onCommit = () => {
        committedEvents += 1;
      };
      try {
        const w1: Writes = new Map();
        setWrite(w1, [pk, "STATE"], 0, { phase: "open" });
        setWrite(w1, [pk, "LIST#a"], 0, { ideas: "books" });
        await store.commit(w1);
        assert.equal(committedEvents, 1);

        const [s0, s1] = await store.snapshot([
          [pk, "STATE"],
          [pk, "LIST#a"],
        ]);
        assert.deepEqual(s0, { phase: "open", revision: 1 });
        assert.deepEqual(s1, { ideas: "books", revision: 1 });

        // Duplicate insert must conflict and not fire onCommit.
        const dup: Writes = new Map();
        setWrite(dup, [pk, "STATE"], 0, { phase: "oops" });
        await assert.rejects(() => store.commit(dup), Conflict);
        assert.equal(committedEvents, 1);

        // Check mismatch must conflict.
        const badCheck: Writes = new Map();
        setWrite(badCheck, [pk, "LIST#a"], 1, { ideas: "mug" });
        await assert.rejects(
          () => store.commit(badCheck, { check: [[pk, "STATE"], 2] }),
          Conflict
        );
        assert.equal(committedEvents, 1);

        // Valid update with check succeeds and bumps revision.
        const okCheck: Writes = new Map();
        setWrite(okCheck, [pk, "LIST#a"], 1, { ideas: "tea" });
        await store.commit(okCheck, { check: [[pk, "STATE"], 1] });
        assert.equal((await store.get([pk, "LIST#a"]))?.revision, 2);

        // Delete with wrong revision conflicts.
        const badDel: Writes = new Map();
        setWrite(badDel, [pk, "LIST#a"], 1, null);
        await assert.rejects(() => store.commit(badDel), Conflict);

        // Delete with matching revision removes row.
        const okDel: Writes = new Map();
        setWrite(okDel, [pk, "LIST#a"], 2, null);
        await store.commit(okDel);
        assert.equal(await store.get([pk, "LIST#a"]), null);
      } finally {
        await cleanup();
      }
    });

    it("serializes concurrent CAS writers so exactly one succeeds", async () => {
      const { store, cleanup } = await makeStore();
      const pk = `TREE#${randomUUID()}`;
      try {
        const init: Writes = new Map();
        setWrite(init, [pk, "META"], 0, { count: 0 });
        await store.commit(init);

        const attempts = await Promise.allSettled(
          Array.from({ length: 8 }, (_, idx) => {
            const w: Writes = new Map();
            setWrite(w, [pk, "META"], 1, { count: idx + 1 });
            return store.commit(w);
          })
        );
        const fulfilled = attempts.filter((r) => r.status === "fulfilled");
        const rejected = attempts.filter((r) => r.status === "rejected");
        assert.equal(fulfilled.length, 1);
        assert.equal(rejected.length, 7);
        for (const r of rejected) {
          assert.ok(r.reason instanceof Conflict);
        }
        assert.equal((await store.get([pk, "META"]))?.revision, 2);
      } finally {
        await cleanup();
      }
    });

    it("expires old MEDIA# records without deleting active or claimed media", async () => {
      const { store, cleanup } = await makeStore();
      const suffix = randomUUID().replaceAll("-", "");
      const expiredPk = `MEDIA#exp${suffix}`;
      const livePk = `MEDIA#live${suffix}`;
      const claimedPk = `MEDIA#claim${suffix}`;
      try {
        const w: Writes = new Map();
        setWrite(w, [expiredPk, "META"], 0, { expiresAtEpoch: 100, state: "approved" });
        setWrite(w, [expiredPk, "CLEAN"], 0, { bytes: "abc" });
        setWrite(w, [livePk, "META"], 0, { expiresAtEpoch: 500, state: "pending" });
        setWrite(w, [claimedPk, "META"], 0, { wishId: "w1", state: "approved" });
        setWrite(w, [claimedPk, "CLEAN"], 0, { bytes: "xyz" });
        await store.commit(w);

        const expired = await store.expireMedia!(200);
        assert.ok(expired.includes(`exp${suffix}`));
        assert.equal(await store.get([expiredPk, "META"]), null);
        assert.equal(await store.get([expiredPk, "CLEAN"]), null);
        assert.notEqual(await store.get([livePk, "META"]), null);
        assert.notEqual(await store.get([claimedPk, "META"]), null);
        assert.notEqual(await store.get([claimedPk, "CLEAN"]), null);
      } finally {
        await cleanup();
      }
    });
  });
}

runStoreSuite("SQLite", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nook-sqlite-test-"));
  const store = new SQLiteStore(join(dir, "test.sqlite"));
  return {
    store,
    cleanup: async () => {
      await store.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
});

const pgUrl = process.env.NOOK_TEST_PG_URL;
if (pgUrl) {
  runStoreSuite("Postgres", async () => {
    const store = new PostgresStore({ connectionString: pgUrl, maxPoolSize: 6 });
    return {
      store,
      cleanup: async () => {
        await store.pool.query("DELETE FROM public.nook_records");
        await store.close();
      },
    };
  });
} else {
  describe("Store contract (Postgres)", () => {
    it.skip("set NOOK_TEST_PG_URL to run Postgres integration tests", () => {});
  });
}
