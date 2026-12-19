import { test, expect } from "@playwright/test";

const invite = "/visit#token=tok_tree_aarav";

test("guest inventory, draft, keyboard, anonymous delivery and confirmation", async ({ page }, info) => {
  const mobile = info.project.name === "mobile-chrome";
  const width = mobile ? 390 : 1440;
  const height = mobile ? 844 : 900;
  await page.setViewportSize({ width, height });
  const dialog = page.getByRole("dialog");
  const action = (name: string) => page.getByRole("button", { name, exact: true });
  const capture = async (step: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(step + "-" + page.viewportSize()!.width + ".png"), animations: "disabled", scale: "css" });
  };
  await page.goto(invite);
  await action("Hang a wish").click();
  await expect(action("Write your wish")).toBeDisabled();
  const slots = dialog.getByRole("radio");
  if (mobile) {
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(action("Write your wish")).toBeInViewport({ratio: 1});
    await expect(slots.last()).toBeInViewport({ratio: 1});
    await capture("narrow");
    await page.setViewportSize({ width, height });
  }
  await expect(slots).toHaveCount(12);
  for (const slot of await slots.all()) {
    await slot.click();
    await expect(slot).toBeChecked();
    await expect(slot.locator(".wish-sprite")).toHaveJSProperty("naturalWidth", 48);
  }
  await slots.first().click();
  await page.keyboard.press("ArrowRight");
  await expect(slots.nth(1)).toBeFocused();
  await expect(slots.nth(1)).toBeChecked();
  await capture("pick");
  await action("Write your wish").click();
  const note = page.getByLabel("Your wish", { exact: true });
  const name = page.getByLabel("Your name", { exact: true });
  await action("Preview wish").click();
  await expect(note).toBeFocused();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await note.fill("a".repeat(401));
  await expect(note).toHaveValue("a".repeat(400));
  await expect(dialog.getByText("400/400")).toBeVisible();
  await action("Preview wish").click();
  await expect(name).toBeFocused();
  await name.fill("Sam");
  await action("Preview wish").click();
  await expect(dialog.getByText("a".repeat(400))).toBeVisible();
  await expect(action("Hang on tree")).toBeInViewport();
  await action("Edit wish").click();
  const message = "I still think about our snowy walk home last Christmas. Let’s bring two mugs of cocoa this year.";
  await note.fill(message);
  await capture("write");
  if (mobile) {
    await page.setViewportSize({ width, height: 368 });
    await name.focus();
    await expect(name).toBeInViewport();
    await expect(action("Preview wish")).toBeInViewport({ ratio: 1 });
    await capture("short-viewport");
    await page.setViewportSize({ width, height });
  }
  await action("Back").click();
  await expect(slots.nth(1)).toBeChecked();
  await action("Write your wish").click();
  await expect(note).toHaveValue(message);
  await expect(name).toHaveValue("Sam");
  await page.keyboard.press("Escape");
  await action("Keep writing").click();
  await dialog.getByRole("switch").click();
  await expect(name).toHaveCount(0);
  await action("Preview wish").click();
  await expect(dialog.getByText(/An anonymous friend/)).toBeVisible();
  await expect(dialog).not.toContainText("Sam");
  await capture("preview");
  await action("Hang on tree").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-arriving] img[src*="/cocoa.png?sha256="]')).toBeVisible();
  await expect(page.locator("body")).not.toContainText(message);
  await expect(page.getByText("4 wishes")).toBeVisible();
  await capture("success");
  await action("Back to tree").click();
  await expect(action("Hang a wish")).toBeFocused();
});

test("expired invitation rejects delivery, keeps the draft and supports discard", async ({page}) => {
  await page.goto(invite);
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await click("Hang a wish");
  await page.getByRole("radio", {name:"Bell"}).click();
  await click("Write your wish");
  await page.getByLabel("Your wish", {exact:true}).fill("A winter wish");
  await page.getByRole("switch").click();
  await click("Preview wish");
  await page.clock.setFixedTime(new Date(Date.now() + 32 * 86400000));
  await click("Hang on tree");
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await click("Retry");
  await expect(page.getByText("A winter wish")).toBeVisible();
  await click("Edit wish");
  await expect(page.getByLabel("Your wish", {exact:true})).toHaveValue("A winter wish");
  await page.keyboard.press("Escape");
  await click("Discard");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("This invitation isn’t active")).toBeVisible();
});
