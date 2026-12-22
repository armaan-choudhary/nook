/**
 * Package approved appearance IDs without exposing client asset paths.
 */
import { readFileSync, writeFileSync } from "node:fs";

const manifest = JSON.parse(
  readFileSync("apps/web/public/art/Nook-Customization/manifest.json", "utf8")
);

const result = {};
for (const group of ["trees", "pets", "toppers", "decor"]) {
  result[group] = Object.keys(manifest.assets)
    .filter((k) => k.startsWith(`${group}/`))
    .sort();
}
result.lights = Object.keys(manifest.lightLayers).sort();
result.anchors = Object.keys(manifest.layers.decor.anchors).sort();

const target = "services/api-ts/catalogue.json";
const text = JSON.stringify(result, null, 2) + "\n";

if (process.argv.includes("--check")) {
  const existing = readFileSync(target, "utf8");
  if (text !== existing) {
    console.error("Stale appearance catalogue. Run npm run catalogue:generate");
    process.exit(1);
  }
  console.log("catalogue OK");
} else {
  writeFileSync(target, text);
  console.log("Updated", target);
}
