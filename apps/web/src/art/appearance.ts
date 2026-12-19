import pack from "../../public/art/Nook-Customization/manifest.json";

export const { assets, presets, layers, lightLayers } = pack;
export type Slot = keyof typeof layers.decor.anchors;
export const slots = Object.keys(layers.decor.anchors) as Slot[];
export type Sprite = (typeof assets)[keyof typeof assets];

export interface Appearance {
  version: 1;
  tree: string;
  topper: string;
  pet: string;
  petName: string;
  lights: string;
  decor: Partial<Record<Slot, string>>;
}

export const original: Appearance = {
  version: 1, tree: "spruce", topper: "star", pet: "tabby",
  petName: "", lights: "original", decor: {},
};

export function sprite(id: string): Sprite | undefined {
  return Object.hasOwn(assets, id) ? assets[id as keyof typeof assets] : undefined;
}

export const packPath = "/art/Nook-Customization/";
const classic: Record<string, string> = {
  spruce: "tree/spruce.png", star: "scenery/star-topper.png",
  tabby: "scenery/tabby-sitting.png", original: "tree/spruce-lit.png",
};

export function thumbnail(id: string) {
  if (Object.hasOwn(classic, id)) return "/art/nook/runtime/" + classic[id];
  if (Object.hasOwn(lightLayers, id)) return packPath + lightLayers[id as keyof typeof lightLayers];
  const item = sprite(id);
  return item ? packPath + item.runtime : undefined;
}

function matches(id: unknown, category: string) {
  return typeof id === "string" && id.startsWith(category + "/") && !!sprite(id);
}

export function parseAppearance(value: unknown): Appearance | undefined {
  if (!value || typeof value !== "object") return;
  const { version, tree, topper, pet, petName, lights, decor } = value as Appearance;
  if (version !== 1 || (tree !== "spruce" && !matches(tree, "trees")) ||
      (topper !== "star" && topper !== "none" && !matches(topper, "toppers")) ||
      (pet !== "tabby" && pet !== "none" && !matches(pet, "pets")) ||
      typeof petName !== "string" || petName.length > 20 || /[<>\p{Cc}\p{Cf}]/u.test(petName) ||
      typeof lights !== "string" || (lights !== "original" && lights !== "off" && !Object.hasOwn(lightLayers, lights)) ||
      !decor || typeof decor !== "object" || Array.isArray(decor)) return;
  const entries = Object.entries(decor);
  if (entries.some(([key, id]) => !Object.hasOwn(layers.decor.anchors, key) || !matches(id, "decor")) ||
      new Set(Object.values(decor)).size !== entries.length) return;
  return { version, tree, topper, pet, petName: pet === "none" ? "" : petName.trim(), lights, decor: { ...decor } };
}

export function applyPreset(preset: typeof presets[number], petName: string): Appearance {
  const { tree, topper, pet, lights, decor } = preset;
  return { version: 1, tree, topper, pet, lights, petName, decor: { ...decor } };
}

// Selecting an item already in the scene moves it, or swaps it with the target.
export function placeDecor(decor: Appearance["decor"], target: Slot, id: string) {
  const next = { ...decor };
  const source = slots.find(slot => decor[slot] === id);
  if (source) {
    if (decor[target]) next[source] = decor[target];
    else delete next[source];
  }
  if (id === "none") delete next[target];
  else next[target] = id;
  return next;
}
