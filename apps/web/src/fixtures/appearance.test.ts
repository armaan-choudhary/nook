import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyPreset, original, parseAppearance, placeDecor, presets } from "@/art/appearance";
import { createFixtureApiClient, resetFixtureStore } from "./fixtureApiClient";

const season = "winter_2026";
const owner = createFixtureApiClient(() => "u_aarav");
const guest = createFixtureApiClient(() => null);
const other = createFixtureApiClient(() => "u_diya");
const look = applyPreset(presets[0]!, "Fern");
const treeId = "tree_aarav";

beforeEach(() => {
  const entries = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => entries.set(key, value)),
  });
  resetFixtureStore();
});

afterEach(() => { vi.unstubAllGlobals(); });

it("checks owner, version and category before persisting a public appearance", async () => {
  const before = await owner.getMeTree(season);
  const patch = { expectedVersion: before.tree!.version, styleId: "spruce", appearance: look };
  await expect(guest.patchTree(treeId, patch)).rejects.toMatchObject({code: "SIGN_IN_REQUIRED"});
  await expect(other.patchTree(treeId, patch)).rejects.toMatchObject({code: "NOT_ALLOWED"});
  for (const invalid of [{tree:"pets/corgi"}, {version: 9}, {petName:"<b>"}, {petName:"x".repeat(21)},
    {decor:{center:"decor/sled"}}, {lights:"constructor"}, {topper:"https://example.org"}]) {
    await expect(owner.patchTree(treeId, {...patch, appearance:{...look,...invalid} as typeof look}))
      .rejects.toMatchObject({code:"INVALID_INPUT"});
  }
  await owner.patchTree(treeId, patch);
  await expect(owner.patchTree(treeId, patch)).rejects.toMatchObject({code:"VERSION_CONFLICT"});
  const visit = await guest.visitTree({token:"tok_tree_aarav"});
  expect(visit.appearance).toEqual(look);
  expect(visit.ornaments[0]).not.toHaveProperty("wishId");
  expect((await owner.getMeTree(season)).ornaments).toEqual(before.ornaments);
  expect(parseAppearance({ ...look, privateData: "discard" })).toEqual(look);
});

it("survives reload and storage failure without mixing owners", async () => {
  const tree = await other.createTree({ seasonId:season, styleId:"spruce", idempotencyKey:"create" });
  const saved = await other.patchTree(tree.id,{styleId:"spruce",expectedVersion:tree.version,appearance:look});
  vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error("full"); });
  await expect(other.patchTree(tree.id,{styleId:"spruce",expectedVersion:saved.version,appearance:original})).rejects.toThrow();
  vi.restoreAllMocks();
  expect((await other.getMeTree(season)).tree).toEqual(saved);
  resetFixtureStore();
  expect((await other.getMeTree(season)).tree?.appearance).toEqual(look);
  expect((await owner.getMeTree(season)).tree?.appearance).toBeUndefined();
});

it("moves, swaps and clears without changing the previous draft", () => {
  const moved = placeDecor(look.decor, "leftInner", "decor/little-pine");
  const swapped = placeDecor(moved, "rightOuter", "decor/little-pine");
  expect(swapped.leftInner).toBe("decor/streetlamp");
  expect(placeDecor(swapped, "leftInner", "none")).toEqual({ rightOuter:"decor/little-pine" });
  expect(look.decor.leftOuter).toBe("decor/little-pine");
});
