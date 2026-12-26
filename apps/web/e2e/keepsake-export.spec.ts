import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("unsupported native sharing downloads an invitation without link credentials", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined }));
  await page.goto("/");
  const main = page.locator("main");
  await main.getByLabel("Development account").selectOption("u_aarav");
  await main.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Share tree" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("input[readonly]")).toHaveValue(/visit#token=/);
  await dialog.getByRole("button", { name: /Create.*Tree invitation/ }).click();
  await dialog.getByLabel("Fit to Story (9:16)").check();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Share image" }).click();
  const file = await download;
  const png = await readFile(await file.path());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
  expect(png.includes("tok_tree_")).toBe(false);
});
