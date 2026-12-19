import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.resolve(
  appDir,
  process.env.PIXEL_AUDIT_OUT ?? "../../docs/Nook-Dev-Pack/session/pixel-audit/before"
);
const baseURL = "http://127.0.0.1:3000";
const sizes = [
  { name: "1920x1080", width: 1920, height: 1080, dpr: 1 },
  { name: "1440x900", width: 1440, height: 900, dpr: 1 },
  { name: "1366x768", width: 1366, height: 768, dpr: 1 },
  { name: "768x1024", width: 768, height: 1024, dpr: 1 },
  { name: "390x844", width: 390, height: 844, dpr: 1 },
  { name: "360x800", width: 360, height: 800, dpr: 1 },
  { name: "1440x900", width: 1440, height: 900, dpr: 2 },
  { name: "390x844", width: 390, height: 844, dpr: 2 },
];

await mkdir(outputDir, { recursive: true });
let server;
let browser;

try {
  server = spawn("npm", ["run", "dev", "--", "--hostname", "127.0.0.1"], {
    cwd: appDir,
    env: { ...process.env, NEXT_PUBLIC_FIXTURE_MODE: "opt-in" },
    stdio: "inherit",
  });

  let ready = false;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Next dev exited: ${server.exitCode}`);
    try {
      const response = await fetch(baseURL);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      // Wait for the local dev server to bind.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error("Timed out waiting for the local Next dev server");

  browser = await chromium.launch({ headless: true });
  const reports = [];
  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.dpr,
    });
    const page = await context.newPage();
    await page.goto(baseURL, { waitUntil: "networkidle" });
    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: "Aarav’s Tree" }).waitFor();
    await page.waitForTimeout(300);

    const images = await page.evaluate(() => {
      const dpr = window.devicePixelRatio;
      return [...document.querySelectorAll("img[src*='/art/']")].map((img) => {
        const rect = img.getBoundingClientRect();
        const styles = getComputedStyle(img);
        const ancestors = [];
        let node = img.parentElement;
        while (node && ancestors.length < 8) {
          const style = getComputedStyle(node);
          ancestors.push({
            className: typeof node.className === "string" ? node.className : node.tagName,
            filter: style.filter,
            transform: style.transform,
            imageRendering: style.imageRendering,
          });
          node = node.parentElement;
        }
        return {
          src: new URL(img.currentSrc).pathname,
          natural: [img.naturalWidth, img.naturalHeight],
          renderedCss: [rect.width, rect.height],
          renderedPhysical: [rect.width * dpr, rect.height * dpr],
          physicalOrigin: [rect.x * dpr, rect.y * dpr],
          imageRendering: styles.imageRendering,
          objectFit: styles.objectFit,
          filter: styles.filter,
          transform: styles.transform,
          position: styles.position,
          left: styles.left,
          top: styles.top,
          inlineStyle: img.getAttribute("style"),
          dpr,
          ancestors,
        };
      });
    });

    const filename = `${size.name}-dpr${size.dpr}`;
    await page.screenshot({
      path: path.join(outputDir, `${filename}.png`),
      fullPage: true,
      animations: "disabled",
    });
    reports.push({ ...size, screenshot: `${filename}.png`, images });
    await context.close();
  }

  await writeFile(path.join(outputDir, "asset-render-audit.json"), JSON.stringify(reports, null, 2));
  console.log(`Wrote ${reports.length} screenshots and asset audit to ${outputDir}`);
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
}
