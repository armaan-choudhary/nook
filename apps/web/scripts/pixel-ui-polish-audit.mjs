import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.resolve(
  appDir,
  process.env.PIXEL_UI_AUDIT_OUT ?? "../../docs/Nook-Dev-Pack/session/ui-flows/pixel-ui-polish"
);
const baseURL = process.env.PIXEL_UI_AUDIT_URL ?? "http://127.0.0.1:3000";
const viewports = [
  ["1920x1080", 1920, 1080],
  ["1440x900", 1440, 900],
  ["1366x768", 1366, 768],
  ["1024x768", 1024, 768],
  ["390x844", 390, 844],
  ["360x800", 360, 800],
  ["320x568", 320, 568],
];

await mkdir(outputDir, { recursive: true });
let server;
let browser;

async function isServerReady() {
  try {
    const response = await fetch(baseURL);
    return response.ok;
  } catch {
    return false;
  }
}

try {
  if (!(await isServerReady())) {
    server = spawn("npm", ["run", "dev", "--", "--hostname", "127.0.0.1"], {
      cwd: appDir,
      env: { ...process.env, NEXT_PUBLIC_FIXTURE_MODE: "opt-in" },
      stdio: "inherit",
    });
    for (let attempt = 0; attempt < 90; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`Next dev exited: ${server.exitCode}`);
      if (await isServerReady()) break;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!(await isServerReady())) throw new Error("Timed out waiting for the local Next dev server");
  }

  browser = await chromium.launch({ headless: true });
  const results = [];
  for (const [name, width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(baseURL, { waitUntil: "networkidle" });
    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: "Aarav’s Tree" }).waitFor();
    await page.screenshot({ path: path.join(outputDir, `${name}-tree.png`), fullPage: true, animations: "disabled" });

    const capture = async (surface) => {
      await page.screenshot({ path: path.join(outputDir, `${name}-${surface}.png`), fullPage: true, animations: "disabled" });
      const measurements = await page.evaluate(() => ({
        viewport: [innerWidth, innerHeight],
        document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        drawer: (() => {
          const rect = document.querySelector(".nook-drawer")?.getBoundingClientRect();
          return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
        })(),
        modal: (() => {
          const rect = document.querySelector(".pixel-modal")?.getBoundingClientRect();
          return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
        })(),
      }));
      results.push({ viewportName: name, surface, ...measurements });
    };

    await page.getByRole("button", { name: /Wishes/ }).click();
    await page.locator("#accessible-tree-list").waitFor();
    await capture("wishes");
    await page.getByRole("button", { name: /Close/ }).click();
    await page.waitForTimeout(220);

    await page.getByRole("button", { name: /Secret Santa/ }).click();
    await page.getByRole("dialog").waitFor();
    await capture("secret-santa");
    await page.getByRole("button", { name: /Close/ }).click();
    await page.waitForTimeout(220);

    await page.getByRole("button", { name: /Wishes/ }).click();
    await page.locator("#accessible-tree-list").getByRole("button", { name: /Kabir/ }).click();
    await page.getByRole("dialog").waitFor();
    await capture("wish-details");
    await page.getByRole("button", { name: /Close/ }).click();
    await page.waitForTimeout(180);

    await page.getByRole("button", { name: "Share tree" }).click();
    await page.getByRole("dialog").waitFor();
    await capture("share-modal");
    await context.close();
  }

  await writeFile(path.join(outputDir, "viewport-audit.json"), JSON.stringify(results, null, 2));
  const overflow = results.filter((result) => result.horizontalOverflow);
  console.log(`Captured ${results.length} surfaces for ${viewports.length} viewports in ${outputDir}`);
  console.log(overflow.length ? `Horizontal overflow at: ${overflow.map((item) => `${item.viewport}/${item.surface}`).join(", ")}` : "No horizontal overflow detected.");
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
}
