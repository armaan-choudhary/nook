/**
 * Only an authorized post-reveal read fetches the private wish row.
 */
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import type { Media } from "./media.js";
import { Conflict, setWrite, type RecordData, type Store, type Writes } from "./storage.js";
import {
  Problem,
  canonicalJson,
  commandKey,
  fields,
  label,
  requireCondition,
  stamp,
  wishText,
} from "./validation.js";

// Temporary winter-2026 test window. Keep persisted dates and the submission cutoff intact.
export function wishRevealAt(seasonId: unknown, scheduled: string, now: Date): string {
  const testStart = "2026-12-25T18:30:00Z"; // Dec 26, midnight IST
  if (seasonId === "winter-2026" && scheduled === "2026-12-31T18:30:00Z" &&
      now.getTime() >= Date.parse(testStart) && now.getTime() < Date.parse(scheduled)) {
    return testStart;
  }
  return scheduled;
}

function hexId(): string {
  return randomUUID().replaceAll("-", "");
}

function decoration(row: RecordData): RecordData {
  return {
    id: row.id,
    styleId: row.styleId,
    placementKey: row.placementKey,
  };
}

function subnetPrefix(source: string): string {
  if (source === "unknown") return "unknown";
  const version = isIP(source);
  if (version === 4) {
    const parts = source.split(".");
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (version === 6) {
    const expanded = expandIpv6(source);
    if (!expanded) return source;
    return `${expanded.slice(0, 4).join(":")}::/64`;
  }
  return source;
}

function expandIpv6(ip: string): string[] | null {
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;
  const full = [...left, ...Array<string>(missing).fill("0"), ...right];
  if (full.length !== 8) return null;
  return full.map((g) => g.padStart(4, "0").toLowerCase());
}

export class Wishes {
  media: Media | null = null;
  private readonly limits: RecordData;
  private readonly styles: string[];

  constructor(
    private readonly db: Store,
    policy: RecordData,
    private readonly digest: (...parts: string[]) => string
  ) {
    this.limits = policy.limits as RecordData;
    this.styles = policy.supportedOrnamentIds as string[];
  }

  accepting(tree: RecordData, now: Date): boolean {
    return (
      now.getTime() < Date.parse(tree.cutoff as string) &&
      (tree.count as number) < (this.limits.maxOrnamentsPerTree as number)
    );
  }

  async listing(tree: RecordData, now: Date, owner: boolean): Promise<RecordData[]> {
    const pk = `TREE#${tree.id as string}`;
    const rows = await this.db.query(pk, "ORN#");
    // A rotation, submission or removal during the query requires a fresh projection.
    const current = await this.db.get([pk, "META"]);
    if (!current || current.revision !== tree.revision) {
      throw new Conflict();
    }
    rows.sort((a, b) => (a.slot as number) - (b.slot as number));
    if (!owner) {
      return rows.map((row) => decoration(row));
    }
    const revealAt = wishRevealAt(tree.seasonId, tree.reveal as string, now);
    const sealed = now.getTime() < Date.parse(revealAt);
    return rows.map((row) => {
      const item: RecordData = {
        ...decoration(row),
        createdAt: row.createdAt,
        wishId: row.wishId,
        senderLabel: Object.prototype.hasOwnProperty.call(row, "senderLabel")
          ? row.senderLabel
          : null,
        isAnonymous: !Object.prototype.hasOwnProperty.call(row, "senderLabel"),
        revealAt,
        state: sealed ? "sealed" : row.openedAt ? "opened" : "revealable",
      };
      if (Array.isArray(row.attachments)) {
        item.attachmentKinds = (row.attachments as Array<{ kind: string }>).map((a) => a.kind);
      }
      return item;
    });
  }

  private async quotas(
    writes: Writes,
    tree: RecordData,
    source: string,
    now: Date
  ): Promise<void> {
    const prefix = subnetPrefix(source);
    const nowSec = Math.floor(now.getTime() / 1000);
    const minute = Math.floor(nowSec / 60);
    const checks: Array<[string, string, number]> = [
      ["source", prefix, 8],
      ["invite", `${tree.id as string}:${String(tree.epoch)}`, 16],
      ["tree", tree.id as string, 24],
    ];
    for (const [scope, value, limit] of checks) {
      const key = [`LIMIT#${this.digest(scope, value, String(minute))}`, "COUNT"] as const;
      const prior = await this.db.get(key);
      const count = prior ? (prior.count as number) : 0;
      if (count >= limit) {
        throw new Problem(429, "RATE_LIMITED", (minute + 1) * 60 - nowSec);
      }
      setWrite(writes, key, prior ? (prior.revision as number) : 0, {
        count: count + 1,
        expiresAtEpoch: (minute + 2) * 60,
      });
    }
  }

  async submit(
    tree: RecordData,
    body: RecordData,
    key: string,
    source: string,
    now: Date,
    clock: () => Date
  ): Promise<RecordData> {
    commandKey(key);
    fields(
      body,
      "treeToken styleId text senderMode",
      this.media ? "senderLabel attachments" : "senderLabel"
    );
    const pk = `TREE#${tree.id as string}`;
    const scope = this.digest("wish", tree.id as string, String(tree.epoch), key);
    const receiptKey = [`REQUEST#${scope}`, "SUBMIT"] as const;
    const payload = canonicalJson(body);
    const fingerprint = `v2:${this.digest("wish-body", scope, payload)}`;
    const prior = await this.db.get(receiptKey);
    if (prior && (prior.expiresAtEpoch as number) > now.getTime() / 1000) {
      const expected = String(prior.fingerprint).startsWith("v2:")
        ? fingerprint
        : this.digest("wish-body", payload);
      if (prior.fingerprint !== expected) {
        throw new Problem(409, "KEY_REUSED");
      }
      const receipt = prior.receipt as RecordData;
      const ornament = receipt.ornament as RecordData;
      if (!(await this.db.get([pk, `ORN#${ornament.id as string}`]))) {
        throw new Problem();
      }
      return receipt;
    }

    requireCondition(this.styles.includes(body.styleId as string));
    const text = wishText(body.text, this.limits.maxWishLength as number);
    requireCondition(body.senderMode === "named" || body.senderMode === "anonymous");
    if (!this.accepting(tree, now)) {
      throw new Problem(422, "LIMIT_REACHED");
    }

    const oid = hexId();
    const wid = hexId();
    const slot = tree.nextSlot as number;
    const ornament: RecordData = {
      id: oid,
      wishId: wid,
      styleId: body.styleId,
      placementKey: `slot_${String(slot).padStart(2, "0")}`,
      slot,
      createdAt: stamp(now),
    };
    if (body.senderMode === "named") {
      ornament.senderLabel = label(
        body.senderLabel,
        this.limits.maxGuestNameLength as number
      );
    } else {
      requireCondition(!Object.prototype.hasOwnProperty.call(body, "senderLabel"));
    }

    const receipt: RecordData = {
      ornament: decoration(ornament),
      createdAt: ornament.createdAt,
    };
    tree.count = (tree.count as number) + 1;
    tree.nextSlot = slot + 1;

    const writes: Writes = new Map();
    setWrite(writes, [pk, "META"], tree.revision as number, tree);
    setWrite(writes, [pk, `ORN#${oid}`], 0, ornament);
    setWrite(writes, [pk, `WISH#${wid}`], 0, { ornamentId: oid, text });
    setWrite(writes, receiptKey, prior ? (prior.revision as number) : 0, {
      receipt,
      fingerprint,
      expiresAtEpoch: Math.floor(now.getTime() / 1000) + 86400,
    });

    if (Object.prototype.hasOwnProperty.call(body, "attachments") && this.media) {
      ornament.attachments = await this.media.claim(tree, body.attachments, wid, now, writes);
    }
    await this.quotas(writes, tree, source, now);

    // Storage lookups can straddle a cutoff or a quota window.
    const commitTime = clock();
    if (commitTime.getTime() >= Date.parse(tree.cutoff as string)) {
      throw new Problem();
    }
    if (Math.floor(commitTime.getTime() / 60_000) !== Math.floor(now.getTime() / 60_000)) {
      throw new Conflict();
    }
    if (Array.isArray(ornament.attachments) && this.media) {
      for (const attachment of ornament.attachments as Array<{ id: string }>) {
        await this.media.get(attachment.id, commitTime);
      }
    }
    await this.db.commit(writes);
    return receipt;
  }

  async read(
    tree: RecordData,
    wid: string,
    now: Date,
    key: string | null
  ): Promise<RecordData> {
    const revealAt = wishRevealAt(tree.seasonId, tree.reveal as string, now);
    if (now.getTime() < Date.parse(revealAt)) {
      throw new Problem(423, "SEALED");
    }
    const pk = `TREE#${tree.id as string}`;
    const wish = await this.db.get([pk, `WISH#${wid}`]);
    if (!wish) {
      throw new Problem();
    }
    const ornamentKey = [pk, `ORN#${wish.ornamentId as string}`] as const;
    const row = await this.db.get(ornamentKey);
    if (!row || row.wishId !== wid) {
      throw new Problem();
    }
    if (key !== null) {
      commandKey(key);
      if (!Object.prototype.hasOwnProperty.call(row, "openedAt")) {
        row.openedAt = stamp(now);
        const writes: Writes = new Map();
        setWrite(writes, ornamentKey, row.revision as number, row);
        await this.db.commit(writes);
      }
      return { openedAt: row.openedAt };
    }
    const result: RecordData = {
      wishId: wid,
      ornamentId: row.id,
      text: wish.text,
      revealAt,
      senderLabel: Object.prototype.hasOwnProperty.call(row, "senderLabel")
        ? row.senderLabel
        : null,
      isAnonymous: !Object.prototype.hasOwnProperty.call(row, "senderLabel"),
      openedAt: Object.prototype.hasOwnProperty.call(row, "openedAt") ? row.openedAt : null,
    };
    if (Object.prototype.hasOwnProperty.call(row, "attachments")) {
      result.attachments = row.attachments;
    }
    return result;
  }

  async remove(tree: RecordData, oid: string, match: string): Promise<RecordData> {
    const normalized = match.trim().replace(/^W\//, "").replace(/^"(.*)"$/, "$1").trim();
    requireCondition(/^[0-9]+$/.test(normalized));
    if (normalized !== String(tree.revision)) {
      throw new Problem(409, "VERSION_CONFLICT");
    }
    const pk = `TREE#${tree.id as string}`;
    const row = await this.db.get([pk, `ORN#${oid}`]);
    if (!row) {
      throw new Problem();
    }
    tree.count = (tree.count as number) - 1;
    const writes: Writes = new Map();
    setWrite(writes, [pk, "META"], tree.revision as number, tree);
    setWrite(writes, [pk, `ORN#${oid}`], row.revision as number, null);
    // WISH rows are immutable once created. Delete at revision 1 without loading the text.
    setWrite(writes, [pk, `WISH#${row.wishId as string}`], 1, null);

    const attachments = (row.attachments as Array<{ id: string }> | undefined) ?? [];
    const externalCleanIds: string[] = [];
    for (const attachment of attachments) {
      const mediaPk = `MEDIA#${attachment.id}`;
      const meta = await this.db.get([mediaPk, "META"]);
      if (!meta || meta.wishId !== row.wishId) {
        throw new Problem();
      }
      setWrite(writes, [mediaPk, "META"], meta.revision as number, null);
      if (!this.media || !this.media.storage) {
        // Local CLEAN rows are immutable once written; delete at revision 1.
        setWrite(writes, [mediaPk, "CLEAN"], 1, null);
      } else {
        externalCleanIds.push(attachment.id);
      }
    }
    await this.db.commit(writes);
    if (this.media && this.media.storage) {
      for (const mid of externalCleanIds) {
        await this.media.deleteClean(mid);
      }
    }
    return {};
  }
}
