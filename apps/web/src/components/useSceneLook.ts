import { useEffect, useState } from "react";
import { original, parseAppearance, slots, thumbnail, type Appearance } from "@/art/appearance";

// Keep the previous sprites in place while the next selection loads.
export function useSceneLook(appearance?: Appearance) {
  const [look, setLook] = useState(original);
  useEffect(() => {
    const next = parseAppearance(appearance) ?? original;
    const decor = { ...next.decor };
    const pending: Promise<void>[] = [];
    function preload(id: string, fallback: () => void) {
      const path = thumbnail(id);
      if (!path) return;
      pending.push(new Promise(resolve => {
        const image = new Image();
        image.onload = () => resolve();
        image.onerror = () => { fallback(); resolve(); };
        image.src = path;
      }));
    }
    if (next.tree !== original.tree) preload(next.tree, () => { next.tree = original.tree; });
    if (next.topper !== original.topper) preload(next.topper, () => { next.topper = original.topper; });
    if (next.pet !== original.pet) preload(next.pet, () => { next.pet = original.pet; });
    if (next.lights !== "off" && (next.tree !== original.tree || next.lights !== "original")) {
      preload(next.lights === "original" ? "candlelight" : next.lights, () => {
        next.lights = next.tree === original.tree ? "original" : "off";
      });
    }
    for (const slot of slots) {
      const id = decor[slot];
      if (id) preload(id, () => { delete decor[slot]; });
    }
    let active = true;
    void Promise.all(pending).then(() => {
      if (active) setLook({ ...next, decor });
    });
    return () => { active = false; };
  }, [appearance]);
  return look;
}
