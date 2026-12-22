import { expect, test } from "@playwright/test";

test("local winter controls, audio and exchange header", async ({page}, info) => {
  await page.goto("/");
  await page.locator("main").getByLabel("Development account").selectOption("u_aarav");
  await page.locator("main").getByRole("button", {name:"Sign in"}).click();
  await page.getByRole("button", { name: "Customise", exact: true }).click();
  const weatherBtn = page.getByRole("button", {name:"Weather settings"});
  await weatherBtn.click();
  const weatherPanel = page.getByRole("dialog", { name: "Weather settings" });
  await weatherPanel.getByLabel("Time of day").selectOption("Night");
  await weatherPanel.getByLabel("Snowfall").selectOption("Off");
  await weatherPanel.getByRole("button", { name: "Close" }).click();

  const radio = page.getByRole("button", {name:"Open radio"});
  await radio.click();
  const radioPanel = page.getByRole("dialog", { name: "Radio" });
  await radioPanel.getByLabel("Station").selectOption("hearth");
  await radioPanel.getByRole("button", {name:"Pause"}).click();
  const sizes = info.project.name === "desktop-chrome" ? [[1440,900]] : [[390,844],[320,568]];
  for (const [width,height] of sizes) {
    await page.setViewportSize({width:width!,height:height!});
    await page.screenshot({path:info.outputPath("winter-"+width+".png"),animations:"disabled", scale:"css"});
  }
  await radioPanel.getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(page.locator("[data-sky=Night]")).toBeVisible();
  await expect(page.locator(".nook-snowfall")).toHaveCount(0);
  await page.getByRole("button", { name: "Customise", exact: true }).click();
  await expect(radio).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator(".nook-scene-gift").first().click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("button",{name:"Back to exchanges"})).toBeVisible();
  await expect(drawer.getByText("Winter Hearth Exchange")).toBeVisible();
  await page.screenshot({path:info.outputPath("exchange-"+page.viewportSize()?.width+".png"),animations:"disabled", scale:"css"});
});
