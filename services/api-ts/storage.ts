/**
 * Compare-and-swap transactional store shared by local SQLite and hosted Postgres.
 */
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";

export type Key = readonly [pk: string, sk: string];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type RecordData = Record<string, any>;

export interface WriteOp {
  readonly key: Key;
  readonly before: number;
  readonly data: RecordData | null;
}

/**
 * Map of writes keyed by JSON.stringify([pk, sk]) for collision-free key identity.
 * Each write supplies the revision read by the caller (0 means absent, data=null deletes).
 */
export type Writes = Map<string, WriteOp>;

export function writesFrom(entries: Iterable<readonly [Key, number, RecordData | null]>): Writes {
  const map: Writes = new Map();
  for (const [key, before, data] of entries) {
    setWrite(map, key, before, data);
  }
  return map;
}

export function setWrite(writes: Writes, key: Key, before: number, data: RecordData | null): void {
  writes.set(JSON.stringify([key[0], key[1]]), { key, before, data });
}

export function getWrite(writes: Writes, key: Key): WriteOp | undefined {
  return writes.get(JSON.stringify([key[0], key[1]]));
}

export function sortedWrites(writes: Writes): WriteOp[] {
  return [...writes.values()].sort((a, b) => {
    if (a.key[0] !== b.key[0]) return a.key[0] < b.key[0] ? -1 : 1;
    if (a.key[1] !== b.key[1]) return a.key[1] < b.key[1] ? -1 : 1;
    return 0;
  });
}

export class Conflict extends Error {
  constructor(message = "Optimistic concurrency conflict") {
    super(message);
    this.name = "Conflict";
  }
}

export interface CommitOptions {
  check?: readonly [Key, number];
}

export interface Store {
  get(key: Key): Promise<RecordData | null>;
  query(pk: string, prefix: string): Promise<RecordData[]>;
  snapshot(keys: readonly [Key, Key]): Promise<[RecordData | null, RecordData | null]>;
  commit(writes: Writes, options?: CommitOptions): Promise<void>;
  expireMedia?(epoch: number): Promise<string[]>;
  onCommit?: (writes: Writes) => Promise<void> | void;
  close?(): Promise<void>;
}

function escapeGlob(prefix: string): string {
  return prefix.replace(/[*?[\]]/g, (ch) => `[${ch}]`);
}

function escapeLike(prefix: string): string {
  return prefix.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function parseRowData(raw: unknown, revision: unknown): RecordData {
  const obj = typeof raw === "string" ? (JSON.parse(raw) as RecordData) : ({ ...(raw as RecordData) });
  return { ...obj, revision: Number(revision) };
}

export class SQLiteStore implements Store {
  readonly path: string;
  private readonly db: DatabaseSync;
  onCommit?: (writes: Writes) => Promise<void> | void;

  constructor(path: string) {
    this.path = path;
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    }
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS records(pk TEXT NOT NULL, sk TEXT NOT NULL, revision INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(pk, sk))"
    );
  }

  async expireMedia(epoch: number): Promise<string[]> {
    const find = this.db.prepare(
      `SELECT pk FROM records
       WHERE pk GLOB 'MEDIA#*' AND sk = 'META'
         AND json_extract(data, '$.expiresAtEpoch') <= ?`
    );
    const expired = (find.all(epoch) as Array<{ pk: string }>).map((row) => row.pk.slice("MEDIA#".length));
    if (expired.length === 0) return [];
    const del = this.db.prepare("DELETE FROM records WHERE pk = ?");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const mid of expired) {
        del.run(`MEDIA#${mid}`);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return expired;
  }

  async get(key: Key): Promise<RecordData | null> {
    const row = this.db
      .prepare("SELECT revision, data FROM records WHERE pk = ? AND sk = ?")
      .get(key[0], key[1]) as { revision: number; data: string } | undefined;
    return row ? parseRowData(row.data, row.revision) : null;
  }

  async snapshot(keys: readonly [Key, Key]): Promise<[RecordData | null, RecordData | null]> {
    this.db.exec("BEGIN");
    try {
      const stmt = this.db.prepare("SELECT revision, data FROM records WHERE pk = ? AND sk = ?");
      const r0 = stmt.get(keys[0][0], keys[0][1]) as { revision: number; data: string } | undefined;
      const r1 = stmt.get(keys[1][0], keys[1][1]) as { revision: number; data: string } | undefined;
      this.db.exec("COMMIT");
      return [
        r0 ? parseRowData(r0.data, r0.revision) : null,
        r1 ? parseRowData(r1.data, r1.revision) : null,
      ];
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  async query(pk: string, prefix: string): Promise<RecordData[]> {
    const rows = this.db
      .prepare("SELECT revision, data FROM records WHERE pk = ? AND sk GLOB ? ORDER BY sk")
      .all(pk, `${escapeGlob(prefix)}*`) as Array<{ revision: number; data: string }>;
    return rows.map((row) => parseRowData(row.data, row.revision));
  }

  async commit(writes: Writes, options?: CommitOptions): Promise<void> {
    const ordered = sortedWrites(writes);
    const selectRev = this.db.prepare("SELECT revision FROM records WHERE pk = ? AND sk = ?");
    const upsert = this.db.prepare(
      "INSERT OR REPLACE INTO records(pk, sk, revision, data) VALUES (?, ?, ?, ?)"
    );
    const remove = this.db.prepare("DELETE FROM records WHERE pk = ? AND sk = ?");

    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (options?.check) {
        const [checkKey, expected] = options.check;
        const row = selectRev.get(checkKey[0], checkKey[1]) as { revision: number } | undefined;
        if (!row || Number(row.revision) !== expected) {
          throw new Conflict();
        }
      }
      for (const { key, before, data } of ordered) {
        const row = selectRev.get(key[0], key[1]) as { revision: number } | undefined;
        const current = row ? Number(row.revision) : 0;
        if (current !== before) {
          throw new Conflict();
        }
        if (data === null) {
          remove.run(key[0], key[1]);
        } else {
          const next = before + 1;
          upsert.run(key[0], key[1], next, JSON.stringify({ ...data, revision: next }));
        }
      }
      this.db.exec("COMMIT");
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // Transaction may already be rolled back.
      }
      throw err;
    }

    if (this.onCommit) {
      await this.onCommit(writes);
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

export interface PostgresStoreOptions {
  connectionString: string;
  maxPoolSize?: number;
  ssl?: boolean | { rejectUnauthorized: boolean };
}

export class PostgresStore implements Store {
  readonly pool: pg.Pool;
  onCommit?: (writes: Writes) => Promise<void> | void;

  constructor(options: PostgresStoreOptions | pg.Pool) {
    if (options instanceof pg.Pool) {
      this.pool = options;
    } else {
      const isLocal =
        options.connectionString.includes("127.0.0.1") ||
        options.connectionString.includes("localhost");
      const isSupabasePooler =
        options.connectionString.includes(".pooler.supabase.com") ||
        options.connectionString.includes(".supabase.co");
      // Strip sslmode from the URL when we supply an explicit ssl config so pg doesn't override it.
      let connectionString = options.connectionString;
      if (!isLocal && isSupabasePooler && options.ssl === undefined) {
        try {
          const parsed = new URL(connectionString);
          parsed.searchParams.delete("sslmode");
          connectionString = parsed.toString();
        } catch {
          // Leave connectionString as-is if URL parsing fails.
        }
      }
      this.pool = new pg.Pool({
        connectionString,
        max: options.maxPoolSize ?? 5,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 5_000,
        statement_timeout: 10_000,
        ssl:
          options.ssl ??
          (isLocal ? false : isSupabasePooler ? { rejectUnauthorized: false } : { rejectUnauthorized: true }),
      });
    }
  }

  async expireMedia(epoch: number): Promise<string[]> {
    const res = await this.pool.query<{ pk: string }>(
      `DELETE FROM public.nook_records
       WHERE pk IN (
         SELECT pk FROM public.nook_records
         WHERE pk LIKE 'MEDIA#%' AND sk = 'META'
           AND expires_at_epoch IS NOT NULL
           AND expires_at_epoch <= $1
       )
       AND sk = 'META'
       RETURNING pk`,
      [epoch]
    );
    const mids = res.rows.map((row) => row.pk.slice("MEDIA#".length));
    if (mids.length > 0) {
      await this.pool.query(
        `DELETE FROM public.nook_records WHERE pk = ANY($1::text[])`,
        [mids.map((id) => `MEDIA#${id}`)]
      );
    }
    return mids;
  }

  async get(key: Key): Promise<RecordData | null> {
    const res = await this.pool.query<{ revision: string; data: RecordData }>(
      "SELECT revision, data FROM public.nook_records WHERE pk = $1 AND sk = $2",
      [key[0], key[1]]
    );
    const row = res.rows[0];
    return row ? parseRowData(row.data, row.revision) : null;
  }

  async snapshot(keys: readonly [Key, Key]): Promise<[RecordData | null, RecordData | null]> {
    // A single SELECT provides an atomic MVCC snapshot with no session state.
    const res = await this.pool.query<{ pk: string; sk: string; revision: string; data: RecordData }>(
      `SELECT pk, sk, revision, data
       FROM public.nook_records
       WHERE (pk = $1 AND sk = $2) OR (pk = $3 AND sk = $4)`,
      [keys[0][0], keys[0][1], keys[1][0], keys[1][1]]
    );
    const byKey = new Map<string, RecordData>();
    for (const row of res.rows) {
      byKey.set(JSON.stringify([row.pk, row.sk]), parseRowData(row.data, row.revision));
    }
    return [
      byKey.get(JSON.stringify([keys[0][0], keys[0][1]])) ?? null,
      byKey.get(JSON.stringify([keys[1][0], keys[1][1]])) ?? null,
    ];
  }

  async query(pk: string, prefix: string): Promise<RecordData[]> {
    const res = await this.pool.query<{ revision: string; data: RecordData }>(
      `SELECT revision, data
       FROM public.nook_records
       WHERE pk = $1 AND sk LIKE $2 ESCAPE '\\'
       ORDER BY sk`,
      [pk, `${escapeLike(prefix)}%`]
    );
    return res.rows.map((row) => parseRowData(row.data, row.revision));
  }

  async commit(writes: Writes, options?: CommitOptions): Promise<void> {
    const ordered = sortedWrites(writes);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      if (options?.check) {
        const [checkKey, expected] = options.check;
        const res = await client.query<{ revision: string }>(
          "SELECT revision FROM public.nook_records WHERE pk = $1 AND sk = $2 FOR SHARE",
          [checkKey[0], checkKey[1]]
        );
        const row = res.rows[0];
        if (!row || Number(row.revision) !== expected) {
          throw new Conflict();
        }
      }
      for (const { key, before, data } of ordered) {
        if (data === null) {
          const del = await client.query(
            "DELETE FROM public.nook_records WHERE pk = $1 AND sk = $2 AND revision = $3",
            [key[0], key[1], before]
          );
          if (del.rowCount !== 1) {
            throw new Conflict();
          }
        } else if (before === 0) {
          const ins = await client.query(
            `INSERT INTO public.nook_records(pk, sk, revision, data)
             VALUES ($1, $2, 1, $3::jsonb)
             ON CONFLICT (pk, sk) DO NOTHING`,
            [key[0], key[1], JSON.stringify({ ...data, revision: 1 })]
          );
          if (ins.rowCount !== 1) {
            throw new Conflict();
          }
        } else {
          const next = before + 1;
          const upd = await client.query(
            `UPDATE public.nook_records
             SET revision = $3, data = $4::jsonb
             WHERE pk = $1 AND sk = $2 AND revision = $5`,
            [key[0], key[1], next, JSON.stringify({ ...data, revision: next }), before]
          );
          if (upd.rowCount !== 1) {
            throw new Conflict();
          }
        }
      }
      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback failure if connection broke.
      }
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === "40001" || pgCode === "40P01" || pgCode === "23505") {
        throw new Conflict();
      }
      throw err;
    } finally {
      client.release();
    }

    if (this.onCommit) {
      await this.onCommit(writes);
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
