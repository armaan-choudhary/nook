/**
 * Wish media upload grants, validation, synchronous cleaning, and storage adapters.
 * Supports local SQLite BLOB storage (dev/tests/smoke) and Supabase Storage (hosted).
 */
import { createHash } from "node:crypto";
import { cleanMedia } from "./media_cleaner.js";
import {
  Conflict,
  setWrite,
  type RecordData,
  type Store,
  type Writes,
} from "./storage.js";
import {
  Problem,
  canonicalJson,
  fields,
  isStrictInt,
  requireCondition,
  stamp,
} from "./validation.js";

export const MEDIA_LIMITS: RecordData = {
  maxAttachmentsPerWish: 3,
  image: {
    maxCount: 1,
    maxBytes: 3 << 20,
    allowedMediaTypes: ["image/png", "image/jpeg", "image/webp"],
  },
  doodle: {
    maxCount: 1,
    maxBytes: 1 << 20,
    allowedMediaTypes: ["image/png", "image/webp"],
  },
  voiceNote: {
    maxCount: 1,
    maxBytes: 2 << 20,
    allowedMediaTypes: ["audio/webm", "audio/ogg"],
    maxDurationMs: 60_000,
  },
};

export interface MediaBlobStorage {
  putClean(key: string, bytes: Buffer, contentType: string): Promise<void>;
  getClean(key: string): Promise<Buffer | null>;
  deleteClean(key: string): Promise<void>;
}

/**
 * Supabase Storage adapter (private `nook-clean` bucket, service-role only).
 */
export class SupabaseMediaStorage implements MediaBlobStorage {
  private readonly baseUrl: string;
  private readonly serviceRoleKey: string;
  private readonly bucket: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: {
    supabaseUrl: string;
    serviceRoleKey: string;
    bucket: string;
    fetchImpl?: typeof fetch;
  }) {
    this.baseUrl = options.supabaseUrl.replace(/\/+$/, "");
    this.serviceRoleKey = options.serviceRoleKey;
    this.bucket = options.bucket;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private objectUrl(key: string): string {
    const encoded = key.split("/").map(encodeURIComponent).join("/");
    return `${this.baseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${encoded}`;
  }

  async putClean(key: string, bytes: Buffer, contentType: string): Promise<void> {
    const res = await this.fetchImpl(this.objectUrl(key), {
      method: "POST",
      headers: {
        apikey: this.serviceRoleKey,
        Authorization: `Bearer ${this.serviceRoleKey}`,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: new Uint8Array(bytes),
    });
    if (!res.ok) {
      throw new Error(`Storage upload failed (${res.status})`);
    }
  }

  async getClean(key: string): Promise<Buffer | null> {
    const res = await this.fetchImpl(this.objectUrl(key), {
      method: "GET",
      headers: {
        apikey: this.serviceRoleKey,
        Authorization: `Bearer ${this.serviceRoleKey}`,
      },
    });
    if (res.status === 404 || res.status === 400) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`Storage download failed (${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async deleteClean(key: string): Promise<void> {
    try {
      await this.fetchImpl(this.objectUrl(key), {
        method: "DELETE",
        headers: {
          apikey: this.serviceRoleKey,
          Authorization: `Bearer ${this.serviceRoleKey}`,
        },
      });
    } catch {
      // Best-effort deletion; metadata row is already removed.
    }
  }
}

function binding(tree: RecordData): [string, number] {
  return [tree.id as string, tree.epoch as number];
}

function sameBinding(a: unknown, b: [string, number]): boolean {
  return Array.isArray(a) && a.length === 2 && a[0] === b[0] && a[1] === b[1];
}

export class Media {
  constructor(
    private readonly db: Store,
    private readonly digest: (...parts: string[]) => string,
    readonly storage: MediaBlobStorage | null = null
  ) {}

  cleanKey(mid: string): string {
    return `clean/${mid}`;
  }

  async readClean(mid: string, wishId: string): Promise<Buffer | null> {
    const pk = `MEDIA#${mid}`;
    if (this.storage) {
      const meta = await this.db.get([pk, "META"]);
      if (!meta || meta.wishId !== wishId) return null;
      return this.storage.getClean(this.cleanKey(mid));
    }
    const [meta, blob] = await this.db.snapshot([
      [pk, "META"],
      [pk, "CLEAN"],
    ]);
    if (!meta || !blob || meta.wishId !== wishId || typeof blob.bytes !== "string") {
      return null;
    }
    return Buffer.from(blob.bytes, "base64");
  }

  async deleteClean(mid: string): Promise<void> {
    if (this.storage) {
      await this.storage.deleteClean(this.cleanKey(mid));
    }
  }

  async expire(epoch: number): Promise<void> {
    if (!this.db.expireMedia) return;
    const expiredIds = await this.db.expireMedia(epoch);
    if (this.storage) {
      for (const mid of expiredIds) {
        await this.storage.deleteClean(this.cleanKey(mid));
      }
    }
  }

  async grant(
    tree: RecordData,
    body: RecordData,
    key: string,
    now: Date
  ): Promise<RecordData> {
    fields(body, "treeToken kind mediaType sizeBytes", "durationMs");
    const kind = body.kind as string;
    requireCondition(kind === "image" || kind === "voiceNote" || kind === "doodle");
    const limit = MEDIA_LIMITS[kind] as RecordData;
    requireCondition(
      (limit.allowedMediaTypes as string[]).includes(body.mediaType as string) &&
        isStrictInt(body.sizeBytes) &&
        body.sizeBytes > 0 &&
        body.sizeBytes <= (limit.maxBytes as number)
    );
    if (kind === "voiceNote") {
      requireCondition(
        isStrictInt(body.durationMs) && body.durationMs > 0 && body.durationMs <= 60_000
      );
    } else {
      requireCondition(!Object.prototype.hasOwnProperty.call(body, "durationMs"));
    }

    const nowSec = Math.floor(now.getTime() / 1000);
    await this.expire(nowSec);

    const mid = this.digest("upload", tree.id as string, String(tree.epoch), key);
    const metaKey = [`MEDIA#${mid}`, "META"] as const;
    const prior = await this.db.get(metaKey);
    const signature = this.digest(mid, canonicalJson(body));
    let expiry: number;
    if (prior) {
      if (prior.signature !== signature) {
        throw new Problem(409, "KEY_REUSED");
      }
      if (Object.prototype.hasOwnProperty.call(prior, "wishId")) {
        throw new Problem(422, "INVALID_INPUT");
      }
      expiry = prior.expiresAtEpoch as number;
    } else {
      const minute = Math.floor(nowSec / 60);
      const quotaKey = [`LIMIT#${this.digest("media", tree.id as string, String(minute))}`, "COUNT"] as const;
      const count = (await this.db.get(quotaKey)) ?? { count: 0, revision: 0 };
      if ((count.count as number) >= 24) {
        throw new Problem(429, "RATE_LIMITED", 60 - (nowSec % 60));
      }
      const cutoffSec = Math.floor(Date.parse(tree.cutoff as string) / 1000);
      expiry = Math.min(nowSec + 600, cutoffSec);
      const row: RecordData = {
        binding: binding(tree),
        signature,
        expiresAtEpoch: expiry,
        kind,
        mime: body.mediaType,
        size: body.sizeBytes,
        state: "pending",
      };
      const writes: Writes = new Map();
      setWrite(writes, metaKey, 0, row);
      setWrite(writes, quotaKey, count.revision as number, {
        count: (count.count as number) + 1,
        expiresAtEpoch: (minute + 2) * 60,
      });
      await this.db.commit(writes, {
        check: [[`TREE#${tree.id as string}`, "META"], tree.revision as number],
      });
    }

    return {
      mediaId: mid,
      uploadUrl: `/v1/staging/${mid}`,
      maxBytes: body.sizeBytes,
      expiresAt: stamp(new Date(expiry * 1000)),
      requiredHeaders: {
        "Content-Type": body.mediaType,
        "Idempotency-Key": this.digest("put", mid, String(expiry)),
      },
    };
  }

  async get(mid: unknown, now: Date): Promise<RecordData> {
    requireCondition(typeof mid === "string" && /^[0-9a-f]{64}$/.test(mid));
    const row = await this.db.get([`MEDIA#${mid}`, "META"]);
    if (
      !row ||
      Object.prototype.hasOwnProperty.call(row, "wishId") ||
      (row.expiresAtEpoch as number) <= now.getTime() / 1000
    ) {
      throw new Problem(422, "INVALID_INPUT");
    }
    return row;
  }

  async put(
    mid: string,
    raw: Buffer,
    mimeHeader: string,
    key: string,
    clock: () => Date
  ): Promise<void> {
    const row = await this.get(mid, clock());
    const mime = mimeHeader.split(";", 1)[0]!.trim().toLowerCase();
    requireCondition(key === this.digest("put", mid, String(row.expiresAtEpoch)));
    const rawSha = createHash("sha256").update(raw).digest("hex");
    const fingerprint = this.digest("upload", mid, mime, rawSha);
    if (row.state !== "pending") {
      if (row.fingerprint === fingerprint) {
        return;
      }
      throw new Problem(409, "KEY_REUSED");
    }
    requireCondition(mime === row.mime && raw.length === row.size);

    let cleaned;
    try {
      cleaned = await cleanMedia(raw, mime);
    } catch (err) {
      if (err instanceof Error && err.message === "MEDIA_BUSY") {
        throw new Problem(429, "RATE_LIMITED", 3);
      }
      cleaned = null;
    }

    const pk = `MEDIA#${mid}`;
    row.fingerprint = fingerprint;
    row.state = "rejected";
    const writes: Writes = new Map();
    const maxBytes = (MEDIA_LIMITS[row.kind as string] as RecordData).maxBytes as number;
    let storedExternal = false;
    if (cleaned && cleaned.sizeBytes <= maxBytes) {
      const descriptor: RecordData = {
        id: mid,
        kind: row.kind,
        mediaType: cleaned.mediaType,
        sizeBytes: cleaned.sizeBytes,
      };
      if (cleaned.durationMs !== undefined) {
        descriptor.durationMs = cleaned.durationMs;
      }
      row.state = "approved";
      row.descriptor = descriptor;
      if (this.storage) {
        await this.storage.putClean(this.cleanKey(mid), cleaned.bytes, cleaned.mediaType);
        storedExternal = true;
      } else {
        setWrite(writes, [pk, "CLEAN"], 0, { bytes: cleaned.bytes.toString("base64") });
      }
    }
    setWrite(writes, [pk, "META"], row.revision as number, row);

    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const now = clock();
        const tree = await this.db.get([`TREE#${(row.binding as [string, number])[0]}`, "META"]);
        if (
          !tree ||
          !tree.active ||
          !sameBinding(row.binding, binding(tree)) ||
          (row.expiresAtEpoch as number) <= now.getTime() / 1000
        ) {
          throw new Problem();
        }
        try {
          await this.db.commit(writes, {
            check: [[`TREE#${tree.id as string}`, "META"], tree.revision as number],
          });
          return;
        } catch (err) {
          if (err instanceof Conflict && attempt < 3) {
            await new Promise((r) => setTimeout(r, 5 * (attempt + 1)));
            continue;
          }
          throw err;
        }
      }
    } catch (err) {
      if (storedExternal) {
        await this.deleteClean(mid);
      }
      throw err;
    }
  }

  async status(tree: RecordData, body: RecordData, now: Date): Promise<RecordData> {
    fields(body, "treeToken mediaId");
    const row = await this.get(body.mediaId, now);
    requireCondition(sameBinding(row.binding, binding(tree)));
    return { mediaId: body.mediaId, state: row.state };
  }

  async claim(
    tree: RecordData,
    ids: unknown,
    wid: string,
    now: Date,
    writes: Writes
  ): Promise<RecordData[]> {
    const maxCount = MEDIA_LIMITS.maxAttachmentsPerWish as number;
    requireCondition(Array.isArray(ids) && ids.length >= 1 && ids.length <= maxCount);
    const result: RecordData[] = [];
    const kinds = new Set<string>();
    for (const mid of ids) {
      const row = await this.get(mid, now);
      requireCondition(
        row.state === "approved" &&
          sameBinding(row.binding, binding(tree)) &&
          !kinds.has(row.kind as string)
      );
      kinds.add(row.kind as string);
      delete row.expiresAtEpoch;
      delete row.fingerprint;
      row.wishId = wid;
      setWrite(writes, [`MEDIA#${mid as string}`, "META"], row.revision as number, row);
      result.push(row.descriptor as RecordData);
    }
    return result;
  }
}
