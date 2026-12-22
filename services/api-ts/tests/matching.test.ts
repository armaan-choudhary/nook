import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DrawImpossible,
  InvalidDraw,
  draw,
  makeLimits,
  normalizeExclusions,
  repair,
  type Pair,
} from "../matching.js";

function seededRng(seed: number) {
  let s = seed >>> 0;
  return (max: number) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s % max;
  };
}

function bruteForceMinRepair(
  remaining: string[],
  before: Record<string, string>,
  exclusions: Pair[],
  locked: Set<string>
): number | null {
  const blocked = new Set(exclusions.map(([a, b]) => `${a < b ? a : b}\0${a < b ? b : a}`));
  let best: number | null = null;
  const used = new Set<string>();
  const current: Record<string, string> = {};

  function dfs(idx: number, changed: number): void {
    if (best !== null && changed >= best) return;
    if (idx === remaining.length) {
      best = changed;
      return;
    }
    const giver = remaining[idx]!;
    if (locked.has(giver)) {
      const target = before[giver]!;
      if (!remaining.includes(target) || used.has(target)) return;
      used.add(target);
      current[giver] = target;
      dfs(idx + 1, changed);
      used.delete(target);
      return;
    }
    for (const target of remaining) {
      if (target === giver || used.has(target)) continue;
      const lo = giver < target ? giver : target;
      const hi = giver < target ? target : giver;
      if (blocked.has(`${lo}\0${hi}`)) continue;
      used.add(target);
      current[giver] = target;
      dfs(idx + 1, changed + (before[giver] === target ? 0 : 1));
      used.delete(target);
    }
  }

  dfs(0, 0);
  return best;
}

describe("matching engine", () => {
  it("normalizes and validates exclusions", () => {
    const members = ["a", "b", "c", "d"];
    assert.deepEqual(normalizeExclusions(members, [["c", "a"], ["a", "c"]]), [["a", "c"]]);
    assert.throws(() => normalizeExclusions(members, [["a", "a"]]), InvalidDraw);
    assert.throws(() => normalizeExclusions(members, [["a", "z"]]), InvalidDraw);
  });

  it("rejects impossible draws and invalid limits", () => {
    assert.throws(() => makeLimits(2, 10, 2), InvalidDraw);
    assert.throws(
      () => draw(["a", "b", "c", "d"], [["a", "b"], ["a", "c"], ["a", "d"]]),
      DrawImpossible
    );
  });

  it("matches brute-force minimum-change repair across randomized 5-person cases", () => {
    const members = ["a", "b", "c", "d", "e"];
    const rng = seededRng(202612);
    for (let trial = 0; trial < 40; trial += 1) {
      const exclusions: Pair[] = [];
      for (let i = 0; i < members.length; i += 1) {
        for (let j = i + 1; j < members.length; j += 1) {
          if (rng(10) < 2) {
            exclusions.push([members[i]!, members[j]!]);
          }
        }
      }
      let initial;
      try {
        initial = draw(members, exclusions, { rng });
      } catch (err) {
        if (err instanceof DrawImpossible) continue;
        throw err;
      }
      const departing = members[rng(members.length)]!;
      const locked = new Set(members.filter(() => rng(10) < 3));
      const repaired = repair(members, initial.pairs as Record<string, string>, departing, exclusions, {
        locked,
      });
      const remaining = members.filter((m) => m !== departing);
      const giverOfDeparting = Object.entries(initial.pairs).find(([, t]) => t === departing)![0];
      const expectedMin =
        locked.has(departing) || locked.has(giverOfDeparting)
          ? null
          : bruteForceMinRepair(remaining, initial.pairs as Record<string, string>, exclusions, locked);
      if (expectedMin === null) {
        assert.equal(repaired.kind, "paused");
      } else {
        assert.equal(repaired.kind, "matching");
        assert.equal(repaired.changed.size, expectedMin);
        for (const l of locked) {
          assert.equal(repaired.pairs[l], initial.pairs[l]);
        }
      }
    }
  });

  it("pauses when remaining members drop below minRemaining (3)", () => {
    const initial = draw(["a", "b", "c", "d"], [], { rng: seededRng(42) });
    const afterOne = repair(["a", "b", "c", "d"], initial.pairs as Record<string, string>, "d");
    assert.equal(afterOne.kind, "matching");
    const afterTwo = repair(["a", "b", "c"], afterOne.pairs as Record<string, string>, "c");
    assert.equal(afterTwo.kind, "paused");
  });

  it("handles 20-member draw and repair cleanly", () => {
    const members = Array.from({ length: 20 }, (_, i) => `m${String(i).padStart(2, "0")}`);
    const exclusions: Pair[] = [["m00", "m01"], ["m02", "m03"], ["m04", "m05"]];
    const initial = draw(members, exclusions, { rng: seededRng(99) });
    assert.equal(Object.keys(initial.pairs).length, 20);
    const repaired = repair(members, initial.pairs as Record<string, string>, "m10", exclusions, {
      locked: ["m00", "m01", "m02"],
    });
    assert.equal(repaired.kind, "matching");
    assert.equal(repaired.pairs.m00, initial.pairs.m00);
    assert.equal(repaired.pairs.m01, initial.pairs.m01);
    assert.equal(repaired.pairs.m02, initial.pairs.m02);
  });
});
