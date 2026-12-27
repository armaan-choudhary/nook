import { expect, test } from "@playwright/test";

test("shows Nook before hydration, then releases the page without a timer", async ({ page }) => {
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  await page.route("**/_next/static/**/*.js*", async route => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto("/", {waitUntil: "commit"});
    const loading = page.locator(".nook-loading");
    await expect(loading).toBeVisible();
    await expect(loading).toContainText("NOOK");
    resume();
    await expect(loading).toHaveCount(0);
    await expect(page.locator("main").getByLabel("Development account")).toBeVisible();
  } finally {
    resume();
  }
});
