/**
 * Private draw transitions and single-member projections. Never serialize the aggregate.
 */
import { randomUUID } from "node:crypto";
import { DrawImpossible, draw, makeLimits, repair, type Limits, type Pair } from "./matching.js";
import { Conflict, type RecordData, type Store } from "./storage.js";
import { Problem, requireCondition, version } from "./validation.js";

function hexId(): string {
  return randomUUID().replaceAll("-", "");
}

export function groupLimits(group: RecordData): Limits {
  const policy = group.policy as RecordData;
  return makeLimits(
    policy.minExchangeMembers as number,
    policy.maxExchangeMembers as number,
    (policy.minRemaining as number | undefined) ?? 3
  );
}

export function exchangePhase(group: RecordData, now: Date): string {
  const stored = String(group.phase);
  if (stored === "drawn" && now.getTime() >= Date.parse(group.revealAt as string)) {
    return "revealed";
  }
  return stored;
}

function groupExclusions(group: RecordData): Pair[] {
  return (group.exclusions as Array<{ aRosterId: string; bRosterId: string }>).map(
    (p) => [p.aRosterId, p.bRosterId] as const
  );
}

function newEdge(target: string, review: boolean): RecordData {
  return {
    target,
    revision: hexId(),
    locked: false,
    purchased: false,
    needsReview: review,
  };
}

export function firstDraw(group: RecordData): void {
  const members = Object.values(group.members as Record<string, RecordData>).map((m) => m.id as string);
  const policy = groupLimits(group);
  requireCondition(policy.minInitial <= members.length && members.length <= policy.maxMembers);
  let result;
  try {
    result = draw(members, groupExclusions(group), { limits: policy });
  } catch (err) {
    if (err instanceof DrawImpossible) {
      throw new Problem(422, "DRAW_IMPOSSIBLE");
    }
    throw err;
  }
  const edges: Record<string, RecordData> = {};
  for (const [giver, target] of Object.entries(result.pairs)) {
    edges[giver] = newEdge(target, false);
  }
  group.edges = edges;
  group.phase = "drawn";
  group.active = false;
  group.epoch = (group.epoch as number) + 1;
}

export function withdraw(group: RecordData, uid: string): void {
  const edges = group.edges as Record<string, RecordData>;
  const locks = Object.entries(edges)
    .filter(([, e]) => Boolean(e.locked || e.purchased))
    .map(([giver]) => giver);
  const before: Record<string, string> = {};
  for (const [giver, e] of Object.entries(edges)) {
    before[giver] = e.target as string;
  }
  const members = group.members as Record<string, RecordData>;
  const result = repair(
    Object.values(members).map((m) => m.id as string),
    before,
    members[uid]!.id as string,
    groupExclusions(group),
    { locked: locks, limits: groupLimits(group) }
  );
  if (result.kind === "paused") {
    const commitments: Record<string, RecordData> = {};
    for (const giver of locks) {
      commitments[giver] = {
        target: edges[giver]!.target,
        purchased: edges[giver]!.purchased,
      };
    }
    group.commitments = commitments;
    delete group.edges;
    group.phase = "paused";
    return;
  }
  const nextEdges: Record<string, RecordData> = {};
  for (const [giver, recipient] of Object.entries(result.pairs)) {
    nextEdges[giver] = result.changed.has(giver) ? newEdge(recipient, true) : edges[giver]!;
  }
  group.edges = nextEdges;
}

export function ownEdge(group: RecordData, uid: string): RecordData {
  if (group.phase === "paused") {
    throw new Problem(409, "GROUP_PAUSED");
  }
  const members = group.members as Record<string, RecordData>;
  if (group.phase !== "drawn" || !Object.prototype.hasOwnProperty.call(members, uid)) {
    throw new Problem();
  }
  const edges = group.edges as Record<string, RecordData>;
  return { ...edges[members[uid]!.id as string]! };
}

export function shopping(group: RecordData, uid: string, action: string, body: RecordData): void {
  const current = ownEdge(group, uid);
  if (body.assignmentRevision !== current.revision) {
    throw new Problem(409, "ASSIGNMENT_CHANGED");
  }
  version(body, group);
  if (action === "lock") {
    requireCondition(!current.locked);
    current.locked = true;
    current.needsReview = false;
  } else if (action === "purchase") {
    requireCondition(Boolean(current.locked) && !current.purchased);
    current.purchased = true;
  } else {
    throw new Problem();
  }
  const members = group.members as Record<string, RecordData>;
  const edges = group.edges as Record<string, RecordData>;
  edges[members[uid]!.id as string] = current;
}

function displayNameOf(group: RecordData, mid: string): string {
  const members = Object.values(group.members as Record<string, RecordData>);
  const found = members.find((m) => m.id === mid);
  return String(found!.displayName);
}

export async function card(db: Store, group: RecordData, uid: string): Promise<RecordData> {
  const target = ownEdge(group, uid).target as string;
  const pk = `EX#${group.id as string}`;
  const [current, items] = await db.snapshot([
    [pk, "STATE"],
    [pk, `LIST#${target}`],
  ]);
  if (!current) {
    throw new Problem();
  }
  if (current.revision !== group.revision) {
    throw new Conflict();
  }
  const own = ownEdge(current, uid);
  if (!items || own.target !== target) {
    throw new Problem();
  }
  return {
    assignmentRevision: own.revision,
    recipientDisplayName: displayNameOf(current, target),
    recipientWishlist: {
      ideas: items.ideas,
      dislikes: items.dislikes,
      city: items.city,
    },
    locked: own.locked,
    purchased: own.purchased,
    needsReview: own.needsReview,
    groupVersion: current.revision,
  };
}

export function reveal(group: RecordData, uid: string, now: Date): RecordData {
  ownEdge(group, uid);
  if (exchangePhase(group, now) !== "revealed") {
    throw new Problem(423, "SEALED");
  }
  const members = group.members as Record<string, RecordData>;
  const mid = members[uid]!.id as string;
  const edges = group.edges as Record<string, RecordData>;
  const entry = Object.entries(edges).find(([, e]) => e.target === mid);
  if (!entry) {
    throw new Problem();
  }
  return {
    giverDisplayName: displayNameOf(group, entry[0]),
    revealAt: group.revealAt,
  };
}
