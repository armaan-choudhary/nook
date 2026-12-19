import assert from "node:assert/strict";

// Use a cold context so earlier owner navigation cannot warm the guest cache.
export async function checkGuestResilience(browser, link) {
  const tab = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: "reduce" });
  try {
    const session = await tab.context().newCDPSession(tab);
    await session.send("Network.enable");
    await session.send("Network.emulateNetworkConditions", {
      offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750,
    });
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await tab.goto(link, { waitUntil: "domcontentloaded" });
    const action = tab.getByRole("button", { name: "Hang a wish" });
    await action.click();
    await tab.getByRole("radio").first().waitFor();
    const ready = await tab.evaluate(() => Math.round(performance.now()));
    // The composer mounts after window.load. Wait for its visible artwork too.
    await tab.waitForFunction(() => {
      const images = [...document.querySelectorAll("dialog[open] [role=radio] img")];
      return images.length > 0 && images.every(image => image.complete && image.naturalWidth > 0);
    });
    const imageBytes = await tab.evaluate(() => performance.getEntriesByType("resource")
      .filter(entry => entry.initiatorType === "img" || entry.name.includes("/art/") && entry.name.includes(".png"))
      .reduce((sum, entry) => sum + entry.transferSize, 0));
    console.log(`Chromium ${browser.version()} 320x568, 150 ms, 1.6 Mbps down, 4x CPU slowdown: ornament picker visible at ${ready} ms, completed image transfers ${imageBytes} bytes`);
  } finally {
    await tab.close();
  }

  const retry = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    // Let the document load, then lose connectivity during the first lookup.
    const endpoint = "http://127.0.0.1:8000/v1/visits";
    await retry.route(endpoint, async route => {
      await retry.context().setOffline(true);
      await route.abort("internetdisconnected");
    }, { times: 1 });
    await retry.goto(link, { waitUntil: "domcontentloaded" });
    await retry.getByRole("main").getByRole("alert").waitFor();
    assert.equal(new URL(retry.url()).hash, "");
    await retry.context().setOffline(false);
    await retry.getByRole("button", { name: "Hang a wish" }).waitFor({ timeout: 5000 });
    assert.equal(await retry.getByRole("main").getByRole("alert").count(), 0);
  } finally {
    await retry.close();
  }
}
