import { expect, test } from "@playwright/test";

test("portrait clearing keeps the path, title and actions clear", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-chrome");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => sessionStorage.setItem("nook.fixture.userId", "u_aarav"));
  await page.goto("/");
  await expect(page.locator(".nook-yard--left button")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [320, 520], [320, 736], [345, 650], [360, 600], [360, 800], [375, 812],
    [390, 640], [390, 844], [412, 915], [430, 680], [430, 932], [446, 1000], [540, 760],
    [680, 960], [768, 820], [768, 1024], [768, 1180],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => Math.round((await page.locator(".nook-scene-world").boundingBox())!.height)).toBe(height);
    const santa = page.getByRole("button", { name: /^Secret Santa/ });
    await santa.hover();
    await santa.focus();
    await expect(santa).not.toHaveAttribute("title");
    const layout = await page.evaluate(async () => {
      await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>(
        ".nook-yard-art, .nook-mobile-ground, .nook-mobile-base"
      ), img => img.decode()));
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const left = box(".nook-yard--left");
      const right = box(".nook-yard--right");
      const dock = box(".nook-hud__actions");
      const actions = document.querySelectorAll<HTMLElement>(".nook-hud-pill, .nook-hud-cta");
      const labels = Array.from(actions, action => action.querySelector(".nook-hud-pill__label-hide-mobile")!.getBoundingClientRect());
      return {
        aligned: Math.max(...labels.map(label => label.bottom)) - Math.min(...labels.map(label => label.bottom)) < 1,
        headerClear: box(".nook-owner").bottom <= box('[data-tree-active="true"] .nook-scene-topper').top,
        noticeClear: !document.querySelector(".nook-unwrap-toast") ||
          (box(".nook-unwrap-toast").left >= box(".nook-hud__brand").right &&
            box(".nook-unwrap-toast").bottom <= box(".nook-owner").top),
        pathClear: right.left - left.right >= innerWidth * 0.2,
        dockClear: Math.max(left.bottom, right.bottom, box(".nook-mobile-base").bottom) < dock.top,
        groundCovered: box(".nook-mobile-ground").bottom >= innerHeight - 1,
        actionsFit: actions.length === 4 && Array.from(actions).every(el =>
          el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= innerHeight),
      };
    });
    expect.soft(layout, width + "x" + height).toEqual({
      aligned: true, headerClear: true, noticeClear: true, pathClear: true, dockClear: true, groundCovered: true, actionsFit: true,
    });
    await page.screenshot({ scale: "css", path: info.outputPath(width + "x" + height + ".png") });
  }
});

test("Sugarplum uses the sleeping bunny and keeps the pet interactive", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-chrome");
  await page.addInitScript(() => sessionStorage.setItem("nook.fixture.userId", "u_aarav"));
  await page.goto("/");
  await page.getByRole("button", { name: "Customise", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Customize" });
  await editor.getByRole("button", { name: "Sugarplum" }).click();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  const yard = page.locator(".nook-yard--right");
  await expect(yard.locator('img[src*="yard-right.webp"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath("sugarplum.png"), scale: "css", animations: "disabled" });
  await yard.locator("button").press("Enter");
  await expect(yard.locator('img[src*="pets/bunny.png"]')).toBeVisible();
});
