/**
 * Private Secret Santa groups. Membership pointers locate state but never grant access.
 */
import { randomUUID } from "node:crypto";
import * as assignments from "./assignments.js";
import { DEFAULT_LIMITS, InvalidDraw, normalizeExclusions } from "./matching.js";
import {
  Conflict,
  getWrite,
  setWrite,
  type Key,
  type RecordData,
  type Store,
  type Writes,
} from "./storage.js";
import {
  Problem,
  canonicalJson,
  commandKey,
  fields,
  isStrictInt,
  isValidTimeZone,
  label,
  parseInstant,
  requireCondition,
  version,
} from "./validation.js";

const GIFTS = ["cranberry", "pine", "frost", "lilac", "kraft"] as const;

function hexId(): string {
  return randomUUID().replaceAll("-", "");
}

function stateKey(eid: string): Key {
  return [`EX#${eid}`, "STATE"];
}

function pointerKey(uid: string, eid: string): Key {
  return [`USER#${uid}`, `MEMBER#${eid}`];
}

function wishlistKey(eid: string, mid: string): Key {
  return [`EX#${eid}`, `LIST#${mid}`];
}

function pick(row: RecordData, names: string): RecordData {
  const out: RecordData = {};
  for (const name of names.split(" ")) {
    if (Object.prototype.hasOwnProperty.call(row, name)) {
      out[name] = row[name];
    }
  }
  return out;
}

function roleOf(group: RecordData, uid: string): string {
  return uid === group.host ? "host" : "member";
}

function summary(group: RecordData, uid: string, now: Date): RecordData {
  return {
    ...pick(group, "id seasonId name giftStyleId phase budgetMinor currency revealAt"),
    role: roleOf(group, uid),
    phase: assignments.exchangePhase(group, now),
    needsReview:
      group.phase === "drawn" && Boolean(assignments.ownEdge(group, uid).needsReview),
    version: group.revision,
  };
}

function detail(group: RecordData, uid: string, now: Date): RecordData {
  const phase = assignments.exchangePhase(group, now);
  const actions: string[] = phase === "revealed" ? [] : ["leave"];
  const joining = phase === "open" && now.getTime() < parseInstant(group.joinUntil).getTime();
  if (uid === group.host) {
    if (phase === "open" || phase === "paused") actions.push("end");
    if (joining) actions.push("invite");
    if (joining && group.active) actions.push("revokeInvite");
    if (phase === "open" && now.getTime() < parseInstant(group.revealAt).getTime()) {
      actions.push("editRules");
      const memberCount = Object.keys(group.members as Record<string, unknown>).length;
      if (memberCount >= (group.policy as RecordData).minExchangeMembers) {
        actions.push("draw");
      }
    }
  }
  if (
    (phase === "open" || phase === "drawn") &&
    now.getTime() < parseInstant(group.revealAt).getTime()
  ) {
    actions.push("editWishlist");
  }
  if (phase === "drawn" || phase === "revealed") {
    actions.push("viewAssignment");
    const own = assignments.ownEdge(group, uid);
    if (phase === "revealed") {
      actions.push("reveal");
    } else if (!own.locked) {
      actions.push("lock");
    } else if (!own.purchased) {
      actions.push("purchase");
    }
  }
  const members = group.members as Record<string, RecordData>;
  const roster = Object.entries(members).map(([user, member]) => ({
    rosterId: member.id,
    displayName: member.displayName,
    role: roleOf(group, user),
    isSelf: user === uid,
  }));
  return {
    ...pick(
      summary(group, uid, now),
      "id seasonId name phase budgetMinor currency revealAt role needsReview version"
    ),
    ...pick(group, "challenge timeZone joinUntil"),
    shareActive: joining && Boolean(group.active),
    allowedActions: actions,
    roster,
  };
}

function addMember(group: RecordData, uid: string, name: string, writes: Writes): void {
  const mid = hexId();
  const members = group.members as Record<string, RecordData>;
  members[uid] = {
    id: mid,
    displayName: name,
    order: group.nextOrder,
  };
  group.nextOrder = (group.nextOrder as number) + 1;
  setWrite(writes, pointerKey(uid, group.id as string), 0, {
    id: group.id,
    member: mid,
    seasonId: group.seasonId,
  });
  setWrite(writes, wishlistKey(group.id as string, mid), 0, {
    ideas: "",
    dislikes: "",
    city: "",
  });
}

export class Exchanges {
  constructor(
    private readonly db: Store,
    private readonly policy: RecordData,
    private readonly origin: string,
    private readonly digest: (...parts: string[]) => string
  ) {}

  private async receipt(
    uid: string,
    action: string,
    key: string,
    body: RecordData,
    now: Date,
    writes: Writes
  ): Promise<{ scope: string; prior: RecordData | null }> {
    commandKey(key);
    const scope = this.digest("exchange", uid, action, key);
    const rk: Key = [`REQUEST#${uid}`, `OP#${scope}`];
    const old = await this.db.get(rk);
    const fingerprint = this.digest("payload", canonicalJson(body));
    if (old && (old.expiresAtEpoch as number) > now.getTime() / 1000) {
      if (old.fingerprint !== fingerprint) {
        throw new Problem(409, "KEY_REUSED");
      }
      return { scope, prior: old };
    }
    const receipt: RecordData = {
      fingerprint,
      expiresAtEpoch: Math.floor(now.getTime() / 1000) + 86400,
    };
    setWrite(writes, rk, old ? (old.revision as number) : 0, receipt);
    return { scope, prior: null };
  }

  async state(eid: string, uid?: string): Promise<RecordData> {
    const group = await this.db.get(stateKey(eid));
    if (
      !group ||
      group.phase === "ended" ||
      (uid !== undefined &&
        !Object.prototype.hasOwnProperty.call(group.members as Record<string, unknown>, uid))
    ) {
      throw new Problem();
    }
    return group;
  }

  async create(
    uid: string,
    name: string,
    body: RecordData,
    key: string,
    now: Date
  ): Promise<RecordData> {
    const writes: Writes = new Map();
    const { scope, prior } = await this.receipt(uid, "create", key, body, now, writes);
    if (prior) {
      return summary(await this.state(prior.eid as string, uid), uid, now);
    }
    fields(
      body,
      "seasonId name budgetMinor currency timeZone joinUntil revealAt",
      "challenge"
    );
    const season = this.policy.season as RecordData;
    const currencies = this.policy.supportedCurrencies as string[];
    const limits = this.policy.limits as RecordData;
    requireCondition(
      body.seasonId === season.id && currencies.includes(body.currency as string)
    );
    requireCondition(
      isStrictInt(body.budgetMinor) &&
        body.budgetMinor >= 0 &&
        body.budgetMinor <= Number.MAX_SAFE_INTEGER
    );
    requireCondition(isValidTimeZone(body.timeZone));
    const joinUntil = parseInstant(body.joinUntil);
    const revealAt = parseInstant(body.revealAt);
    requireCondition(now.getTime() < joinUntil.getTime() && joinUntil.getTime() <= revealAt.getTime());

    const eid = hexId();
    const giftIndex = parseInt(eid.slice(0, 4), 16) % GIFTS.length;
    const group: RecordData = {
      ...body,
      name: label(body.name, 80),
      id: eid,
      host: uid,
      members: {},
      nextOrder: 1,
      active: false,
      epoch: 0,
      phase: "open",
      exclusions: [],
      revision: 1,
      giftStyleId: GIFTS[giftIndex],
      policy: {
        ...pick(limits, "minExchangeMembers maxExchangeMembers"),
        minRemaining: DEFAULT_LIMITS.minRemaining,
      },
    };
    if (Object.prototype.hasOwnProperty.call(body, "challenge")) {
      group.challenge = label(body.challenge, 100);
    }
    addMember(group, uid, name, writes);
    setWrite(writes, stateKey(eid), 0, group);
    const receiptEntry = getWrite(writes, [`REQUEST#${uid}`, `OP#${scope}`]);
    if (receiptEntry?.data) {
      receiptEntry.data.eid = eid;
    }
    await this.db.commit(writes);
    return summary(group, uid, now);
  }

  async listing(uid: string, query: RecordData, now: Date): Promise<RecordData> {
    const results: RecordData[] = [];
    const pointers = await this.db.query(`USER#${uid}`, "MEMBER#");
    for (const ptr of pointers) {
      if (ptr.seasonId !== query.seasonId) continue;
      const group = await this.db.get(stateKey(ptr.id as string));
      if (
        group &&
        group.phase !== "ended" &&
        (group.members as Record<string, RecordData>)[uid]?.id === ptr.member
      ) {
        results.push(summary(group, uid, now));
      }
    }
    return { exchanges: results, nextCursor: null };
  }

  async invited(token: unknown, now: Date): Promise<RecordData> {
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
      throw new Problem();
    }
    const link = await this.db.get([`LINK#${this.digest("link", token)}`, "META"]);
    if (!link || link.purpose !== "exchange") {
      throw new Problem();
    }
    const group = await this.state(link.eid as string);
    if (
      group.phase !== "open" ||
      !group.active ||
      link.epoch !== group.epoch ||
      now.getTime() >= parseInstant(group.joinUntil).getTime()
    ) {
      throw new Problem();
    }
    return group;
  }

  async preview(body: RecordData, now: Date): Promise<RecordData> {
    fields(body, "token");
    const group = await this.invited(body.token, now);
    const memberCount = Object.keys(group.members as Record<string, unknown>).length;
    return {
      ...pick(group, "name challenge budgetMinor currency joinUntil revealAt"),
      exchangeId: group.id,
      canJoin: memberCount < (group.policy as RecordData).maxExchangeMembers,
    };
  }

  async join(
    uid: string,
    body: RecordData,
    key: string,
    clock: () => Date
  ): Promise<RecordData> {
    fields(body, "token displayName");
    const name = label(body.displayName, 40);
    const group = await this.invited(body.token, clock());
    const eid = group.id as string;
    const writes: Writes = new Map();
    const { prior } = await this.receipt(uid, `join/${eid}`, key, body, clock(), writes);
    if (prior) {
      return summary(await this.state(eid, uid), uid, clock());
    }
    const members = group.members as Record<string, RecordData>;
    if (Object.prototype.hasOwnProperty.call(members, uid)) {
      await this.db.commit(writes, { check: [stateKey(eid), group.revision as number] });
      return summary(group, uid, clock());
    }
    if (Object.keys(members).length >= (group.policy as RecordData).maxExchangeMembers) {
      throw new Problem(422, "LIMIT_REACHED");
    }
    addMember(group, uid, name, writes);
    if (clock().getTime() >= parseInstant(group.joinUntil).getTime()) {
      throw new Problem();
    }
    await this.save(group, writes);
    return summary(group, uid, clock());
  }

  private async save(group: RecordData, writes: Writes): Promise<void> {
    setWrite(writes, stateKey(group.id as string), group.revision as number, group);
    await this.db.commit(writes);
    group.revision = (group.revision as number) + 1;
  }

  async links(
    group: RecordData,
    uid: string,
    body: RecordData,
    key: string,
    revoke: boolean,
    now: Date
  ): Promise<RecordData> {
    fields(body, "expectedVersion");
    const eid = group.id as string;
    const writes: Writes = new Map();
    const { scope, prior } = await this.receipt(
      uid,
      `${revoke ? "revoke/" : "issue/"}${eid}`,
      key,
      body,
      now,
      writes
    );
    const expiry = parseInstant(group.joinUntil);
    if (now.getTime() >= expiry.getTime()) {
      throw new Problem();
    }
    if (prior) {
      if ((prior.epoch as number) > (group.epoch as number)) {
        throw new Conflict();
      }
      if (prior.epoch !== group.epoch) {
        throw new Problem(409, "VERSION_CONFLICT");
      }
    } else {
      version(body, group);
      group.epoch = (group.epoch as number) + 1;
      group.active = !revoke;
      const receiptEntry = getWrite(writes, [`REQUEST#${uid}`, `OP#${scope}`]);
      if (receiptEntry?.data) {
        receiptEntry.data.epoch = group.epoch;
        receiptEntry.data.version = (group.revision as number) + 1;
      }
    }
    const token = this.digest("exchange-invite", eid, String(group.epoch), scope);
    if (!prior) {
      if (!revoke) {
        setWrite(writes, [`LINK#${this.digest("link", token)}`, "META"], 0, {
          purpose: "exchange",
          eid,
          epoch: group.epoch,
          expiresAtEpoch: Math.floor(expiry.getTime() / 1000) + 1,
        });
      }
      await this.save(group, writes);
    }
    const ver = prior ? (prior.version as number) : (group.revision as number);
    if (revoke) {
      return { shareActive: false, version: ver };
    }
    return {
      version: ver,
      shareUrl: `${this.origin}/exchange/join#token=${token}`,
      expiresAt: group.joinUntil,
    };
  }

  async wishlist(
    group: RecordData,
    uid: string,
    method: string,
    body: RecordData,
    now: Date
  ): Promise<RecordData> {
    const eid = group.id as string;
    const members = group.members as Record<string, RecordData>;
    const rowKey = wishlistKey(eid, members[uid]!.id as string);
    const row = await this.db.get(rowKey);
    if (!row) {
      throw new Problem();
    }
    if (method === "PUT") {
      if (group.phase === "paused") {
        throw new Problem(409, "GROUP_PAUSED");
      }
      if (now.getTime() >= parseInstant(group.revealAt).getTime()) {
        throw new Problem();
      }
      fields(body, "ideas dislikes city expectedVersion");
      version(body, row);
      for (const field of ["ideas", "dislikes", "city"] as const) {
        const value = body[field];
        const maxLen = field === "city" ? 100 : 1000;
        requireCondition(typeof value === "string" && value.length <= maxLen);
        const lines = value.split(/\r?\n/);
        // Match Python's str.splitlines() for trailing newline behavior.
        if (lines.length > 0 && value.endsWith("\n")) {
          lines.pop();
        }
        row[field] = lines.map((line) => label(line, 1000, true)).join("\n");
      }
      const notify = [uid];
      if (group.phase === "drawn") {
        const edges = group.edges as Record<string, RecordData>;
        const myMid = members[uid]!.id as string;
        for (const [member, entry] of Object.entries(members)) {
          if (edges[entry.id as string]?.target === myMid) {
            notify.push(member);
          }
        }
      }
      row.notify = notify;
      const writes: Writes = new Map();
      setWrite(writes, rowKey, row.revision as number, row);
      await this.db.commit(writes, { check: [stateKey(eid), group.revision as number] });
      row.revision = (row.revision as number) + 1;
    }
    return { ...pick(row, "ideas dislikes city"), version: row.revision };
  }

  async rules(
    group: RecordData,
    method: string,
    body: RecordData,
    now: Date
  ): Promise<RecordData> {
    if (method === "PUT") {
      if (now.getTime() >= parseInstant(group.revealAt).getTime()) {
        throw new Problem();
      }
      fields(body, "exclusions expectedVersion");
      version(body, group);
      requireCondition(Array.isArray(body.exclusions));
      const ids = Object.values(group.members as Record<string, RecordData>).map((m) => m.id as string);
      const requested: Array<readonly [string, string]> = [];
      for (const pair of body.exclusions) {
        requireCondition(pair !== null && typeof pair === "object" && !Array.isArray(pair));
        fields(pair as RecordData, "aRosterId bRosterId");
        requested.push([
          (pair as RecordData).aRosterId as string,
          (pair as RecordData).bRosterId as string,
        ]);
      }
      let pairs;
      try {
        pairs = normalizeExclusions(ids, requested);
      } catch (err) {
        if (err instanceof InvalidDraw) {
          throw new Problem(422, "INVALID_INPUT");
        }
        throw err;
      }
      group.exclusions = pairs.map(([a, b]) => ({ aRosterId: a, bRosterId: b }));
      await this.save(group, new Map());
    }
    return { exclusions: group.exclusions, version: group.revision };
  }

  async depart(
    eid: string,
    uid: string,
    end: boolean,
    body: RecordData,
    key: string,
    clock: () => Date
  ): Promise<RecordData> {
    const writes: Writes = new Map();
    const { scope, prior } = await this.receipt(
      uid,
      `${end ? "end/" : "leave/"}${eid}`,
      key,
      body,
      clock(),
      writes
    );
    if (prior) {
      return { ...(prior.result as RecordData) };
    }
    const group = await this.state(eid, uid);
    fields(body, end ? "expectedVersion confirm" : "expectedVersion");
    if (end) {
      if (group.host !== uid) {
        throw new Problem();
      }
      requireCondition(body.confirm === true);
    }
    version(body, group);
    const drawn = group.phase === "drawn";
    if (drawn) {
      if (end || assignments.exchangePhase(group, clock()) === "revealed") {
        throw new Problem();
      }
      assignments.withdraw(group, uid);
    }
    if (end) {
      delete group.commitments;
    }
    const members = group.members as Record<string, RecordData>;
    const usersToRemove = end ? Object.keys(members) : [uid];
    for (const user of usersToRemove) {
      const mid = members[user]!.id as string;
      delete members[user];
      const wk = wishlistKey(eid, mid);
      const row = await this.db.get(wk);
      if (!row) {
        throw new Conflict();
      }
      setWrite(writes, wk, row.revision as number, null);
      // Membership pointer rows are immutable once written; delete at revision 1.
      setWrite(writes, pointerKey(user, eid), 1, null);
      group.exclusions = (
        group.exclusions as Array<{ aRosterId: string; bRosterId: string }>
      ).filter((p) => p.aRosterId !== mid && p.bRosterId !== mid);
    }
    if (group.host === uid) {
      group.active = false;
      group.epoch = (group.epoch as number) + 1;
      const remainingUsers = Object.keys(members);
      if (remainingUsers.length > 0) {
        remainingUsers.sort((a, b) => {
          const oa = members[a]!.order as number;
          const ob = members[b]!.order as number;
          if (oa !== ob) return oa - ob;
          const ia = members[a]!.id as string;
          const ib = members[b]!.id as string;
          return ia < ib ? -1 : ia > ib ? 1 : 0;
        });
        group.host = remainingUsers[0];
      } else {
        group.phase = "ended";
        group.host = null;
        delete group.commitments;
      }
    }
    const result: RecordData = end
      ? { phase: "ended", version: (group.revision as number) + 1 }
      : { left: true };
    const receiptEntry = getWrite(writes, [`REQUEST#${uid}`, `OP#${scope}`]);
    if (receiptEntry?.data) {
      receiptEntry.data.result = result;
    }
    if (drawn && clock().getTime() >= parseInstant(group.revealAt).getTime()) {
      throw new Problem();
    }
    await this.save(group, writes);
    return result;
  }

  async command(
    eid: string,
    uid: string,
    action: string,
    body: RecordData,
    key: string,
    clock: () => Date
  ): Promise<RecordData> {
    fields(
      body,
      action === "draw" ? "expectedVersion" : "expectedVersion assignmentRevision"
    );
    const writes: Writes = new Map();
    let group = await this.state(eid, uid);
    const { scope, prior } = await this.receipt(
      uid,
      `${action}/${eid}`,
      key,
      body,
      clock(),
      writes
    );
    if (prior) {
      // A concurrent commit may have published this receipt since the first read.
      group = await this.state(eid, uid);
    }
    let result: RecordData = {};
    if (action === "draw") {
      if (uid !== group.host) {
        throw new Problem();
      }
      if (prior) {
        if (group.phase !== "drawn") {
          throw new Problem();
        }
        return { ...(prior.result as RecordData) };
      }
      version(body, group);
      if (group.phase !== "open" || clock().getTime() >= parseInstant(group.revealAt).getTime()) {
        throw new Problem();
      }
      assignments.firstDraw(group);
      result = { phase: "drawn", version: (group.revision as number) + 1 };
      const receiptEntry = getWrite(writes, [`REQUEST#${uid}`, `OP#${scope}`]);
      if (receiptEntry?.data) {
        receiptEntry.data.result = result;
      }
    } else {
      if (prior) {
        if (assignments.ownEdge(group, uid).revision !== body.assignmentRevision) {
          throw new Problem(409, "ASSIGNMENT_CHANGED");
        }
        return assignments.card(this.db, group, uid);
      }
      assignments.shopping(group, uid, action, body);
    }
    if (clock().getTime() >= parseInstant(group.revealAt).getTime()) {
      throw new Problem();
    }
    await this.save(group, writes);
    if (action === "draw") {
      return result;
    }
    return assignments.card(this.db, group, uid);
  }

  async dispatch(
    method: string,
    path: string,
    uid: string,
    body: RecordData,
    key: string,
    clock: () => Date
  ): Promise<RecordData> {
    if (method === "POST" && path === "/v1/exchanges/join") {
      return this.join(uid, body, key, clock);
    }
    const match = path.match(
      /^\/v1\/exchanges\/([a-f0-9]{32})(?:\/(links(?:\/revoke)?|rules|wishlist|leave|end|draw|assignment|lock|purchase|reveal))?$/
    );
    if (!match) {
      throw new Problem();
    }
    const eid = match[1]!;
    const action = match[2];
    if (method === "POST" && (action === "leave" || action === "end")) {
      return this.depart(eid, uid, action === "end", body, key, clock);
    }
    if (
      method === "POST" &&
      (action === "draw" || action === "lock" || action === "purchase")
    ) {
      return this.command(eid, uid, action, body, key, clock);
    }
    const group = await this.state(eid, uid);
    const now = clock();
    if (!action && method === "GET") {
      return detail(group, uid, now);
    }
    if (action === "assignment" && method === "GET") {
      return assignments.card(this.db, group, uid);
    }
    if (action === "reveal" && method === "GET") {
      return assignments.reveal(group, uid, now);
    }
    if (action === "wishlist" && (method === "GET" || method === "PUT")) {
      return this.wishlist(group, uid, method, body, now);
    }
    if (group.host !== uid || group.phase !== "open") {
      throw new Problem();
    }
    if (action === "rules" && (method === "GET" || method === "PUT")) {
      return this.rules(group, method, body, now);
    }
    if ((action === "links" || action === "links/revoke") && method === "POST") {
      return this.links(group, uid, body, key, action === "links/revoke", now);
    }
    throw new Problem();
  }
}
