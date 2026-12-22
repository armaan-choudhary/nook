/**
 * Private Secret Santa matching. No transport, persistence or clock dependencies.
 */
import { randomInt } from "node:crypto";

export type Pair = readonly [string, string];
type Neighbors = Map<string, string[]>;

export class InvalidDraw extends Error {
  constructor(message = "Invalid draw") {
    super(message);
    this.name = "InvalidDraw";
  }
}

export class DrawImpossible extends Error {
  constructor(message = "Draw impossible") {
    super(message);
    this.name = "DrawImpossible";
  }
}

export interface Limits {
  readonly minInitial: number;
  readonly maxMembers: number;
  readonly minRemaining: number;
}

export function makeLimits(minInitial = 4, maxMembers = 20, minRemaining = 3): Limits {
  if (
    !Number.isInteger(minInitial) ||
    !Number.isInteger(maxMembers) ||
    !Number.isInteger(minRemaining) ||
    !(3 <= minRemaining && minRemaining <= minInitial && minInitial <= maxMembers && maxMembers <= 20)
  ) {
    throw new InvalidDraw("Invalid matching limits");
  }
  return Object.freeze({ minInitial, maxMembers, minRemaining });
}

export const DEFAULT_LIMITS: Limits = makeLimits(4, 20, 3);

export interface Matching {
  readonly kind: "matching";
  readonly pairs: Readonly<Record<string, string>>;
  readonly changed: ReadonlySet<string>;
}

export interface Paused {
  readonly kind: "paused";
}

export type Rng = (maxExclusive: number) => number;

function defaultRng(maxExclusive: number): number {
  return randomInt(maxExclusive);
}

function shuffle<T>(items: T[], rng: Rng): void {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = rng(i + 1);
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
}

function normalizeRoster(members: Iterable<string>): string[] {
  const ids = [...members];
  if (!ids.every((m) => typeof m === "string" && m.length > 0 && m === m.trim())) {
    throw new InvalidDraw("Invalid member IDs");
  }
  if (new Set(ids).size !== ids.length) {
    throw new InvalidDraw("Duplicate member IDs");
  }
  return ids.sort();
}

export function normalizeExclusions(
  members: Iterable<string>,
  exclusions: Iterable<Pair>
): Pair[] {
  const roster = new Set(normalizeRoster(members));
  const seen = new Set<string>();
  const result: Pair[] = [];
  for (const pair of exclusions) {
    if (!Array.isArray(pair) || pair.length !== 2) {
      throw new InvalidDraw("Expected an exclusion pair");
    }
    const [a, b] = pair;
    if (
      typeof a !== "string" ||
      typeof b !== "string" ||
      !roster.has(a) ||
      !roster.has(b) ||
      a === b
    ) {
      throw new InvalidDraw("Invalid exclusion");
    }
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    const key = `${lo}\0${hi}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push([lo, hi]);
    }
  }
  return result.sort((x, y) => (x[0] !== y[0] ? (x[0] < y[0] ? -1 : 1) : x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));
}

function buildNeighbors(ids: string[], exclusions: Iterable<Pair>): Neighbors {
  const blocked = new Set(normalizeExclusions(ids, exclusions).map(([a, b]) => `${a}\0${b}`));
  const graph: Neighbors = new Map();
  for (const g of ids) {
    graph.set(
      g,
      ids.filter((r) => {
        if (g === r) return false;
        const lo = g < r ? g : r;
        const hi = g < r ? r : g;
        return !blocked.has(`${lo}\0${hi}`);
      })
    );
  }
  return graph;
}

function validatePairs(graph: Neighbors, pairs: Record<string, string>): void {
  const pairKeys = Object.keys(pairs);
  if (pairKeys.length !== graph.size) {
    throw new InvalidDraw("Expected a complete permitted bijection");
  }
  const targets = new Set<string>();
  for (const [giver, allowed] of graph.entries()) {
    const target = pairs[giver];
    if (target === undefined || !allowed.includes(target)) {
      throw new InvalidDraw("Expected a complete permitted bijection");
    }
    targets.add(target);
  }
  if (targets.size !== graph.size) {
    throw new InvalidDraw("Expected a complete permitted bijection");
  }
}

function augment(
  graph: Neighbors,
  start: string,
  inverse: Map<string, string>,
  fixedTargets: ReadonlySet<string>
): boolean {
  const queue: string[] = [start];
  let head = 0;
  const previousTarget = new Map<string, string>();
  const previousGiver = new Map<string, string>();

  while (head < queue.length) {
    const giver = queue[head++]!;
    const choices = graph.get(giver) ?? [];
    for (const target of choices) {
      if (fixedTargets.has(target) || previousGiver.has(target)) {
        continue;
      }
      previousGiver.set(target, giver);
      const occupied = inverse.get(target);
      if (occupied === undefined) {
        let cur = target;
        while (true) {
          const source = previousGiver.get(cur)!;
          inverse.set(cur, source);
          if (source === start) {
            return true;
          }
          cur = previousTarget.get(source)!;
        }
      }
      previousTarget.set(occupied, target);
      queue.push(occupied);
    }
  }
  return false;
}

export function draw(
  members: Iterable<string>,
  exclusions: Iterable<Pair> = [],
  options?: { limits?: Limits; rng?: Rng }
): Matching {
  const limits = options?.limits ?? DEFAULT_LIMITS;
  const rng = options?.rng ?? defaultRng;
  const ids = normalizeRoster(members);
  if (ids.length < limits.minInitial || ids.length > limits.maxMembers) {
    throw new InvalidDraw("Roster outside initial draw limits");
  }
  const graph = buildNeighbors(ids, exclusions);
  shuffle(ids, rng);
  for (const choices of graph.values()) {
    shuffle(choices, rng);
  }
  const inverse = new Map<string, string>();
  for (const giver of ids) {
    if (!augment(graph, giver, inverse, new Set())) {
      throw new DrawImpossible();
    }
  }
  const pairs: Record<string, string> = {};
  for (const [target, giver] of inverse.entries()) {
    pairs[giver] = target;
  }
  validatePairs(graph, pairs);
  return Object.freeze({
    kind: "matching" as const,
    pairs: Object.freeze(pairs),
    changed: new Set<string>(),
  });
}

export function repair(
  members: Iterable<string>,
  before: Record<string, string>,
  departing: string,
  exclusions: Iterable<Pair> = [],
  options?: { locked?: Iterable<string>; limits?: Limits }
): Matching | Paused {
  const limits = options?.limits ?? DEFAULT_LIMITS;
  const ids = normalizeRoster(members);
  const locks = new Set(options?.locked ?? []);
  const idSet = new Set(ids);
  if (
    ids.length < limits.minRemaining ||
    ids.length > limits.maxMembers ||
    !idSet.has(departing) ||
    ![...locks].every((id) => idSet.has(id))
  ) {
    throw new InvalidDraw("Invalid departure or commitments");
  }
  const graph = buildNeighbors(ids, exclusions);
  validatePairs(graph, before);

  const inverse = new Map<string, string>();
  for (const [giver, target] of Object.entries(before)) {
    inverse.set(target, giver);
  }
  const start = inverse.get(departing)!;
  inverse.delete(departing);
  inverse.delete(before[departing]!);
  graph.delete(departing);

  if (graph.size < limits.minRemaining || locks.has(departing) || locks.has(start)) {
    return Object.freeze({ kind: "paused" as const });
  }
  for (const [giver, choices] of graph.entries()) {
    const idx = choices.indexOf(departing);
    if (idx !== -1) {
      choices.splice(idx, 1);
      graph.set(giver, choices);
    }
  }
  const fixed = new Set<string>();
  for (const giver of locks) {
    fixed.add(before[giver]!);
  }
  if (!augment(graph, start, inverse, fixed)) {
    return Object.freeze({ kind: "paused" as const });
  }
  const pairs: Record<string, string> = {};
  for (const [target, giver] of inverse.entries()) {
    pairs[giver] = target;
  }
  validatePairs(graph, pairs);
  const changed = new Set<string>();
  for (const [giver, target] of Object.entries(pairs)) {
    if (before[giver] !== target) {
      if (locks.has(giver)) {
        throw new InvalidDraw("Locked assignment changed");
      }
      changed.add(giver);
    }
  }
  return Object.freeze({
    kind: "matching" as const,
    pairs: Object.freeze(pairs),
    changed,
  });
}
