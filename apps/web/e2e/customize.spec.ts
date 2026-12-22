import { test, expect } from "@playwright/test";
import { assets, presets, lightLayers } from "../src/art/appearance";

test("live editor, capture and saved guest design", async ({ page }, info) => {
  await page.goto("/");
  await page.locator("main").getByLabel("Development account").selectOption("u_aarav");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const selectTab = (name: string) => editor.getByRole("tab", { name, exact: true }).click();
  await page.locator("main").getByRole("button", {name: "Sign in"}).click();
  const scene = page.locator(".nook-scene-world");
  const editor = page.getByRole("dialog", { name: "Customize" });
  const shot = async (state: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(state + ".png"), animations: "disabled" });
  };
  await expect(scene.locator('[data-state="sealed"]').first()).toBeVisible();
  const sizes = info.project.name === "mobile-chrome" ? [[390,844],[320,568]] : [[1440,900]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width: width!, height: height! });
    await shot("before-" + width);
    await click("Customise");
    for (const preset of presets) {
      await click(preset.name);
      await expect(scene.locator('img[src$="/' + preset.tree + '.png"]')).toBeVisible();
      await expect(scene.locator('[data-state="sealed"]').first()).toBeVisible();
    }
    await shot("editor-" + width);
    await selectTab("Pet");
    await click("Fox");
    await editor.getByRole("textbox").fill("Juniper");
    await expect(scene.getByLabel("Juniper")).toBeVisible();
    await shot("pets-" + width);
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("nook:fixture:appearance:")) {
          Storage.prototype.setItem = write;
          throw new Error("Storage full");
        }
        write.call(this, key, value);
      };
    });
    await click("Save");
    await expect(editor.getByRole("alert")).toBeVisible();
    await expect(scene.getByLabel("Juniper")).toBeVisible();
    await click("Retry");
    await expect(editor).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Customise" })).toBeFocused();
    await page.reload();
    await expect(scene.getByLabel("Juniper")).toBeVisible();
    await shot("saved-" + width);
    await click("Customise");
    await click("Toggle tree lights");
    await expect(scene.locator('img[src*="/lights/"]')).toHaveCount(0);
    await click("Toggle tree lights");
    await expect(scene.locator('img[src*="/lights/"]')).toBeVisible();
    await click("Original Nook");
    await expect(scene.locator('img[src*="/spruce-lit.png?sha256="]')).toBeVisible();
    await click("Undo");
    await expect(scene.getByLabel("Juniper")).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await click("Customise");
  await click("Blue Hour");
  const guest = await page.context().newPage();
  await guest.goto("/visit#token=tok_tree_aarav");
  await expect(guest.locator('img[src$="/glacier-fir.png"]')).toBeVisible();
  await expect(guest.getByRole("button", { name: "Customise" })).toHaveCount(0);
  await guest.close();
  await click("Cancel");
  await expect(scene.getByLabel("Juniper")).toBeVisible();
  await click("Customise");
  for (const [category, group] of Object.entries({Tree:"trees",Topper:"toppers",Pet:"pets",Lights:"lights",Decor:"decor"})) {
    await selectTab(category);
    const choices = editor.locator(".custom-grid button:has(img)");
    const expected = group === "lights" ? Object.values(lightLayers) :
      Object.entries(assets).filter(([id]) => id.startsWith(group + "/")).map(([,a]) => a.runtime);
    for (const path of expected) {
      const button = choices.filter({ has: page.locator('img[src$="' + path + '"]') });
      await button.click();
      if (category === "Decor") await editor.locator(".custom-positions button").nth(1).click();
      await expect(scene.locator('img[src$="' + path + '"]')).toBeVisible();
      if (category === "Decor") {
        await click("None");
        await editor.locator(".custom-positions button").nth(1).click();
      }
    }
    if (category === "Lights") await click("Off");
    if (category === "Pet" || category === "Topper") await click("None");
  }
  await click("Save");
  await expect(scene.locator(".nook-world-prop--cat, .nook-scene-topper, img[src*='/lights/']")).toHaveCount(0);
});
