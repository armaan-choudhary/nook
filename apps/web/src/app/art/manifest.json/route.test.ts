import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { validateSceneManifest } from "@/art/manifest";
import { GET } from "./route";

it("publishes a matching digest for each public scene asset", async () => {
  const manifest = validateSceneManifest(await GET().json());
  for (const asset of manifest.assets) {
    const bytes = readFileSync(join("public", manifest.basePath, asset.file));
    expect(asset).toHaveProperty("sha256", createHash("sha256").update(bytes).digest("hex"));
  }
});
