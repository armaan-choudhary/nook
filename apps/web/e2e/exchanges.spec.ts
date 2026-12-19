import { expect, test } from "@playwright/test";

test.describe("Secret Santa Exchanges", () => {
  test("owner views exchange in drawer, reveals recipient, locks recipient, and marks purchased", async ({
    page,
  }) => {
    await page.goto("/");

    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { name: "Aarav’s Tree" })).toBeVisible();

    await page.getByRole("button", { name: /Secret Santa/ }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByText("Winter Hearth Exchange")).toBeVisible();

    await drawer.getByRole("button", { name: /Winter Hearth Exchange/ }).click();

    await expect(
      drawer.getByRole("heading", { name: "Winter Hearth Exchange" })
    ).toBeVisible();

    // Click-to-reveal envelope cover keeps recipient hidden until tapped
    await expect(drawer.getByText("Diya")).toHaveCount(0);
    await drawer
      .getByRole("button", { name: /Reveal your recipient/ })
      .click();
    await expect(drawer.getByText("Diya")).toBeVisible();

    await drawer
      .getByRole("button", { name: "Lock recipient before buying" })
      .click();
    await expect(drawer.getByText("Locked")).toBeVisible();

    await drawer
      .getByRole("button", { name: "Mark gift purchased" })
      .click();
    await expect(drawer.getByText("Purchased")).toBeVisible();

    // Full page link remains accessible
    await drawer.getByRole("link", { name: /Open full page/ }).click();
    await expect(page).toHaveURL(/\/exchanges\/ex_winter_6$/);
  });

  test("second member in isolated context sees only their own recipient and edits wishlist", async ({
    browser,
  }) => {
    const diyaContext = await browser.newContext();
    const diyaPage = await diyaContext.newPage();

    try {
      await diyaPage.goto("/exchanges/ex_winter_6");

      const main = diyaPage.locator("main");
      await main.getByLabel("Development account").selectOption("u_diya");
      await main.getByRole("button", { name: "Sign in" }).click();

      await expect(
        diyaPage.getByRole("heading", { name: "Winter Hearth Exchange" })
      ).toBeVisible();

      const assignmentSection = diyaPage.locator("section", {
        has: diyaPage.getByRole("heading", { name: "Your recipient" }),
      });
      await expect(assignmentSection.getByText("Kabir")).toBeVisible();
      await expect(assignmentSection.getByText("Meera")).toHaveCount(0);
      await expect(assignmentSection.getByText("Rohan")).toHaveCount(0);
      await expect(assignmentSection.getByText("Tara")).toHaveCount(0);

      const wishlistSection = diyaPage.locator("section", {
        has: diyaPage.getByRole("heading", { name: "Your wishlist" }),
      });
      await wishlistSection
        .getByLabel("Gift ideas")
        .fill("Watercolor travel palette and brush pen");
      await wishlistSection
        .getByRole("button", { name: "Save wishlist" })
        .click();

      await expect(
        wishlistSection.getByLabel("Gift ideas")
      ).toHaveValue("Watercolor travel palette and brush pen");
    } finally {
      await diyaContext.close();
    }
  });

  test("host creates new exchange and issues invite link; signed-out visitor sees safe preview", async ({
    page,
    browser,
  }) => {
    await page.goto("/");

    const main = page.locator("main");
    await main.getByLabel("Development account").selectOption("u_aarav");
    await main.getByRole("button", { name: "Sign in" }).click();

    await page.getByRole("button", { name: /Secret Santa/ }).click();
    const drawer = page.getByRole("dialog");
    await drawer.getByRole("button", { name: "New exchange", exact: true }).click();

    await expect(
      drawer.getByRole("heading", { name: "Create a Secret Santa" })
    ).toBeVisible();

    await drawer.getByLabel("Exchange name").fill("Cozy Cabin Swap");
    await drawer.getByLabel("Gift budget").fill("30");
    const currency = drawer.getByRole("combobox", { name: "Currency" });
    await currency.click();
    await page.screenshot({ path: test.info().outputPath("currency.png"), scale: "css" });
    await page.keyboard.press("Escape");
    await drawer.getByLabel("Gift challenge").selectOption("Handmade");
    await drawer.getByRole("button", { name: "Create exchange" }).click();

    await expect(page).toHaveURL(/\/exchanges\//);
    await expect(
      page.getByRole("heading", { name: "Cozy Cabin Swap" })
    ).toBeVisible();

    await expect(page.getByText("Handmade")).toBeVisible();
    const inviteSection = page.locator("section", {
      has: page.getByRole("heading", { name: "Exchange invite" }),
    });
    await inviteSection.getByRole("button", { name: "Rotate link" }).click();
    await expect(inviteSection.locator("input[readonly]")).toHaveValue(
      /\/exchange\/join#token=/
    );

    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    try {
      await guestPage.goto("/exchange/join#token=tok_ex_winter_6");
      await expect(
        guestPage.getByRole("heading", {
          name: /You’re invited to Winter Hearth Exchange/,
        })
      ).toBeVisible();

      await expect(guestPage.getByText("Your recipient")).toHaveCount(0);
      await expect(guestPage.getByText("Exclusion pairs")).toHaveCount(0);
      await expect(
        guestPage.getByText("This exchange is no longer accepting new members.")
      ).toBeVisible();
    } finally {
      await guestContext.close();
    }
  });
});
