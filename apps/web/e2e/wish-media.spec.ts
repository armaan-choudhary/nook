import { expect, test } from "@playwright/test";

// Minimal 1×1 PNG bytes
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

test("guest attaches photo & raster doodle, sees voice alternative, and owner views after reveal", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: async ({files}: ShareData) => {
      const image = await createImageBitmap(files![0]!);
      document.body.dataset.shared = [files!.length, image.width, image.height].join(",");
    }});
  });
  await page.goto("/visit#token=tok_tree_aarav");
  await page.getByRole("button", { name: "Hang a wish", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Bell" }).click();
  await dialog.getByRole("button", { name: "Write your wish", exact: true }).click();

  await dialog.getByLabel("Your wish", { exact: true }).fill("A snowy drawing and snapshot!");
  await dialog.getByRole("switch").click();

  // Optional keepsakes toolbar is visible in fixture mode
  await expect(dialog.getByText("Optional keepsakes")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Photo" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Voice note" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Doodle" })).toBeVisible();

  // SVG upload is rejected client-side
  const fileInput = dialog.locator("#wish-photo-input");
  await fileInput.setInputFiles({
    name: "bad.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
  });
  await expect(dialog.getByRole("alert")).toContainText(/SVG/);

  // Valid PNG photo opens confirmation step; cancel discards it cleanly
  await fileInput.setInputFiles({
    name: "cocoa.png",
    mimeType: "image/png",
    buffer: TINY_PNG,
  });
  await expect(dialog.getByText("Attach this photo?")).toBeVisible();
  await expect(dialog.getByLabel("Attached keepsakes")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog.getByText("Attach this photo?")).toHaveCount(0);

  // Re-select and confirm attaches the photo
  await fileInput.setInputFiles({
    name: "cocoa.png",
    mimeType: "image/png",
    buffer: TINY_PNG,
  });
  await expect(dialog.getByText("Attach this photo?")).toBeVisible();
  await dialog.getByRole("button", { name: "Attach photo", exact: true }).click();
  await expect(dialog.getByLabel("Attached keepsakes").getByText("Photo")).toBeVisible();

  // Voice note panel shows explicit non-recording text alternative
  await dialog.getByRole("button", { name: "Voice note" }).click();
  await expect(dialog.getByText(/written wish works just as well/i)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // Draw a doodle using keyboard controls and attach raster PNG
  await dialog.getByRole("button", { name: "Doodle" }).click();
  const canvas = dialog.locator("canvas");
  await canvas.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await dialog.getByRole("button", { name: "Attach doodle" }).click();

  await expect(dialog.getByLabel("Attached keepsakes").getByText("Doodle")).toBeVisible();

  // Preview both attachments before sending
  await dialog.getByRole("button", { name: "Preview wish", exact: true }).click();
  await expect(dialog.getByText("A snowy drawing and snapshot!")).toBeVisible();
  await expect(dialog.getByLabel("Attached keepsakes").locator("img")).toHaveCount(2);

  await dialog.getByRole("button", { name: "Hang on tree", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your wish is hanging on Aarav’s tree!" })
  ).toBeVisible();

  // Same-tab client navigation preserves in-memory fixture store: sign in as owner Aarav
  await page.getByRole("link", { name: "Go to Nook" }).click();
  const main = page.locator("main");
  await main.getByLabel("Development account").selectOption("u_aarav");
  await main.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toBeVisible();
  await page.getByRole("button", { name: /Wishes/ }).click();

  // Sealed row shows attachment kind tags only (no filenames or URLs)
  const list = page.locator("#accessible-tree-list");
  await expect(list.getByText("Photo")).toBeVisible();
  await expect(list.getByText("Doodle")).toBeVisible();
  await expect(list).not.toContainText("cocoa.png");

  // Open sealed envelope and confirm kind pills + no media images rendered
  await list.getByRole("button", { name: /An anonymous friend.*Photo/ }).click();
  const sealedDialog = page.getByRole("dialog");
  await expect(sealedDialog.getByText("Photo")).toBeVisible();
  await expect(sealedDialog.getByText("Doodle")).toBeVisible();
  await expect(sealedDialog.getByAltText("Photo attachment")).toHaveCount(0);
  await expect(sealedDialog.getByAltText("Doodle attachment")).toHaveCount(0);
  await sealedDialog.getByRole("button", { name: "Close" }).click();

  // Advance the fixture clock, then refresh the owner projection in the same tab.
  await page.clock.setFixedTime(new Date(Date.now() + 8 * 86400000));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("button", { name: /Wishes/ }).click();
  await list.getByRole("button", { name: /An anonymous friend.*Photo/ }).click();
  const opened = page.getByRole("dialog");
  await expect(opened.getByAltText("Doodle attachment")).toBeVisible();
  await expect(opened.getByText("Keepsakes attached")).toHaveCount(0);
  await opened.getByRole("button", {name: "Remove ornament"}).click();
  await expect(opened.getByRole("alert")).toContainText("wish and any attachments");
  await opened.getByRole("button", {name: "Cancel"}).click();
  await page.getByRole("button", {name: "Save as keepsake"}).click();
  const viewer = page.getByRole("dialog", {name: "Letter keepsake"});
  await expect(viewer.getByRole("button", {name: "Next"})).toHaveCount(0);
  const sheet = viewer.getByRole("region", {name: "Full letter"});
  await expect(sheet).toHaveCSS("scrollbar-width", "none");
  await sheet.focus();
  await page.keyboard.press("End");
  await expect.poll(() => sheet.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await viewer.getByRole("button", {name: "Share image"}).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", /^1,1080,\d+$/);
  const result = await page.locator("body").getAttribute("data-shared");
  expect(Number(result!.split(",")[2])).toBeGreaterThan(1368);
});
