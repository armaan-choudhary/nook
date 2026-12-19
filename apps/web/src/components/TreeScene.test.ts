import { describe, expect, it } from "vitest";
import { groupOrnamentsIntoTrees, ORNAMENTS_PER_TREE, type SceneOrnamentItem } from "./TreeScene";

function makeOrnaments(count: number): SceneOrnamentItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `orn_${idx + 1}`,
    styleId: "bell",
    placementKey: `slot_${String(idx + 1).padStart(2, "0")}`,
    label: `#${idx + 1}`,
  }));
}

describe("groupOrnamentsIntoTrees", () => {
  it("keeps one empty tree when there are no ornaments", () => {
    expect(ORNAMENTS_PER_TREE).toBe(10);
    expect(groupOrnamentsIntoTrees([])).toEqual([[]]);
  });

  it("fits up to 10 ornaments on one tree and spawns a second tree on the 11th", () => {
    const ten = groupOrnamentsIntoTrees(makeOrnaments(10));
    expect(ten).toHaveLength(1);
    expect(ten[0]).toHaveLength(10);

    const eleven = groupOrnamentsIntoTrees(makeOrnaments(11));
    expect(eleven).toHaveLength(2);
    expect(eleven[0]).toHaveLength(10);
    expect(eleven[1]).toHaveLength(1);
    expect(eleven[1]?.[0]?.id).toBe("orn_11");

    const twentyFive = groupOrnamentsIntoTrees(makeOrnaments(25));
    expect(twentyFive.map((g) => g.length)).toEqual([10, 10, 5]);

    const forty = groupOrnamentsIntoTrees(makeOrnaments(40));
    expect(forty.map((g) => g.length)).toEqual([10, 10, 10, 10]);
  });
});
