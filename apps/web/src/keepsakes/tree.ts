import {
  findAsset,
  findLayoutForTree,
  type SceneManifest,
} from "@/art/manifest";
import {
  sprite,
  thumbnail,
  original,
  parseAppearance,
  slots,
  type Appearance,
} from "@/art/appearance";
import {
  assignOrnaments,
  groupOrnamentsIntoTrees,
  ORNAMENTS_PER_TREE,
  type SceneOrnamentItem,
} from "@/components/TreeScene";

export type TreeInput = {
  manifest: SceneManifest;
  style: string;
  appearance?: Appearance;
  lights: boolean;
  ornaments: SceneOrnamentItem[];
};
export type Layer = { src: string; x: number; y: number; size: number };

// Coordinates are in the same 256-unit square as TreeScene.
export function trees({
  manifest,
  style,
  appearance,
  lights,
  ornaments,
}: TreeInput) {
  const look = parseAppearance(appearance) ?? original;
  const lit = lights && look.lights !== "off";
  const legacy = lit && look.lights === "original" && !sprite(look.tree);
  function path(id: string) {
    const asset = findAsset(manifest, id);
    if (!asset) throw Error("Missing sprite");
    return manifest.basePath + "/" + asset.file;
  }
  const anchors =
    findLayoutForTree(manifest, style)?.anchors.slice(0, ORNAMENTS_PER_TREE) ??
    [];
  return groupOrnamentsIntoTrees(ornaments).map((group) => {
    const layers: Layer[] = [];
    function add(
      src: string | undefined,
      x: number,
      y: number,
      size: number,
      u = 0.5,
      v = 0.5,
    ) {
      if (!src) throw Error("Missing sprite");
      layers.push({ src, x: x - size * u, y: y - size * v, size });
    }
    add(
      sprite(look.tree)
        ? thumbnail(look.tree)
        : path(legacy ? "tree.spruce-lit" : "tree.spruce"),
      128,
      128,
      256,
    );
    if (lit && !legacy)
      add(
        thumbnail(look.lights === "original" ? "candlelight" : look.lights),
        128,
        128,
        256,
      );
    function custom(id: string, x: number, y: number, max: number) {
      const a = sprite(id);
      if (a)
        add(
          thumbnail(id),
          x,
          y,
          Math.min(max, a.sceneSize),
          a.anchor[0]! / a.size[0]!,
          a.anchor[1]! / a.size[1]!,
        );
    }
    if (sprite(look.topper)) custom(look.topper, 128, 10, 80);
    else if (look.topper !== "none") add(path("topper.star"), 129, 6.4, 35);
    const { placed } = assignOrnaments(group, anchors, manifest);
    if (placed.length !== group.length) throw Error("Missing placements");
    for (const { asset, anchor } of placed)
      add(
        path(asset.id),
        anchor.u * 256,
        anchor.v * 256,
        group.length <= 5 ? 36 : 30,
        0.5,
        asset.pivot[1],
      );
    const positions = {
      leftOuter: 24,
      leftInner: 71,
      rightInner: 185,
      rightOuter: 232,
    };
    for (const slot of slots) {
      const id = look.decor[slot];
      if (id)
        custom(id, positions[slot], slot.endsWith("Outer") ? 250 : 239, 46);
    }
    return layers;
  });
}
