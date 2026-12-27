import { expect, test } from "@playwright/test";

test.describe("Wishes & Tree Guest Flows", () => {
  test("owner signs in, views tree, and generates a share link", async ({
    page,
  }) => {
    await page.goto("/");

    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toBeVisible();
    await expect(page.getByText("3 wishes", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Share tree" }).click();

    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Share your tree" })
    ).toBeVisible();

    const linkInput = dialog.locator("input[readonly]");
    await expect(linkInput).toHaveValue(/\/visit#token=tok_tree_/);
    await expect(dialog.getByRole("button", { name: "Rotate link" })).toHaveCount(0);

    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
  });

  test("signed-out guest hangs a named wish without seeing owner or Secret Santa UI", async ({
    browser,
  }) => {
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();

    try {
      await guestPage.goto("/visit#token=tok_tree_aarav");
      await expect(guestPage).toHaveURL(/\/visit$/);

      await expect(
        guestPage.getByRole("heading", { name: "Aarav’s Tree" })
      ).toBeVisible();

      // Zero Secret Santa gift elements or owner moderation buttons in DOM
      await expect(
        guestPage.getByText("Private Secret Santa gifts")
      ).toHaveCount(0);
      await expect(
        guestPage.getByText("Winter Hearth Exchange")
      ).toHaveCount(0);
      await expect(
        guestPage.getByRole("button", { name: "Remove without opening" })
      ).toHaveCount(0);

      await guestPage.getByRole("button", { name: "Hang a wish" }).click();

      const dialog = guestPage.getByRole("dialog");
      await dialog
        .getByRole("radio", { name: "Gingerbread" })
        .click();
      await dialog.getByRole("button", {name: "Write your wish"}).click();
      await dialog
        .getByLabel("Your wish")
        .fill("Wishing you warm cocoa and quiet evenings!");
      await dialog.getByLabel("Your name").fill("Sam");

      await dialog.getByRole("button", { name: "Preview wish" }).click();
      await expect(
        dialog.getByText("Wishing you warm cocoa and quiet evenings!")
      ).toBeVisible();

      await dialog.getByRole("button", { name: "Hang on tree" }).click();

      await expect(
        guestPage.getByRole("heading", { name: "Your wish is hanging on Aarav’s tree!" })
      ).toBeVisible();
      await expect(
        guestPage.getByRole("link", { name: "Create my own Nook" })
      ).toBeVisible();
    } finally {
      await guestContext.close();
    }
  });

  test("invalid or revoked token shows recovery card", async ({ page }) => {
    await page.goto("/visit#token=invalid_tok");

    await expect(
      page.getByRole("heading", { name: "This invitation isn’t active" })
    ).toBeVisible();
    await expect(
      page.locator("main").getByRole("link", { name: "Go to Nook" })
    ).toBeVisible();
  });

  test("owner inspects sealed ornament, opens revealable ornament, and removes an ornament", async ({
    page,
  }) => {
    await page.goto("/");

    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toBeVisible();

    // Open Wishes drawer to inspect sealed ornament
    await page.getByRole("button", { name: /Wishes/ }).click();
    await page
      .locator("#accessible-tree-list")
      .getByRole("button", { name: /Diya/ })
      .click();

    const sealedDialog = page.getByRole("dialog");
    await expect(sealedDialog.getByText(/Sealed/)).toBeVisible();
    await expect(sealedDialog.getByText(/Opens in /)).toBeVisible();
    await expect(
      sealedDialog.getByRole("button", { name: "Open wish" })
    ).toHaveCount(0);
    await sealedDialog.getByRole("button", { name: "Shake envelope" }).click();
    await sealedDialog.getByRole("button", { name: "Close" }).click();

    // Open Wishes drawer to inspect revealable ornament (opens letter directly)
    await page.getByRole("button", { name: /Wishes/ }).click();
    await page
      .locator("#accessible-tree-list")
      .getByRole("button", { name: /Kabir/ })
      .click();

    const revealDialog = page.getByRole("dialog");
    await expect(
      revealDialog.getByText("Here is to a gentler new year together.")
    ).toBeVisible();
    if (page.viewportSize()!.width < 500) await page.setViewportSize({width: 446, height: 780});
    await expect(revealDialog.getByRole("button", {name: "Back to tree"})).toBeInViewport();
    await revealDialog.getByRole("button", { name: "Save as keepsake" }).click();
    const viewer = page.getByRole("dialog", { name: "Letter keepsake" });
    await expect(viewer.getByAltText(/Keepsake preview/)).toBeVisible();
    await expect(viewer.getByRole("button", {name: "Save image"})).toBeInViewport();
    await expect(viewer.getByRole("textbox")).toHaveCount(0);
    await expect(viewer.getByText("Personalise")).toHaveCount(0);
    const download = page.waitForEvent("download");
    await viewer.getByRole("button", {name: "Save image"}).click();
    expect((await download).suggestedFilename()).toBe("nook-letter-01.png");
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
    await revealDialog.getByRole("button", { name: "Close" }).click();

    // Remove an ornament without opening it
    await page.getByRole("button", { name: /Wishes/ }).click();
    await page
      .locator("#accessible-tree-list")
      .getByRole("button", { name: /An anonymous friend/ })
      .click();

    const removeDialog = page.getByRole("dialog");
    await removeDialog
      .getByRole("button", { name: "Remove without opening" })
      .click();
    await removeDialog
      .getByRole("button", { name: "Remove without opening" })
      .click();

    await expect(page.getByText("2 wishes", { exact: true })).toBeVisible();
  });
});
