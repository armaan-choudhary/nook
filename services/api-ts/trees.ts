/**
 * Profile, seasonal tree, and invitation use cases.
 */
import { createHash, createHmac, randomUUID } from "node:crypto";
import catalogueJson from "./catalogue.json" with { type: "json" };
import { Exchanges } from "./exchanges.js";
import { Conflict, setWrite, type RecordData, type Store, type Writes } from "./storage.js";
import { conversation, mailbox } from "./threads.js";
import {
  Problem,
  canonicalJson,
  commandKey,
  fields,
  isPlainObject,
  isValidTimeZone,
  label,
  requireCondition,
  stamp,
  version,
} from "./validation.js";
import { Wishes, wishRevealAt } from "./wishes.js";

const CATALOGUE = catalogueJson as {
  trees: string[];
  pets: string[];
  toppers: string[];
  decor: string[];
  lights: string[];
  anchors: string[];
};

function hexId(): string {
  return randomUUID().replaceAll("-", "");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function validateAppearance(value: unknown): RecordData {
  requireCondition(isPlainObject(value));
  fields(value, "version tree topper pet petName lights decor");
  requireCondition(value.version === 1);
  const checks: Array<[string, string[]]> = [
    ["tree", ["spruce", ...CATALOGUE.trees]],
    ["topper", ["star", "none", ...CATALOGUE.toppers]],
    ["pet", ["tabby", "none", ...CATALOGUE.pets]],
    ["lights", ["original", "off", ...CATALOGUE.lights]],
  ];
  for (const [field, allowed] of checks) {
    requireCondition(allowed.includes(value[field] as string));
  }
  const decor = value.decor;
  requireCondition(isPlainObject(decor));
  const anchorSet = new Set(CATALOGUE.anchors);
  const decorSet = new Set(CATALOGUE.decor);
  const decorValues = new Set<string>();
  for (const [anchor, item] of Object.entries(decor)) {
    requireCondition(anchorSet.has(anchor));
    requireCondition(typeof item === "string" && decorSet.has(item));
    requireCondition(!decorValues.has(item));
    decorValues.add(item);
  }
  const name = label(value.petName, 20, true);
  requireCondition(!name.includes("://"));
  return { ...value, petName: value.pet === "none" ? "" : name };
}

export class Trees {
  readonly season: RecordData;
  readonly exchanges: Exchanges;
  readonly wishes: Wishes;

  constructor(
    private readonly db: Store,
    private readonly secret: Buffer,
    private readonly policy: RecordData,
    private readonly origin: string
  ) {
    this.season = policy.season as RecordData;
    this.exchanges = new Exchanges(db, policy, origin, this.digest);
    this.wishes = new Wishes(db, policy, this.digest);
  }

  readonly digest = (...parts: string[]): string => {
    return createHmac("sha256", this.secret)
      .update(JSON.stringify(parts), "utf8")
      .digest("hex");
  };

  async profile(uid: string, patch?: RecordData): Promise<RecordData> {
    const key = [`USER#${uid}`, "PROFILE"] as const;
    let row = await this.db.get(key);
    if (!row) {
      const writes: Writes = new Map();
      setWrite(writes, key, 0, {
        displayName: "Friend",
        locale: (this.policy.supportedLocales as string[])[0],
        timeZone: this.season.timeZone,
      });
      await this.db.commit(writes);
      row = await this.db.get(key);
      if (!row) {
        throw new Conflict();
      }
    }
    if (patch !== undefined) {
      fields(patch, "expectedVersion", "displayName locale timeZone");
      version(patch, row);
      requireCondition(Object.keys(patch).length > 1);
      if (Object.prototype.hasOwnProperty.call(patch, "displayName")) {
        row.displayName = label(patch.displayName, 40);
      }
      if (Object.prototype.hasOwnProperty.call(patch, "locale")) {
        requireCondition(
          (this.policy.supportedLocales as string[]).includes(patch.locale as string)
        );
        row.locale = patch.locale;
      }
      if (Object.prototype.hasOwnProperty.call(patch, "timeZone")) {
        requireCondition(isValidTimeZone(patch.timeZone));
        row.timeZone = patch.timeZone;
      }
      const writes: Writes = new Map();
      setWrite(writes, key, row.revision as number, row);
      await this.db.commit(writes);
      row.revision = (row.revision as number) + 1;
    }
    return {
      userId: uid,
      activeSeasonId: this.season.id,
      version: row.revision,
      displayName: row.displayName,
      locale: row.locale,
      timeZone: row.timeZone,
    };
  }

  async publicView(tree: RecordData): Promise<RecordData> {
    const prof = await this.profile(tree.owner as string);
    const result: RecordData = {
      displayName: prof.displayName,
      styleId: tree.styleId,
    };
    if (Object.prototype.hasOwnProperty.call(tree, "appearance")) {
      result.appearance = tree.appearance;
    }
    return result;
  }

  async summary(tree: RecordData, now: Date): Promise<RecordData> {
    const active =
      Boolean(tree.active) &&
      typeof tree.expiresAt === "string" &&
      now.getTime() < Date.parse(tree.expiresAt);
    return {
      ...(await this.publicView(tree)),
      id: tree.id,
      seasonId: tree.seasonId,
      version: tree.revision,
      shareActive: active,
      shareExpiresAt: active ? tree.expiresAt : null,
      ornamentCount: tree.count,
    };
  }

  async owned(uid: string, tid: string): Promise<RecordData> {
    const tree = await this.db.get([`TREE#${tid}`, "META"]);
    if (!tree || tree.owner !== uid) {
      throw new Problem();
    }
    return tree;
  }

  async invited(token: unknown, now: Date): Promise<RecordData> {
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
      throw new Problem();
    }
    const link = await this.db.get([`LINK#${this.digest("link", token)}`, "META"]);
    if (
      !link ||
      link.purpose !== "tree" ||
      now.getTime() / 1000 >= (link.expiresAtEpoch as number)
    ) {
      throw new Problem();
    }
    const tree = await this.db.get([`TREE#${link.treeId as string}`, "META"]);
    if (!tree || !tree.active || tree.epoch !== link.epoch) {
      throw new Problem();
    }
    return tree;
  }

  async visit(body: RecordData, now: Date): Promise<RecordData> {
    fields(body, "token", "cursor");
    const tree = await this.invited(body.token, now);
    return {
      ...(await this.publicView(tree)),
      treeId: tree.id,
      canContribute: this.wishes.accepting(tree, now),
      acceptingUntil: tree.cutoff,
      revealAt: wishRevealAt(tree.seasonId, tree.reveal as string, now),
      ornaments: await this.wishes.listing(tree, now, false),
      nextCursor: null,
    };
  }

  async command(
    uid: string,
    tid: string | null,
    revoke: boolean,
    body: RecordData,
    key: string,
    now: Date
  ): Promise<RecordData> {
    commandKey(key);
    const action = tid === null ? "create" : revoke ? "revoke" : "issue";
    const scope = this.digest(
      "receipt",
      uid,
      action,
      tid ?? (this.season.id as string),
      key
    );
    const receiptKey = [`REQUEST#${uid}`, `OP#${scope}`] as const;
    const ownedTree = tid !== null ? await this.owned(uid, tid) : null;
    const old = await this.db.get(receiptKey);
    const replay = old && (old.expiresAtEpoch as number) > now.getTime() / 1000 ? old : null;
    const fingerprint = this.digest("payload", canonicalJson(body));
    if (replay && replay.fingerprint !== fingerprint) {
      throw new Problem(409, "KEY_REUSED");
    }
    const receipt: RecordData = {
      fingerprint,
      expiresAtEpoch: Math.floor(now.getTime() / 1000) + 86400,
    };
    const writes: Writes = new Map();
    setWrite(writes, receiptKey, old ? (old.revision as number) : 0, receipt);

    if (tid === null) {
      fields(body, "seasonId styleId");
      requireCondition(
        body.seasonId === this.season.id &&
          (this.policy.supportedTreeStyles as string[]).includes(body.styleId as string)
      );
      const pointerKey = [`USER#${uid}`, `SEASON#${this.season.id as string}`] as const;
      const existing = await this.db.get(pointerKey);
      let tree: RecordData;
      if (existing) {
        tree = await this.owned(uid, existing.id as string);
      } else {
        if (now.getTime() >= Date.parse(this.season.acceptingWishesUntil as string)) {
          throw new Problem();
        }
        await this.profile(uid);
        const newId = hexId();
        tree = {
          ...body,
          id: newId,
          owner: uid,
          revision: 1,
          active: true,
          epoch: 1,
          count: 0,
          nextSlot: 1,
          cutoff: this.season.acceptingWishesUntil,
          reveal: this.season.wishRevealAt,
          expiresAt: this.season.acceptingWishesUntil,
        };
        const token = this.digest("tree-invite", newId, "1");
        const expiryMs = Date.parse(tree.expiresAt as string);
        setWrite(writes, [`LINK#${this.digest("link", token)}`, "META"], 0, {
          purpose: "tree",
          treeId: newId,
          epoch: 1,
          expiresAtEpoch: Math.floor(expiryMs / 1000),
        });
        setWrite(writes, pointerKey, 0, { id: newId });
        setWrite(writes, [`TREE#${newId}`, "META"], 0, tree);
      }
      if (!replay) {
        receipt.treeId = tree.id;
        await this.db.commit(writes);
      }
      return this.summary(tree, now);
    }

    const tree = ownedTree!;
    fields(body, "expectedVersion");
    let effectiveReceipt = receipt;
    if (replay) {
      if ((replay.epoch as number) > (tree.epoch as number)) {
        throw new Conflict();
      }
      if (replay.epoch !== tree.epoch) {
        throw new Problem(409, "VERSION_CONFLICT");
      }
      effectiveReceipt = replay;
    }

    let result: RecordData;
    if (revoke) {
      if (!replay) {
        version(body, tree);
        tree.epoch = (tree.epoch as number) + 1;
        tree.active = false;
        tree.expiresAt = null;
        effectiveReceipt.epoch = tree.epoch;
        effectiveReceipt.version = (tree.revision as number) + 1;
        setWrite(writes, [`TREE#${tid}`, "META"], tree.revision as number, tree);
      }
      result = { shareActive: false, version: effectiveReceipt.version };
    } else {
      const stillActive =
        Boolean(tree.active) &&
        typeof tree.expiresAt === "string" &&
        now.getTime() < Date.parse(tree.expiresAt);
      let nextExpiresAt = stillActive ? (tree.expiresAt as string) : (tree.cutoff as string);
      const expiryMs = Date.parse(nextExpiresAt);
      if (now.getTime() >= expiryMs) {
        throw new Problem();
      }
      let nextEpoch = tree.epoch as number;
      let nextVersion = effectiveReceipt.version as number | undefined;
      if (!replay) {
        version(body, tree);
        if (!stillActive) {
          nextEpoch += 1;
          tree.epoch = nextEpoch;
          tree.active = true;
          tree.expiresAt = nextExpiresAt;
          nextVersion = (tree.revision as number) + 1;
          setWrite(writes, [`TREE#${tid}`, "META"], tree.revision as number, tree);
        } else {
          nextVersion = tree.revision as number;
        }
        effectiveReceipt.epoch = nextEpoch;
        effectiveReceipt.version = nextVersion;
      } else {
        nextEpoch = effectiveReceipt.epoch as number;
        nextVersion = effectiveReceipt.version as number;
        nextExpiresAt = typeof tree.expiresAt === "string" ? tree.expiresAt : (tree.cutoff as string);
      }
      const token = this.digest("tree-invite", tid, String(nextEpoch));
      const linkKey = [`LINK#${this.digest("link", token)}`, "META"] as const;
      const existingLink = await this.db.get(linkKey);
      if (!existingLink) {
        setWrite(writes, linkKey, 0, {
          purpose: "tree",
          treeId: tid,
          epoch: nextEpoch,
          expiresAtEpoch: Math.floor(expiryMs / 1000),
        });
      }
      result = {
        shareUrl: `${this.origin}/visit#token=${token}`,
        expiresAt: nextExpiresAt,
        version: nextVersion,
      };
    }
    if (!replay) {
      await this.db.commit(writes);
    }
    return result;
  }

  async dispatch(
    method: string,
    path: string,
    subject: string | null,
    body: RecordData,
    query: RecordData,
    key: string,
    clock: () => Date,
    source: string,
    ifMatch: string
  ): Promise<RecordData> {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        const now = clock();
        const media = this.wishes.media;
        if (
          media &&
          method === "POST" &&
          (path === "/v1/visits/uploads" ||
            path === "/v1/visits/uploads/complete" ||
            path === "/v1/visits/uploads/status")
        ) {
          const tree = await this.invited(body.treeToken, now);
          if (!path.endsWith("/status")) {
            commandKey(key);
          }
          if (path.endsWith("/uploads")) {
            if (!this.wishes.accepting(tree, now)) {
              throw new Problem(422, "LIMIT_REACHED");
            }
            return await media.grant(tree, body, key, now);
          }
          return await media.status(tree, body, now);
        }
        if (method === "POST" && path === "/v1/visits/wishes") {
          const tree = await this.invited(body.treeToken, now);
          return await this.wishes.submit(tree, body, key, source, now, clock);
        }
        if (method === "POST" && path === "/v1/visits") {
          return await this.visit(body, now);
        }
        if (method === "POST" && path === "/v1/exchange-previews") {
          return await this.exchanges.preview(body, now);
        }
        if (!subject) {
          throw new Problem(401, "SIGN_IN_REQUIRED");
        }
        const uid = sha256Hex(subject);
        if (path === "/v1/me/mailbox" && method === "GET") {
          return await mailbox(this.db, uid, now);
        }
        const threadMatch = path.match(
          /^\/v1\/exchanges\/([a-f0-9]{32})\/threads\/(giving|receiving)$/
        );
        if (threadMatch && (method === "GET" || method === "POST")) {
          const group = await this.exchanges.state(threadMatch[1]!, uid);
          return await conversation(
            this.db,
            group,
            uid,
            threadMatch[2]!,
            now,
            method === "POST" ? body : null,
            key
          );
        }
        if (path === "/v1/exchanges" && method === "POST") {
          const prof = await this.profile(uid);
          return await this.exchanges.create(uid, prof.displayName as string, body, key, now);
        }
        if (path.startsWith("/v1/exchanges/")) {
          return await this.exchanges.dispatch(method, path, uid, body, key, clock);
        }
        if (path === "/v1/me" && (method === "GET" || method === "PATCH")) {
          return await this.profile(uid, method === "PATCH" ? body : undefined);
        }
        if (method === "GET" && (path === "/v1/me/tree" || path === "/v1/me/exchanges")) {
          fields(query, "seasonId", "cursor");
          requireCondition(query.seasonId === this.season.id);
          if (path.endsWith("exchanges")) {
            return await this.exchanges.listing(uid, query, now);
          }
          const ptr = await this.db.get([`USER#${uid}`, `SEASON#${this.season.id as string}`]);
          const owned = ptr ? await this.owned(uid, ptr.id as string) : null;
          return {
            tree: owned ? await this.summary(owned, now) : null,
            canCreateTree:
              !ptr && now.getTime() < Date.parse(this.season.acceptingWishesUntil as string),
            ornaments: owned ? await this.wishes.listing(owned, now, true) : [],
            nextCursor: null,
          };
        }
        if (method === "POST" && path === "/v1/trees") {
          return await this.command(uid, null, false, body, key, now);
        }
        const attachmentMatch = path.match(
          /^\/v1\/trees\/([a-f0-9]{32})\/wishes\/([a-f0-9]{32})\/attachments\/([a-f0-9]{64})(\/content)?$/
        );
        if (media && method === "GET" && attachmentMatch) {
          const tree = await this.owned(uid, attachmentMatch[1]!);
          const detail = await this.wishes.read(tree, attachmentMatch[2]!, now, null);
          const attachments = (detail.attachments as Array<RecordData> | undefined) ?? [];
          const descriptor = attachments.find((a) => a.id === attachmentMatch[3]);
          if (!descriptor) {
            throw new Problem();
          }
          if (!attachmentMatch[4]) {
            const expiry = Math.floor(now.getTime() / 1000) + 60;
            const signature = this.digest("read", uid, path, String(expiry));
            return {
              readUrl: `${path}/content?until=${expiry}&sig={sig}`.replace("{sig}", signature),
              expiresAt: stamp(new Date(expiry * 1000)),
            };
          }
          const until = String(query.until ?? "");
          const basePath = path.slice(0, -"/content".length);
          if (
            !/^[0-9]{1,12}$/.test(until) ||
            Number(until) <= now.getTime() / 1000 ||
            query.sig !== this.digest("read", uid, basePath, until)
          ) {
            throw new Problem();
          }
          const bytes = await media.readClean(attachmentMatch[3]!, attachmentMatch[2]!);
          if (!bytes) {
            throw new Problem();
          }
          return {
            _binary: bytes,
            _mime: descriptor.mediaType,
          };
        }
        const wishMatch = path.match(
          /^\/v1\/trees\/([a-f0-9]{32})\/wishes\/([a-f0-9]{32})(\/read)?$/
        );
        if (
          wishMatch &&
          ((method === "GET" && !wishMatch[3]) || (method === "POST" && wishMatch[3] === "/read"))
        ) {
          requireCondition(Object.keys(body).length === 0);
          return await this.wishes.read(
            await this.owned(uid, wishMatch[1]!),
            wishMatch[2]!,
            now,
            wishMatch[3] ? key : null
          );
        }
        const removalMatch = path.match(
          /^\/v1\/trees\/([a-f0-9]{32})\/ornaments\/([a-f0-9]{32})$/
        );
        if (removalMatch && method === "DELETE") {
          return await this.wishes.remove(
            await this.owned(uid, removalMatch[1]!),
            removalMatch[2]!,
            ifMatch || String(query.expectedVersion ?? "")
          );
        }
        const treeMatch = path.match(
          /^\/v1\/trees\/([a-f0-9]{32})(\/links(?:\/revoke)?)?$/
        );
        if (treeMatch) {
          const tid = treeMatch[1]!;
          const suffix = treeMatch[2];
          if (method === "POST" && suffix) {
            return await this.command(
              uid,
              tid,
              suffix.endsWith("revoke"),
              body,
              key,
              now
            );
          }
          if (method === "PATCH" && !suffix) {
            const tree = await this.owned(uid, tid);
            fields(body, "styleId expectedVersion", "appearance");
            version(body, tree);
            requireCondition(
              (this.policy.supportedTreeStyles as string[]).includes(body.styleId as string)
            );
            tree.styleId = body.styleId;
            if (Object.prototype.hasOwnProperty.call(body, "appearance")) {
              tree.appearance = validateAppearance(body.appearance);
            }
            const writes: Writes = new Map();
            setWrite(writes, [`TREE#${tid}`, "META"], tree.revision as number, tree);
            await this.db.commit(writes);
            tree.revision = (tree.revision as number) + 1;
            return await this.summary(tree, now);
          }
        }
        throw new Problem();
      } catch (err) {
        if (err instanceof Conflict && attempt < 5) {
          await new Promise((r) => setTimeout(r, 5 * (attempt + 1)));
          continue;
        }
        if (err instanceof Conflict) {
          throw new Problem(409, "VERSION_CONFLICT");
        }
        throw err;
      }
    }
    throw new Problem(409, "VERSION_CONFLICT");
  }
}
