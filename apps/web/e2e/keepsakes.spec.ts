import { expect, test } from "@playwright/test";

test("missing background blocks export until retry, then fits the viewport", async ({ page }) => {
  const asset = "**/art/keepsakes/print.webp";
  await page.route(asset, route => route.abort());
  await page.goto("/");
  const main = page.locator("main");
  await main.getByLabel("Development account").selectOption("u_aarav");
  await main.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Customise" }).click();
  const dialog = page.getByRole("dialog", { name: "Tree portrait" });
  if (page.viewportSize()!.width < 500) {
    await page.setViewportSize({width: 320, height: 568});
  }
  await page.getByRole("button", {name: "Tree portrait"}).click();
  const retry = dialog.getByRole("button", {name: /Retry/});
  await expect(retry).toBeVisible();
  await expect(dialog.getByText("Save PNG")).toHaveCount(0);
  await page.unroute(asset);
  await retry.click();
  const preview = dialog.getByAltText(/Keepsake preview/);
  await expect(preview).toBeVisible();
  const box = await preview.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("dialog", {name: "Customize"})).toBeVisible();
});
