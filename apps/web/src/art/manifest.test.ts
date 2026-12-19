import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_SCENE_MANIFEST,
  SceneManifestValidationError,
  loadSceneManifest,
  validateSceneManifest,
} from "./manifest";

function cloneDefaultManifest(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(DEFAULT_SCENE_MANIFEST)) as Record<
    string,
    unknown
  >;
}

describe("validateSceneManifest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("accepts a valid manifest including DEFAULT_SCENE_MANIFEST", () => {
    const validated = validateSceneManifest(DEFAULT_SCENE_MANIFEST);
    expect(validated.schemaVersion).toBe(1);
    expect(validated.assets).toHaveLength(31);
    expect(validated.layouts).toHaveLength(1);
    const anchors = validated.layouts[0]!.anchors;
    expect(anchors).toHaveLength(40);
    expect(new Set(anchors.map((a) => a.id)).size).toBe(40);
    expect(anchors.map((a) => a.id)).toEqual(
      Array.from({ length: 40 }, (_, i) => `slot_${String(i + 1).padStart(2, "0")}`)
    );
    expect(validated.layouts[0]?.giftAnchors).toHaveLength(4);
  });

  it("maps every registered asset to a supplied runtime PNG", () => {
    for (const asset of DEFAULT_SCENE_MANIFEST.assets) {
      expect(
        existsSync(resolve(process.cwd(), "public", DEFAULT_SCENE_MANIFEST.basePath.slice(1), asset.file)),
        `${asset.id} -> ${asset.file}`
      ).toBe(true);
    }
  });

  it("rejects duplicate asset IDs", () => {
    const raw = cloneDefaultManifest();
    const assets = raw.assets as Array<Record<string, unknown>>;
    assets.push({ ...assets[0] });

    expect(() => validateSceneManifest(raw)).toThrow(
      SceneManifestValidationError
    );
    expect(() => validateSceneManifest(raw)).toThrow(/Duplicate asset id/);
  });

  it("rejects out-of-range anchor coordinates (u < 0, u > 1, v < 0, v > 1)", () => {
    const rawNegativeU = cloneDefaultManifest();
    const layoutsA = rawNegativeU.layouts as Array<{
      anchors: Array<Record<string, unknown>>;
    }>;
    layoutsA[0]!.anchors[0]!.u = -0.05;
    expect(() => validateSceneManifest(rawNegativeU)).toThrow(
      SceneManifestValidationError
    );

    const rawOverV = cloneDefaultManifest();
    const layoutsB = rawOverV.layouts as Array<{
      anchors: Array<Record<string, unknown>>;
    }>;
    layoutsB[0]!.anchors[0]!.v = 1.1;
    expect(() => validateSceneManifest(rawOverV)).toThrow(
      SceneManifestValidationError
    );
  });

  it("rejects broken layout base references", () => {
    const raw = cloneDefaultManifest();
    const layouts = raw.layouts as Array<Record<string, unknown>>;
    layouts[0]!.base = "tree.nonexistent";

    expect(() => validateSceneManifest(raw)).toThrow(
      SceneManifestValidationError
    );
    expect(() => validateSceneManifest(raw)).toThrow(/missing base asset/);
  });

  it("rejects missing labelKey on an asset", () => {
    const raw = cloneDefaultManifest();
    const assets = raw.assets as Array<Record<string, unknown>>;
    delete assets[0]!.labelKey;

    expect(() => validateSceneManifest(raw)).toThrow(
      SceneManifestValidationError
    );
    expect(() => validateSceneManifest(raw)).toThrow(/labelKey/);
  });

  it("falls back to DEFAULT_SCENE_MANIFEST when loadSceneManifest encounters a network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Network offline"))
    );

    const manifest = await loadSceneManifest("/art/manifest.json");
    expect(manifest).toEqual(DEFAULT_SCENE_MANIFEST);
  });
});

it("loads only the requested runtime catalogue revision", async () => {
  const replacement = { ...DEFAULT_SCENE_MANIFEST, revision: "next", basePath: "/art/next" };
  const fetchManifest = vi.fn(async () => Response.json(replacement));
  vi.stubGlobal("fetch", fetchManifest);
  try {
    expect((await loadSceneManifest("/art/manifest.json", "next")).basePath).toBe("/art/next");
    expect(await loadSceneManifest("/art/manifest.json", "older")).toBe(DEFAULT_SCENE_MANIFEST);
  } finally {
    vi.unstubAllGlobals();
  }
});
