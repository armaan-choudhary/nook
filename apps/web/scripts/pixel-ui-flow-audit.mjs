import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.resolve(appDir, "../../docs/Nook-Dev-Pack/session/ui-flows");
const baseURL = "http://127.0.0.1:3000";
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
      if (response.ok) { ready = true; break; }
    } catch { /* Wait for local startup. */ }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error("Timed out waiting for the local Next dev server");

  browser = await chromium.launch({ headless: true });
  const capture = async (page, name) => page.screenshot({
    path: path.join(outputDir, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const desktop = await desktopContext.newPage();
  await desktop.goto(baseURL, { waitUntil: "networkidle" });
  await capture(desktop, "authentication-desktop");
  const main = desktop.locator("main");
  await main.getByLabel("Development account").selectOption("u_aarav");
  await main.getByRole("button", { name: "Sign in" }).click();
  await desktop.getByRole("heading", { name: "Aarav’s Tree" }).waitFor();
  await capture(desktop, "personal-tree-desktop");

  await desktop.getByRole("button", { name: /Wishes/ }).click();
  await desktop.locator("#accessible-tree-list").waitFor();
  await capture(desktop, "wishes-collection-desktop");
  await desktop.locator("#accessible-tree-list").getByRole("button", { name: /Diya/ }).click();
  await desktop.getByRole("dialog").getByRole("button", { name: "Shake envelope" }).waitFor();
  await capture(desktop, "sealed-wish-desktop");
  await desktop.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await desktop.getByRole("button", { name: /Wishes/ }).click();
  await desktop.locator("#accessible-tree-list").getByRole("button", { name: /Kabir/ }).click();
  await desktop.getByRole("dialog").getByText("Here is to a gentler new year together.").waitFor();
  await capture(desktop, "opened-wish-desktop");
  await desktop.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  await desktop.getByRole("button", { name: /Secret Santa/ }).click();
  await desktop.getByRole("dialog").getByText("Winter Hearth Exchange").waitFor();
  await capture(desktop, "secret-santa-collection-desktop");
  await desktop.getByRole("dialog").getByRole("button", { name: /Winter Hearth Exchange/ }).click();
  await desktop.getByRole("dialog").getByRole("heading", { name: "Winter Hearth Exchange" }).waitFor();
  await capture(desktop, "exchange-details-desktop");
  await desktop.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  await desktop.getByRole("button", { name: "Aarav" }).click();
  await desktop.getByRole("dialog").getByRole("heading", { name: "Edit profile" }).waitFor();
  await capture(desktop, "profile-settings-desktop");
  await desktop.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await desktopContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const mobile = await mobileContext.newPage();
  await mobile.goto(baseURL, { waitUntil: "networkidle" });
  await mobile.locator("main").getByLabel("Development account").selectOption("u_aarav");
  await mobile.locator("main").getByRole("button", { name: "Sign in" }).click();
  await mobile.getByRole("heading", { name: "Aarav’s Tree" }).waitFor();
  await capture(mobile, "personal-tree-mobile-dpr2");
  await mobile.getByRole("button", { name: /Wishes/ }).click();
  await mobile.locator("#accessible-tree-list").waitFor();
  await capture(mobile, "wishes-collection-mobile-dpr2");
  await mobile.getByRole("button", { name: /Close/ }).click();
  await mobileContext.close();

  const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const guest = await guestContext.newPage();
  await guest.goto(`${baseURL}/visit#token=tok_tree_aarav`, { waitUntil: "domcontentloaded" });
  await guest.getByRole("heading", { name: "Aarav’s Tree" }).waitFor();
  await capture(guest, "public-tree-mobile-dpr2");
  await guest.getByRole("button", { name: "Hang a wish" }).click();
  await guest.getByRole("dialog").getByRole("radiogroup").waitFor();
  await capture(guest, "wish-composer-and-ornament-picker-mobile-dpr2");
  await guestContext.close();
  console.log(`Saved UI flow screenshots to ${outputDir}`);
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
}
