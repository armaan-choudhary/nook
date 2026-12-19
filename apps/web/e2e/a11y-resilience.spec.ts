import { expect, test } from "@playwright/test";

test.describe("Accessibility & Resilience", () => {
  test("keyboard-only navigation via skip link reaches ornaments and gifts", async ({
    page,
  }) => {
    await page.goto("/");

    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toBeVisible();

    const skipLink = page.getByRole("link", {
      name: "Jump to accessible list of ornaments and gifts",
    });
    await skipLink.focus();
    await expect(skipLink).toBeFocused();
    await page.keyboard.press("Enter");

    const listRegion = page.locator("#accessible-tree-list");
    await expect(listRegion).toBeVisible();

    const firstOrnamentButton = listRegion.locator("button").first();
    await firstOrnamentButton.focus();
    await expect(firstOrnamentButton).toBeFocused();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
  });

  test("missing artwork does not synthesize sprites and keeps controls usable", async ({
    page,
  }) => {
    await page.route("**/art/**", (route) =>
      route.fulfill({ status: 404, body: "Not found" })
    );

    await page.goto("/");

    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toBeVisible();

    await expect(page.locator("svg[data-fallback-asset]")).toHaveCount(0);
    await expect(page.locator("img[src*='/art/nook/runtime']").first()).toBeAttached();

    await page.getByRole("button", { name: "Share tree" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("account switch wipes previous user tree and exchange state (TST20)", async ({
    page,
  }) => {
    await page.goto("/");

    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toBeVisible();
    await expect(page.getByText("3 wishes", { exact: true })).toBeVisible();

    // Open isolated DevDrawer and switch to u_diya
    await page.getByRole("button", { name: "Development account" }).click();
    await page.getByLabel("Development account").selectOption("u_diya");

    await expect(page.getByText("3 wishes", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Grow my seasonal tree" })
    ).toBeVisible();
  });
});

test("Back after an account change does not restore the first owner's drawer", async ({ page }) => {
  await page.goto("/");
  const main = page.getByRole("main");
  await main.getByLabel("Development account").selectOption("u_aarav");
  await main.getByRole("button", { name: "Sign in" }).click();
  await page.locator(".nook-scene-gift").press("Enter");
  await page.getByRole("button", { name: /Reveal your recipient/ }).click();
  await expect(page.getByText(/Sketchbook and fountain pen ink/)).toBeVisible();
  await page.goto("/exchanges/ex_winter_6");
  await page.getByRole("button", { name: "Development account" }).click();
  await page.getByLabel("Development account").selectOption("u_diya");
  await expect(page.getByLabel("Gift ideas")).toHaveValue(/Sketchbook/);
  await page.goBack();
  await expect(page.getByRole("button", { name: "Grow my seasonal tree" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toHaveCount(0);
  await expect(page.getByText(/Sketchbook and fountain pen ink/)).toHaveCount(0);
  await expect(page.locator(".nook-scene-gift")).toHaveCount(0);
});

test("guest keyboard skip link is visible on focus and names each ornament", async ({ page }) => {
  await page.goto("/visit#token=tok_tree_aarav");
  await page.getByRole("button", { name: "Hang a wish" }).waitFor();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: /Jump to accessible list/ });
  await expect(skip).toBeFocused();
  await expect(skip).toHaveCSS("clip", "auto");
  await expect(skip).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Enter");
  const list = page.locator("#accessible-tree-list");
  await expect(list.getByRole("button", { name: /Cranberry felt heart ornament/ })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(skip).toBeFocused();
});
