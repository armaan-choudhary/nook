import { expect, test } from "@playwright/test";

test("spawns a smaller background tree after 10 ornaments and swaps on click", async ({ page }) => {
  await page.goto("/visit#token=tok_tree_aarav");
  await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toBeVisible();
  await expect(page.locator("[data-tree-index]")).toHaveCount(1);

  for (let i = 4; i <= 10; i += 1) {
    await page.getByRole("button", { name: "Hang a wish", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: "Bell" }).click();
    await dialog.getByRole("button", { name: "Write your wish", exact: true }).click();
    await dialog.getByLabel("Your wish", { exact: true }).fill(`Wish number ${i}`);
    await dialog.getByRole("switch").click();
    await dialog.getByRole("button", { name: "Preview wish", exact: true }).click();
    await dialog.getByRole("button", { name: "Hang on tree", exact: true }).click();
    await page.getByRole("button", { name: "Back to tree", exact: true }).click();
  }

  await expect(page.getByText("10 wishes", { exact: true })).toBeVisible();
  await expect(page.locator("[data-tree-index]")).toHaveCount(1);

  // 11th wish spawns Tree 2 and smoothly promotes it to primary hero tree
  await page.getByRole("button", { name: "Hang a wish", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Cocoa" }).click();
  await dialog.getByRole("button", { name: "Write your wish", exact: true }).click();
  await dialog.getByLabel("Your wish", { exact: true }).fill("Eleventh wish on Tree 2!");
  await dialog.getByRole("switch").click();
  await dialog.getByRole("button", { name: "Preview wish", exact: true }).click();
  await dialog.getByRole("button", { name: "Hang on tree", exact: true }).click();

  await expect(page.getByText("11 wishes", { exact: true })).toBeVisible();
  await expect(page.locator("[data-tree-index]")).toHaveCount(2);
  await page.getByRole("button", { name: "Back to tree", exact: true }).click();

  // No pagination buttons — click the background tree directly to swap back!
  await expect(page.getByRole("navigation", { name: "Browse trees" })).toHaveCount(0);
  await expect(page.locator('[data-tree-index="1"]')).toHaveAttribute("data-tree-active", "true");
  await page.getByRole("button", { name: /View Tree 1/ }).click();
  await expect(page.locator('[data-tree-index="0"]')).toHaveAttribute("data-tree-active", "true");
});

test("seeded 14-wish grove shows hero tree big, sibling small in background, and swaps on click", async ({ page }) => {
  await page.goto("/visit#token=tok_tree_tara");
  await expect(page.getByRole("heading", { name: "Tara’s Tree" })).toBeVisible();
  await expect(page.getByText("14 wishes", { exact: true })).toBeVisible();
  await expect(page.locator("[data-tree-index]")).toHaveCount(2);
  await expect(page.getByRole("navigation", { name: "Browse trees" })).toHaveCount(0);

  const tree1Before = await page.locator('[data-tree-index="0"]').boundingBox();
  const tree2Before = await page.locator('[data-tree-index="1"]').boundingBox();
  expect(tree1Before!.width).toBeGreaterThan(tree2Before!.width);

  // Click the small background tree directly to promote it to center stage
  await page.getByRole("button", { name: /View Tree 2/ }).click();
  await expect(page.locator('[data-tree-index="1"]')).toHaveAttribute("data-tree-active", "true");
  await expect(page.locator('[data-tree-index="0"]')).toHaveAttribute("data-tree-active", "false");
  await expect(page.getByRole("button", { name: /View Tree 1/ })).toBeVisible();

  // Click Tree 1 in the background to bring it back forward
  await page.getByRole("button", { name: /View Tree 1/ }).click();
  await expect(page.locator('[data-tree-index="0"]')).toHaveAttribute("data-tree-active", "true");
});
