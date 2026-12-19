import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SCENE_MANIFEST, validateSceneManifest } from "@/art/manifest";

export const dynamic = "force-static";

export function GET() {
  const manifest = validateSceneManifest(DEFAULT_SCENE_MANIFEST);
  const assets = manifest.assets.map(asset => {
    const bytes = readFileSync(join(process.cwd(), "public", manifest.basePath, asset.file));
    return { ...asset, sha256: createHash("sha256").update(bytes).digest("hex") };
  });
  return Response.json({ ...manifest, assets });
}
