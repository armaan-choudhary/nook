import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { DEFAULT_SCENE_MANIFEST as manifest } from "@/art/manifest";
import { applyPreset, original, presets } from "@/art/appearance";
import { trees, type TreeInput } from "./tree";

const empty: TreeInput = {
  manifest,
  style: "tree.spruce",
  lights: true,
  ornaments: [],
};

it("preserves a bare tree with no topper and disabled lights", () => {
  expect(
    trees({
      ...empty,
      appearance: { ...original, topper: "none", lights: "off" },
    }),
  ).toEqual([
    [{ src: "/art/nook/runtime/tree/spruce.png", x: 0, y: 0, size: 256 }],
  ]);
});

it("uses available local art for every preset without exporting private labels", () => {
  for (const preset of presets) {
    const pages = trees({
      ...empty,
      appearance: applyPreset(preset, "private"),
    });
    expect(JSON.stringify(pages)).not.toContain("private");
    for (const layer of pages.flat())
      expect(existsSync("public" + layer.src), layer.src).toBe(true);
  }
});

it("uses scene anchors, resolves collisions and carries the grove onto new cards", () => {
  const ornaments = Array.from({ length: 11 }, (_, i) => ({
    id: String(i),
    styleId: "heart",
    placementKey: "slot_03",
    label: "private",
  }));
  const pages = trees({ ...empty, ornaments });
  const hearts = pages.map((page) =>
    page.filter((layer) => layer.src.endsWith("/heart.png")),
  );
  expect(hearts.map((page) => page.length)).toEqual([10, 1]);
  expect(new Set(hearts[0]!.map(({ x, y }) => [x, y].join(","))).size).toBe(10);
  const first = hearts[0]![0]!;
  expect(first.x + first.size / 2).toBeCloseTo(
    manifest.layouts[0]!.anchors[2]!.u * 256,
  );
  expect(JSON.stringify(pages)).not.toContain("private");
});
