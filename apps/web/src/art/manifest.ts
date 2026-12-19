import { getMessages, type MessageCatalogue } from "@/i18n/messages";

export type SceneAssetKind =
  | "tree"
  | "environment"
  | "topper"
  | "ornament"
  | "gift"
  | "prop";

export type AssetAnimationKind = "sway" | "twinkle" | "idle" | "none";

export interface SceneAsset {
  id: string;
  kind: SceneAssetKind;
  file: string;
  sha256?: string;
  size: [number, number];
  pivot: [number, number];
  labelKey: string;
  layerOrder?: number;
  scale?: number;
  animation?: AssetAnimationKind;
}

export interface AnchorPoint {
  id: string;
  u: number;
  v: number;
  radius: number;
}

export interface LightStrandPoint {
  u: number;
  v: number;
}

export interface SceneLayout {
  id: string;
  base: string;
  anchors: AnchorPoint[];
  giftAnchors: AnchorPoint[];
  lightStrands?: LightStrandPoint[][];
}

export interface SceneManifest {
  schemaVersion: 1;
  revision: string;
  basePath: string;
  assets: SceneAsset[];
  layouts: SceneLayout[];
}

export class SceneManifestValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SceneManifestValidationError";
  }
}

const VALID_ASSET_KINDS = new Set<SceneAssetKind>([
  "tree",
  "environment",
  "topper",
  "ornament",
  "gift",
  "prop",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validateTuple(
  value: unknown,
  context: string,
  minValue: number,
  maxValue?: number
): [number, number] {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new SceneManifestValidationError(`${context} must be a 2-element tuple`);
  }
  const [a, b] = value;
  if (!isFiniteNumber(a) || !isFiniteNumber(b)) {
    throw new SceneManifestValidationError(`${context} must contain finite numbers`);
  }
  if (a < minValue || b < minValue) {
    throw new SceneManifestValidationError(`${context} values must be >= ${minValue}`);
  }
  if (maxValue !== undefined && (a > maxValue || b > maxValue)) {
    throw new SceneManifestValidationError(`${context} values must be <= ${maxValue}`);
  }
  return [a, b];
}

function validateAnchor(raw: unknown, context: string): AnchorPoint {
  if (!isRecord(raw)) {
    throw new SceneManifestValidationError(`${context} must be an object`);
  }
  if (!isNonEmptyString(raw.id)) {
    throw new SceneManifestValidationError(`${context} is missing a valid id`);
  }
  if (!isFiniteNumber(raw.u) || raw.u < 0 || raw.u > 1) {
    throw new SceneManifestValidationError(
      `${context} (${raw.id}) has out-of-range u coordinate: ${String(raw.u)}`
    );
  }
  if (!isFiniteNumber(raw.v) || raw.v < 0 || raw.v > 1) {
    throw new SceneManifestValidationError(
      `${context} (${raw.id}) has out-of-range v coordinate: ${String(raw.v)}`
    );
  }
  if (!isFiniteNumber(raw.radius) || raw.radius <= 0 || raw.radius > 1) {
    throw new SceneManifestValidationError(
      `${context} (${raw.id}) has invalid radius: ${String(raw.radius)}`
    );
  }
  return {
    id: raw.id,
    u: raw.u,
    v: raw.v,
    radius: raw.radius,
  };
}

function validateAnchorList(
  rawList: unknown,
  context: string
): AnchorPoint[] {
  if (!Array.isArray(rawList)) {
    throw new SceneManifestValidationError(`${context} must be an array`);
  }
  const seenIds = new Set<string>();
  return rawList.map((item, index) => {
    const anchor = validateAnchor(item, `${context}[${index}]`);
    if (seenIds.has(anchor.id)) {
      throw new SceneManifestValidationError(
        `${context} contains duplicate anchor id "${anchor.id}"`
      );
    }
    seenIds.add(anchor.id);
    return anchor;
  });
}

function validateAsset(raw: unknown, index: number): SceneAsset {
  if (!isRecord(raw)) {
    throw new SceneManifestValidationError(`assets[${index}] must be an object`);
  }
  if (!isNonEmptyString(raw.id)) {
    throw new SceneManifestValidationError(`assets[${index}] is missing a valid id`);
  }
  if (
    typeof raw.kind !== "string" ||
    !VALID_ASSET_KINDS.has(raw.kind as SceneAssetKind)
  ) {
    throw new SceneManifestValidationError(
      `assets[${index}] (${raw.id}) has invalid kind "${String(raw.kind)}"`
    );
  }
  if (!isNonEmptyString(raw.file)) {
    throw new SceneManifestValidationError(
      `assets[${index}] (${raw.id}) is missing a valid file`
    );
  }
  if (raw.sha256 !== undefined && (typeof raw.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(raw.sha256))) {
    throw new SceneManifestValidationError(`assets[${index}] has an invalid SHA-256 digest`);
  }
  if (!isNonEmptyString(raw.labelKey)) {
    throw new SceneManifestValidationError(
      `assets[${index}] (${raw.id}) is missing labelKey`
    );
  }
  const size = validateTuple(raw.size, `assets[${index}].size`, 1);
  const pivot = validateTuple(raw.pivot, `assets[${index}].pivot`, 0, 1);

  return {
    id: raw.id,
    kind: raw.kind as SceneAssetKind,
    file: raw.file,
    ...(raw.sha256 === undefined ? {} : { sha256: raw.sha256 }),
    size,
    pivot,
    labelKey: raw.labelKey,
  };
}

/**
 * Validates a raw scene manifest payload against the Nook art contract.
 */
export function validateSceneManifest(raw: unknown): SceneManifest {
  if (!isRecord(raw)) {
    throw new SceneManifestValidationError("Scene manifest must be an object");
  }
  if (raw.schemaVersion !== 1) {
    throw new SceneManifestValidationError(
      `Unsupported schemaVersion: ${String(raw.schemaVersion)}`
    );
  }
  if (!isNonEmptyString(raw.revision)) {
    throw new SceneManifestValidationError("Manifest revision must be a non-empty string");
  }
  if (typeof raw.basePath !== "string") {
    throw new SceneManifestValidationError("Manifest basePath must be a string");
  }
  if (!Array.isArray(raw.assets)) {
    throw new SceneManifestValidationError("Manifest assets must be an array");
  }
  if (!Array.isArray(raw.layouts)) {
    throw new SceneManifestValidationError("Manifest layouts must be an array");
  }

  const assets: SceneAsset[] = [];
  const assetIds = new Set<string>();
  for (let i = 0; i < raw.assets.length; i += 1) {
    const asset = validateAsset(raw.assets[i], i);
    if (assetIds.has(asset.id)) {
      throw new SceneManifestValidationError(
        `Duplicate asset id "${asset.id}" in manifest`
      );
    }
    assetIds.add(asset.id);
    assets.push(asset);
  }

  const layouts: SceneLayout[] = [];
  const layoutIds = new Set<string>();
  for (let i = 0; i < raw.layouts.length; i += 1) {
    const rawLayout = raw.layouts[i];
    if (!isRecord(rawLayout)) {
      throw new SceneManifestValidationError(`layouts[${i}] must be an object`);
    }
    if (!isNonEmptyString(rawLayout.id)) {
      throw new SceneManifestValidationError(`layouts[${i}] is missing a valid id`);
    }
    if (layoutIds.has(rawLayout.id)) {
      throw new SceneManifestValidationError(
        `Duplicate layout id "${rawLayout.id}" in manifest`
      );
    }
    layoutIds.add(rawLayout.id);

    if (!isNonEmptyString(rawLayout.base) || !assetIds.has(rawLayout.base)) {
      throw new SceneManifestValidationError(
        `Layout "${rawLayout.id}" references missing base asset "${String(rawLayout.base)}"`
      );
    }

    const anchors = validateAnchorList(
      rawLayout.anchors,
      `layouts[${i}].anchors`
    );
    const giftAnchors =
      rawLayout.giftAnchors === undefined
        ? []
        : validateAnchorList(rawLayout.giftAnchors, `layouts[${i}].giftAnchors`);

    let lightStrands: LightStrandPoint[][] | undefined;
    if (Array.isArray(rawLayout.lightStrands)) {
      lightStrands = rawLayout.lightStrands.map((strand, sIdx) => {
        if (!Array.isArray(strand)) {
          throw new SceneManifestValidationError(
            `layouts[${i}].lightStrands[${sIdx}] must be an array`
          );
        }
        return strand.map((pt, pIdx) => {
          if (!isRecord(pt) || !isFiniteNumber(pt.u) || !isFiniteNumber(pt.v)) {
            throw new SceneManifestValidationError(
              `layouts[${i}].lightStrands[${sIdx}][${pIdx}] must have numeric u, v`
            );
          }
          return { u: pt.u, v: pt.v };
        });
      });
    }

    layouts.push({
      id: rawLayout.id,
      base: rawLayout.base,
      anchors,
      giftAnchors,
      lightStrands,
    });
  }

  return {
    schemaVersion: 1,
    revision: raw.revision,
    basePath: raw.basePath,
    assets,
    layouts,
  };
}

export const DEFAULT_SCENE_MANIFEST: SceneManifest = {
  schemaVersion: 1,
  revision: "nook-winter-dusk-2026.2",
  basePath: "/art/nook/runtime",
  assets: [
    { id: "environment.winterDusk", kind: "environment", file: "scenery/winter-dusk.png", size: [640, 360], pivot: [0.5, 0.5], labelKey: "art.environmentTwilight" },
    { id: "tree.spruce", kind: "tree", file: "tree/spruce.png", size: [256, 256], pivot: [0.5, 0.97], labelKey: "art.treeSpruce" },
    { id: "tree.spruce-lit", kind: "tree", file: "tree/spruce-lit.png", size: [256, 256], pivot: [0.5, 0.97], labelKey: "art.treeSpruce" },
    { id: "topper.star", kind: "topper", file: "scenery/star-topper.png", size: [48, 48], pivot: [0.5, 0.5], labelKey: "art.topperStar" },
    { id: "prop.moon", kind: "prop", file: "scenery/crescent-moon.png", size: [64, 64], pivot: [0.5, 0.5], labelKey: "art.moon" },
    { id: "prop.mailbox", kind: "prop", file: "scenery/mailbox.png", size: [96, 96], pivot: [0.5, 0.9], labelKey: "art.mailbox" },
    { id: "prop.lantern", kind: "prop", file: "scenery/lantern.png", size: [80, 80], pivot: [0.5, 0.9], labelKey: "art.lantern" },
    { id: "prop.catSleeping", kind: "prop", file: "scenery/tabby-sleeping.png", size: [64, 64], pivot: [0.5, 0.8], labelKey: "art.sleepingCat" },
    { id: "prop.catSitting", kind: "prop", file: "scenery/tabby-sitting.png", size: [80, 80], pivot: [0.5, 0.9], labelKey: "art.awakeCat" },
    { id: "prop.fence", kind: "prop", file: "scenery/fence.png", size: [96, 96], pivot: [0.5, 0.9], labelKey: "art.fence" },
    { id: "prop.cardinal", kind: "prop", file: "scenery/cardinal.png", size: [40, 40], pivot: [0.5, 0.8], labelKey: "art.cardinal" },
    { id: "prop.holly-left", kind: "prop", file: "scenery/holly.png", size: [80, 80], pivot: [0.5, 0.8], labelKey: "art.holly" },
    { id: "prop.holly-right", kind: "prop", file: "scenery/holly.png", size: [80, 80], pivot: [0.5, 0.8], labelKey: "art.holly" },
    { id: "gift.cranberry", kind: "gift", file: "gifts/cranberry.png", size: [64, 64], pivot: [0.5, 0.9], labelKey: "art.giftCranberry" },
    { id: "gift.frost", kind: "gift", file: "gifts/frost.png", size: [64, 64], pivot: [0.5, 0.9], labelKey: "art.giftFrost" },
    { id: "gift.pine", kind: "gift", file: "gifts/pine.png", size: [64, 64], pivot: [0.5, 0.9], labelKey: "art.giftPine" },
    { id: "gift.lilac", kind: "gift", file: "gifts/lilac.png", size: [64, 64], pivot: [0.5, 0.9], labelKey: "art.giftLilac" },
    { id: "gift.kraft", kind: "gift", file: "gifts/kraft.png", size: [64, 64], pivot: [0.5, 0.9], labelKey: "art.giftKraft" },
    { id: "gift.cranberry-open", kind: "gift", file: "gifts/cranberry-open.png", size: [64, 64], pivot: [0.5, 0.9], labelKey: "art.giftCranberryOpen" },
    { id: "ornament.penguin", kind: "ornament", file: "ornaments/penguin.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentPenguin" },
    { id: "ornament.cocoa", kind: "ornament", file: "ornaments/cocoa.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentCocoa" },
    { id: "ornament.heart", kind: "ornament", file: "ornaments/heart.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentHeart" },
    { id: "ornament.gingerbread", kind: "ornament", file: "ornaments/gingerbread.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentGingerbread" },
    { id: "ornament.mushroom", kind: "ornament", file: "ornaments/mushroom.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentMushroom" },
    { id: "ornament.bauble", kind: "ornament", file: "ornaments/bauble.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentBauble" },
    { id: "ornament.fox", kind: "ornament", file: "ornaments/fox.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentFox" },
    { id: "ornament.snowman", kind: "ornament", file: "ornaments/snowman.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentSnowman" },
    { id: "ornament.mitten", kind: "ornament", file: "ornaments/mitten.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentMitten" },
    { id: "ornament.sleepy-moon", kind: "ornament", file: "ornaments/sleepy-moon.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentSleepyMoon" },
    { id: "ornament.candy-cane", kind: "ornament", file: "ornaments/candy-cane.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentCandyCane" },
    { id: "ornament.bell", kind: "ornament", file: "ornaments/bell.png", size: [48, 48], pivot: [0.5, 0.08], labelKey: "art.ornamentBell" },
  ],
  layouts: [{
    id: "spruce.default",
    base: "tree.spruce",
    anchors: [
      { id: "slot_01", u: 0.426, v: 0.362, radius: 0.065 },
      { id: "slot_02", u: 0.641, v: 0.487, radius: 0.065 },
      { id: "slot_03", u: 0.332, v: 0.635, radius: 0.065 },
      { id: "slot_04", u: 0.575, v: 0.294, radius: 0.06 },
      { id: "slot_05", u: 0.312, v: 0.443, radius: 0.06 },
      { id: "slot_06", u: 0.716, v: 0.603, radius: 0.06 },
      { id: "slot_07", u: 0.522, v: 0.566, radius: 0.06 },
      { id: "slot_08", u: 0.496, v: 0.742, radius: 0.06 },
      { id: "slot_09", u: 0.248, v: 0.755, radius: 0.06 },
      { id: "slot_10", u: 0.505, v: 0.185, radius: 0.055 },
      { id: "slot_11", u: 0.421, v: 0.797, radius: 0.055 },
      { id: "slot_12", u: 0.752, v: 0.783, radius: 0.055 },
      { id: "slot_13", u: 0.348, v: 0.283, radius: 0.055 },
      { id: "slot_14", u: 0.668, v: 0.353, radius: 0.055 },
      { id: "slot_15", u: 0.602, v: 0.708, radius: 0.055 },
      { id: "slot_16", u: 0.202, v: 0.612, radius: 0.055 },
      { id: "slot_17", u: 0.793, v: 0.526, radius: 0.055 },
      { id: "slot_18", u: 0.394, v: 0.519, radius: 0.055 },
      { id: "slot_19", u: 0.549, v: 0.427, radius: 0.055 },
      { id: "slot_20", u: 0.758, v: 0.676, radius: 0.055 },
      { id: "slot_21", u: 0.458, v: 0.242, radius: 0.05 },
      { id: "slot_22", u: 0.532, v: 0.248, radius: 0.05 },
      { id: "slot_23", u: 0.415, v: 0.306, radius: 0.05 },
      { id: "slot_24", u: 0.502, v: 0.324, radius: 0.05 },
      { id: "slot_25", u: 0.625, v: 0.398, radius: 0.05 },
      { id: "slot_26", u: 0.365, v: 0.388, radius: 0.05 },
      { id: "slot_27", u: 0.468, v: 0.448, radius: 0.05 },
      { id: "slot_28", u: 0.278, v: 0.515, radius: 0.05 },
      { id: "slot_29", u: 0.592, v: 0.496, radius: 0.05 },
      { id: "slot_30", u: 0.718, v: 0.512, radius: 0.05 },
      { id: "slot_31", u: 0.448, v: 0.592, radius: 0.05 },
      { id: "slot_32", u: 0.642, v: 0.588, radius: 0.05 },
      { id: "slot_33", u: 0.268, v: 0.648, radius: 0.05 },
      { id: "slot_34", u: 0.402, v: 0.668, radius: 0.05 },
      { id: "slot_35", u: 0.542, v: 0.654, radius: 0.05 },
      { id: "slot_36", u: 0.686, v: 0.692, radius: 0.05 },
      { id: "slot_37", u: 0.328, v: 0.734, radius: 0.05 },
      { id: "slot_38", u: 0.188, v: 0.728, radius: 0.05 },
      { id: "slot_39", u: 0.526, v: 0.808, radius: 0.05 },
      { id: "slot_40", u: 0.668, v: 0.806, radius: 0.05 },
    ],
    giftAnchors: [
      { id: "gift-1", u: 0.38, v: 0.94, radius: 0.085 },
      { id: "gift-2", u: 0.46, v: 0.96, radius: 0.085 },
      { id: "gift-3", u: 0.55, v: 0.96, radius: 0.085 },
      { id: "gift-4", u: 0.64, v: 0.94, radius: 0.085 },
    ],
  }],
};

export interface ScenePropPlacement {
  id: string;
  assetId: string;
  x: number;
  y: number;
  size: number;
  mobileX: number;
  mobileY: number;
  mobileSize: number;
  depth: number;
  flipX?: boolean;
  action?: "wishes" | "cat" | "chime";
}

// Coordinates use the supplied 640 × 360 scene frame; phone values recompose it.
export const DEFAULT_SCENE_PROPS: readonly ScenePropPlacement[] = [
  { id: "moon", assetId: "prop.moon", x: 147, y: 30, size: 39, mobileX: 46, mobileY: 92, mobileSize: 52, depth: 2 },
  { id: "fence-left", assetId: "prop.fence", x: 42, y: 210, size: 68, mobileX: 0, mobileY: 498, mobileSize: 67, depth: 6 },
  { id: "fence-right", assetId: "prop.fence", x: 526, y: 210, size: 68, mobileX: 318, mobileY: 498, mobileSize: 67, depth: 6, flipX: true },
  { id: "cardinal", assetId: "prop.cardinal", x: 568, y: 201, size: 22, mobileX: 344, mobileY: 479, mobileSize: 30, depth: 9 },
  { id: "holly-left", assetId: "prop.holly-left", x: -2, y: 262, size: 64, mobileX: 0, mobileY: 745, mobileSize: 72, depth: 42 },
  { id: "holly-right", assetId: "prop.holly-right", x: 579, y: 256, size: 66, mobileX: 318, mobileY: 742, mobileSize: 72, depth: 42 },
  { id: "mailbox", assetId: "prop.mailbox", x: 82, y: 258, size: 74, mobileX: 11, mobileY: 466, mobileSize: 69, depth: 28, action: "wishes" },
  { id: "lantern", assetId: "prop.lantern", x: 468, y: 237, size: 64, mobileX: 323, mobileY: 474, mobileSize: 56, depth: 15, action: "chime" },
  { id: "cat", assetId: "prop.catSleeping", x: 365, y: 274, size: 59, mobileX: 253, mobileY: 470, mobileSize: 72, depth: 32, action: "cat" },
];

/**
 * Fetches and validates a scene manifest, falling back to DEFAULT_SCENE_MANIFEST on network or validation failure.
 */
export async function loadSceneManifest(url: string, revision?: string): Promise<SceneManifest> {
  try {
    const source = new URL(url, window.location.origin);
    if (source.origin !== window.location.origin && source.protocol !== "https:") {
      return DEFAULT_SCENE_MANIFEST;
    }
    if (revision) source.searchParams.set("revision", revision);
    const response = await fetch(source, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) {
      return DEFAULT_SCENE_MANIFEST;
    }
    const raw: unknown = await response.json();
    const manifest = validateSceneManifest(raw);
    const base = new URL(manifest.basePath, window.location.origin);
    if ((revision && manifest.revision !== revision) ||
        (base.origin !== window.location.origin && base.protocol !== "https:") ||
        !manifest.layouts.some(layout => layout.anchors.length) ||
        !["tree", "gift", "ornament"].every(kind => manifest.assets.some(asset => asset.kind === kind))) {
      return DEFAULT_SCENE_MANIFEST;
    }
    return manifest;
  } catch {
    return DEFAULT_SCENE_MANIFEST;
  }
}

export function findAsset(
  manifest: SceneManifest,
  assetId: string
): SceneAsset | undefined {
  return manifest.assets.find((asset) => asset.id === assetId);
}

export function findLayoutForTree(
  manifest: SceneManifest,
  treeStyleId: string
): SceneLayout | undefined {
  return (
    manifest.layouts.find(
      (layout) => layout.base === treeStyleId || layout.id === treeStyleId
    ) ?? manifest.layouts[0]
  );
}

/**
 * Resolves a manifest `labelKey` (e.g. "art.ornamentPenguin") against the i18n message catalogue.
 */
export function resolveArtLabel(
  labelKey: string,
  messages: MessageCatalogue = getMessages()
): string {
  const parts = labelKey.split(".");
  if (parts.length === 2 && parts[0] === "art") {
    const key = parts[1] as keyof MessageCatalogue["art"];
    if (Object.hasOwn(messages.art, key)) {
      return messages.art[key];
    }
  }
  return labelKey;
}
