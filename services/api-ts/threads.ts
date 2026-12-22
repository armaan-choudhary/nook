/**
 * Private, revision-bound exchange conversations. No actor IDs on the wire.
 */
import { randomUUID } from "node:crypto";
import { exchangePhase } from "./assignments.js";
import { Conflict, setWrite, type RecordData, type Store, type Writes } from "./storage.js";
import { Problem, fields, label, requireCondition } from "./validation.js";

const ROLES = ["giving", "receiving"] as const;

export function resolveThreadRevision(group: RecordData, uid: string, role: string, now: Date): string {
  const members = group.members as Record<string, RecordData>;
  if (
    !(ROLES as readonly string[]).includes(role) ||
    !Object.prototype.hasOwnProperty.call(members, uid) ||
    exchangePhase(group, now) !== "drawn"
  ) {
    throw new Problem();
  }
  const mid = members[uid]!.id as string;
  const edges = group.edges as Record<string, RecordData>;
  for (const [giver, edge] of Object.entries(edges)) {
    if ((role === "giving" ? giver : (edge.target as string)) === mid) {
      return String(edge.revision);
    }
  }
  throw new Problem();
}

export async function conversation(
  db: Store,
  group: RecordData,
  uid: string,
  role: string,
  now: Date,
  body: RecordData | null,
  key = ""
): Promise<RecordData> {
  const revision = resolveThreadRevision(group, uid, role, now);
  const stateKey = [`EX#${group.id as string}`, "STATE"] as const;
  const address = [`THREAD#${revision}`, "MESSAGES"] as const;
  const [current, stored] = await db.snapshot([stateKey, address]);
  if (!current || current.revision !== group.revision) {
    throw new Conflict();
  }
  const row: RecordData = stored
    ? structuredClone(stored)
    : {
        revision: 0,
        messages: [],
        muted: [],
        reports: [],
        keys: {},
        counts: {},
        expiresAtEpoch: Math.floor(Date.parse(group.revealAt as string) / 1000),
      };

  let changed = true;
  if (body !== null) {
    fields(body, "revision action", "text messageId");
    if (body.revision !== revision) {
      throw new Problem(409, "ASSIGNMENT_CHANGED");
    }
    requireCondition(typeof key === "string" && /^[\x20-\x7e]{1,128}$/.test(key));
    const action = body.action;
    if (action === "send") {
      fields(body, "revision action text");
      const text = label(body.text, 300);
      const keys = row.keys as Record<string, number>;
      const messages = row.messages as Array<{ id: string; role: string; text: string }>;
      const previous = keys[`${role}:${key}`];
      if (previous !== undefined) {
        changed = false;
        if (messages[previous]?.text !== text) {
          throw new Problem(409, "KEY_REUSED");
        }
      } else {
        if (messages.length >= 60) {
          throw new Problem(422, "LIMIT_REACHED");
        }
        const epochSec = Math.floor(now.getTime() / 1000);
        const minute = Math.floor(epochSec / 60);
        const counts = row.counts as Record<string, { minute?: number; count?: number }>;
        const bucket = counts[role] ?? {};
        const count = bucket.minute === minute ? (bucket.count ?? 0) : 0;
        if (count >= 6) {
          throw new Problem(429, "RATE_LIMITED", 60 - (epochSec % 60));
        }
        counts[role] = { minute, count: count + 1 };
        keys[`${role}:${key}`] = messages.length;
        messages.push({ id: randomUUID().replaceAll("-", ""), role, text });
      }
    } else if (action === "mute" || action === "unmute") {
      fields(body, "revision action");
      const mutedList = row.muted as string[];
      changed = mutedList.includes(role) !== (action === "mute");
      row.muted = mutedList.filter((r) => r !== role).concat(action === "mute" ? [role] : []);
    } else if (action === "report") {
      fields(body, "revision action messageId");
      const target = body.messageId as string;
      const messages = row.messages as Array<{ id: string; role: string; text: string }>;
      requireCondition(messages.some((m) => m.id === target && m.role !== role));
      const reports = row.reports as string[];
      changed = !reports.includes(target);
      if (changed) {
        reports.push(target);
      }
    } else {
      throw new Problem(422, "INVALID_INPUT");
    }
  }

  if (body !== null && changed) {
    // Only the participants on this exact edge can receive a hint.
    const members = Object.keys(group.members as Record<string, unknown>);
    row.notify = members.filter((member) =>
      ROLES.some((r) => {
        try {
          return resolveThreadRevision(group, member, r, now) === revision;
        } catch {
          return false;
        }
      })
    );
    const writes: Writes = new Map();
    setWrite(writes, address, row.revision as number, row);
    await db.commit(writes, { check: [stateKey, group.revision as number] });
  }

  const muted = (row.muted as string[]).includes(role);
  const reports = row.reports as string[];
  const messages = row.messages as Array<{ id: string; role: string; text: string }>;
  return {
    revision,
    muted,
    messages: messages
      .filter((m) => m.role === role || (!muted && !reports.includes(m.id)))
      .map((m) => ({
        id: m.id,
        mine: m.role === role,
        text: m.text,
      })),
  };
}

export async function mailbox(db: Store, uid: string, now: Date): Promise<RecordData> {
  const events: Array<{ exchangeId: string; role: string; count: number }> = [];
  const pointers = await db.query(`USER#${uid}`, "MEMBER#");
  for (const ptr of pointers) {
    const eid = ptr.id as string;
    const group = await db.get([`EX#${eid}`, "STATE"]);
    if (
      !group ||
      exchangePhase(group, now) !== "drawn" ||
      (group.members as Record<string, RecordData>)[uid]?.id !== ptr.member
    ) {
      continue;
    }
    for (const role of ROLES) {
      const thread = await conversation(db, group, uid, role, now, null);
      const incoming = (thread.messages as Array<{ mine: boolean }>).filter((m) => !m.mine);
      if (incoming.length > 0) {
        events.push({ exchangeId: eid, role, count: incoming.length });
      }
    }
  }
  return { events };
}
