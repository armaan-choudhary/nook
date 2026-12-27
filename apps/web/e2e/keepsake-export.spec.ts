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
  await expect(dialog.locator("input[readonly]")).toBeHidden();
  await dialog.getByText("Invite link").click();
  await expect(dialog.locator("input[readonly]")).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Save card" }).click();
  const file = await download;
  const png = await readFile(await file.path());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1332]);
  expect(png.includes("tok_tree_")).toBe(false);
});

test("Share tree prepares an original postcard and sends the invite URL separately", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      canShare: { value: (data: ShareData) => data.files?.[0]?.type === "image/png" },
      share: { value: async (data: ShareData) => {
        document.body.dataset.shared = JSON.stringify([data.files?.[0]?.name, data.url]);
      }},
    });
  });
  await page.goto("/");
  await page.locator("main").getByLabel("Development account").selectOption("u_aarav");
  await page.locator("main").getByRole("button", {name: "Sign in"}).click();
  await page.getByRole("button", { name: "Share tree" }).click();
  const dialog = page.getByRole("dialog");
  const url = await dialog.locator("input[readonly]").inputValue();
  await expect(dialog.getByRole("button", { name: "Story" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Tree portrait" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Share card" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", JSON.stringify(["nook-invitation-01.png", url]));
  await expect(dialog.getByRole("button", { name: "Copy link" })).toBeInViewport({ ratio: 0.99 });
});
