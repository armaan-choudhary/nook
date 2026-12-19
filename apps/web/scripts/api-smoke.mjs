// Run against the fixture-disabled web build and a loopback API only.
import { isDeepStrictEqual } from "node:util";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium, request } from "@playwright/test";
import { checkGuestResilience } from "./guest-resilience.mjs";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const pending = page.waitForResponse("http://127.0.0.1:8000/v1/bootstrap");
  await page.goto("http://localhost:3100");
  const response = await pending;
  assert.equal(response.status(), 200);
  assert.equal(response.headers()["access-control-allow-origin"], "http://localhost:3100");
  const bootstrap = await response.json();
  await page.locator("#landing-hero-title").waitFor();
  const art = await page.request.get(new URL(bootstrap.manifestUrl, page.url()).href);
  assert.equal(art.status(), 200);
  const manifest = await art.json();
  assert.equal(manifest.revision, bootstrap.artRevision);
  for (const id of bootstrap.supportedOrnamentIds) {
    assert.ok(manifest.assets.some(asset => asset.id === "ornament." + id));
  }
  await page.goto("http://localhost:3100/auth");
  await page.locator("#auth-bearer-input").fill(process.env.NOOK_SMOKE_TOKEN);
  await page.locator("form button[type=submit]").click();
  await page.getByRole("button", {name:"Grow my seasonal tree"}).click();
  const share = page.getByRole("button", {name:"Share tree", exact:true});
  await share.waitFor();
  assert.equal(await page.locator(".nook-scene-ornament").count(), 0);
  const editor = page.getByRole("dialog", { name: "Customize" });
  await page.getByRole("button", { name: "Customize", exact: true }).click();
  await editor.getByRole("tab", { name: "Pet", exact: true }).click();
  await editor.getByRole("button", { name: "Fox", exact: true }).click();
  await editor.getByRole("textbox").fill("Juniper");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await editor.waitFor({ state: "detached" });
  await page.reload();
  await page.locator(".nook-scene-world").getByLabel("Juniper").waitFor();
  await page.context().setOffline(true);
  for (const name of ["Private lights", "Private bells"]) {
    const created = await request.newContext();
    try {
      const result = await created.post("http://127.0.0.1:8000/v1/exchanges", {
        headers: { Authorization: "Bearer " + process.env.NOOK_SMOKE_TOKEN, "Idempotency-Key": crypto.randomUUID() },
        data: { seasonId: bootstrap.season.id, name, currency: "INR", budgetMinor: 20000,
          timeZone: "Asia/Kolkata", joinUntil: "2026-12-22T12:00:00Z", revealAt: "2026-12-25T00:00:00Z" },
      });
      assert.equal(result.status(), 201);
    } finally {
      await created.dispose();
    }
  }
  await page.context().setOffline(false);
  await page.locator(".nook-scene-gift").nth(1).waitFor();
  await page.getByRole("button", { name: /Private bells/ }).press("Enter");
  await page.getByRole("heading", { name: "Private bells" }).waitFor();
  await page.keyboard.press("Escape");
  await share.click();
  await page.getByRole("button", {name:"Rotate link"}).click();
  const link = await page.getByRole("textbox", {name:"Share tree"}).inputValue();
  assert.ok(link.startsWith("http://localhost:3100/visit#token="));
  await checkGuestResilience(browser, link);
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const visit = guest.waitForResponse("http://127.0.0.1:8000/v1/visits");
  await guest.goto(link);
  const visitor = await visit;
  await guest.locator(".nook-scene-world").getByLabel("Juniper").waitFor();
  assert.equal(visitor.status(), 200);
  assert.ok(!/Private lights|Private bells|exchanges|giftStyleId/.test(await visitor.text()));
  await guest.getByRole("button", { name: "Hang a wish" }).waitFor();
  assert.equal(await guest.locator(".nook-scene-gift").count(), 0);
  assert.equal(new URL(guest.url()).hash, "");
  guest.on("pageerror", error => errors.push(error.message));
  const keys = new Set();
  async function send(name, text) {
    const action = name => guest.getByRole("button", {name, exact:true});
    await action(keys.size ? "Hang another wish" : "Hang a wish").click();
    await guest.getByRole("radio").first().click();
    await action("Write your wish").click();
    assert.ok(!(await guest.getByLabel("Your wish", {exact:true}).inputValue()));
    assert.ok(!(await guest.getByLabel("Your name", {exact:true}).inputValue()));
    await guest.getByLabel("Your wish", {exact:true}).fill(text);
    await guest.getByLabel("Your name", {exact:true}).fill(name);
    if (!keys.size) {
      const pixels = await guest.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.getContext("2d").fillRect(0, 0, 10, 10);
        return canvas.toDataURL().split(",")[1];
      });
      await guest.locator("#wish-photo-input").setInputFiles({
        name: "snow.png", mimeType: "image/png", buffer: Buffer.from(pixels, "base64"),
      });
      await action("Attach photo").click();
      await action("Doodle").click();
      const pad = guest.getByRole("dialog").locator("canvas");
      await pad.press("Space");
      await pad.press("ArrowRight");
      await pad.press("Space");
      await action("Attach doodle").click();
    }
    await action("Preview wish").click();
    const delivery = guest.waitForResponse("http://127.0.0.1:8000/v1/visits/wishes");
    const refreshed = guest.waitForResponse("http://127.0.0.1:8000/v1/visits");
    await action("Hang on tree").click();
    const result = await delivery;
    assert.equal(result.status(), 201);
    assert.ok(!(await result.request().headerValue("authorization")));
    const key = await result.request().headerValue("idempotency-key");
    assert.ok(key && !keys.has(key));
    keys.add(key);
    const visit = await (await refreshed).json();
    assert.equal(visit.ornaments.length, keys.size);
    assert.equal(visit.canContribute, true);
  }
  const message = "Synthetic holiday message <b>Snow</b>";
  await send("Sam", message);
  await send("Taylor", "Discard this note");
  assert.equal(await guest.locator("#customize-tree").count(), 0);
  // TST24. Revisit the populated tree from both sessions before moderation.
  const visitUrl = "http://127.0.0.1:8000/v1/visits";
  const privateData = /Private lights|Private bells|Synthetic holiday message|Discard this note|senderLabel|giftStyleId/;
  async function guestProjection(tab) {
    const response = tab.waitForResponse(visitUrl);
    const document = await tab.goto(link);
    const result = await response;
    await tab.getByRole("button", { name: "Hang a wish" }).waitFor();
    assert.equal(result.status(), 200);
    assert.match(result.headers()["cache-control"], /no-store/);
    assert.ok(!(await result.request().headerValue("authorization")));
    assert.ok(!privateData.test(await document.text()));
    assert.ok(!privateData.test(await result.text()));
    assert.ok(!privateData.test(await tab.locator("body").innerText()));
    assert.equal(await tab.locator(".nook-scene-gift").count(), 0);
    assert.equal(new URL(tab.url()).hash, "");
    const projection = await result.json();
    assert.equal(projection.ornaments.length, 2);
    return projection;
  }
  // The guest is already on /visit. Start a fresh document for both checks.
  await guest.goto("about:blank");
  const anonymous = await guestProjection(guest);
  const signedIn = await guestProjection(page);
  assert.ok(isDeepStrictEqual(anonymous, signedIn), "Guest projections differ");
  // Only this disposable browser sees a future date. The API clock remains sealed.
  const future = await browser.newPage();
  try {
    await future.clock.setFixedTime(new Date("2027-01-01T00:00:00Z"));
    await future.goto("http://localhost:3100/auth");
    await future.locator("#auth-bearer-input").fill(process.env.NOOK_SMOKE_TOKEN);
    const treeResponse = future.waitForResponse(/\/v1\/me\/tree\?/);
    await future.locator("form button[type=submit]").click();
    const tree = await (await treeResponse).json();
    assert.ok(!JSON.stringify(tree).includes(message));
    const wish = tree.ornaments.find(item => item.senderLabel === "Sam");
    assert.equal(wish.state, "sealed");
    const read = await future.request.get(
      `http://127.0.0.1:8000/v1/trees/${tree.tree.id}/wishes/${wish.wishId}`,
      { headers: { Authorization: "Bearer " + process.env.NOOK_SMOKE_TOKEN } },
    );
    assert.equal(read.status(), 423);
    assert.ok(!(await read.text()).includes(message));
  } finally {
    await future.close();
  }
  await page.goto("http://localhost:3100");
  await share.waitFor();
  async function inspect(name) {
    await page.getByRole("button", {name:/Wishes/}).click();
    await page.locator("#accessible-tree-list").getByRole("button", {name}).click();
  }
  await inspect(/Taylor/);
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/Sealed/).first().waitFor();
  const remove = dialog.getByRole("button",{name:"Remove without opening"});
  await remove.click();
  await remove.click();
  await page.getByText("1 wish",{exact:true}).first().waitFor();
  for (let index = 0; index < 10; index++) {
    if (index === 6) await writeFile(process.env.NOOK_SMOKE_MINUTE, "next");
    const receipt = await guest.request.post("http://127.0.0.1:8000/v1/visits/wishes", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { treeToken: new URL(link).hash.slice(7), styleId: "bell", text: "Test", senderMode: "anonymous" },
    });
    assert.equal(receipt.status(), 201);
  }
  // Swap one catalogue entry for an unavailable PNG on the public art route.
  const replacement = structuredClone(manifest);
  replacement.assets.find(asset => asset.id === "ornament.bell").file = "missing-bell.png";
  await page.route("**/art/manifest.json?*", route => route.fulfill({ json: replacement }));
  await page.reload();
  await page.locator('[data-tree-index="1"]').waitFor();
  const fallback = page.locator('.nook-scene-ornament:has(img[src*="/missing-bell.png?sha256="][data-art-missing])').first();
  await fallback.waitFor();
  assert.ok(await fallback.getAttribute("aria-label"));
  assert.equal(await fallback.locator(".nook-ornament-sprite").evaluate(node =>
    getComputedStyle(node).borderTopStyle), "solid");
  await page.getByRole("button", { name: /View Tree 2/ }).press("Enter");
  await page.locator('[data-tree-index="1"][data-tree-active="true"]').waitFor();
  await share.click();
  await page.getByRole("button", {name:"Disable link"}).click();
  await page.getByText(/Sharing is currently disabled/).waitFor();
  await guest.goto(link);
  await guest.getByText("This invitation isn’t active").waitFor();
  await writeFile(process.env.NOOK_SMOKE_RELEASE, "released");
  await page.reload();
  await inspect(/Sam/);
  await dialog.getByText(message, { exact: true }).waitFor();
  await dialog.locator(".wm-viewer-img").nth(1).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll(".wm-viewer-img")].every(img => img.naturalWidth > 0));
  await dialog.getByRole("button", {name:"Close",exact:true}).click();
  await page.getByRole("button",{name:/Secret Santa/}).click();
  await dialog.getByRole("button",{name:"New exchange",exact:true}).click();
  await dialog.getByLabel("Exchange name").fill("Snow exchange");
  await dialog.getByLabel("Gift challenge").selectOption("Handmade");
  await dialog.getByLabel("Join deadline").fill("2026-12-28T12:00");
  await dialog.getByLabel("Giver reveal date").fill("2026-12-30T12:00");
  await dialog.getByRole("button",{name:"Create exchange"}).click();
  await page.getByRole("heading",{name:"Snow exchange",exact:true}).waitFor();
  await page.getByRole("button",{name:"Rotate link"}).click();
  const invitation = await page.locator("input[readonly]").inputValue();
  assert.ok(invitation.startsWith("http://localhost:3100/exchange/join#token="));
  await guest.goto(invitation);
  await guest.getByText("Handmade").waitFor();
  assert.equal(new URL(guest.url()).hash,"");
  await guest.locator("main").getByRole("button",{name:"Sign in",exact:true}).click();
  await guest.locator("#auth-bearer-input").fill(process.env.NOOK_SMOKE_MEMBER);
  await guest.locator("form button[type=submit]").click();
  await guest.getByLabel("Name for this exchange").fill("Robin");
  await guest.getByRole("button",{name:"Join exchange"}).click();
  await guest.getByLabel("Gift ideas").fill("Synthetic gift idea");
  await guest.getByRole("button",{name:"Save wishlist"}).click();
  await guest.getByText("Wishlist saved").waitFor();
  await guest.reload();
  await guest.locator("textarea").first().waitFor();
  assert.equal(await guest.getByLabel("Gift ideas").inputValue(),"Synthetic gift idea");
  for (const [displayName, bearer] of [["Quinn",process.env.NOOK_SMOKE_THIRD],["Sage",process.env.NOOK_SMOKE_FOURTH]]) {
    const join = await guest.request.post("http://127.0.0.1:8000/v1/exchanges/join",{
      headers:{Authorization:"Bearer "+bearer,"Idempotency-Key":crypto.randomUUID()},
      data:{token: new URL(invitation).hash.slice(7),displayName},
    });
    assert.equal(join.status(),200);
  }
  await page.reload();
  await page.getByText("Robin",{exact:true}).first().waitFor();
  assert.equal(await page.getByLabel("Gift ideas").inputValue(),"");
  await page.getByRole("button",{name:"Rotate link"}).click();
  await page.locator("input[readonly]").waitFor();
  await page.getByRole("button",{name:"Add exclusion"}).click();
  await page.getByRole("button",{name:"Save exclusions"}).click();
  await page.getByText("Exclusions saved").waitFor();
  await page.getByRole("button",{name:"Disable link"}).click();
  await page.locator("input[readonly]").waitFor({state:"detached"});
  await page.getByRole("button",{name:"Draw names"}).click();
  const card=page.locator("section[aria-labelledby=assignment-heading]");
  await card.getByRole("button",{name:"Lock recipient before buying"}).click();
  await card.getByRole("button",{name:"Mark gift purchased"}).click();
  await card.getByText("Purchased",{exact:true}).waitFor();
  await guest.reload();
  await guest.getByRole("button",{name:"Lock recipient before buying"}).waitFor();
  await guest.getByRole("button", { name: "Open mailbox" }).click();
  await guest.getByRole("button", { name: "My recipient", exact: true }).click();
  await guest.getByLabel("Anonymous message").fill("Do you like blue?");
  await guest.getByRole("button", { name: "Send message" }).click();
  await guest.getByText("Do you like blue?").waitFor();
  await writeFile(process.env.NOOK_EXCHANGE_RELEASE,"released");
  await guest.reload();
  await guest.getByText(/Your Secret Santa is /).waitFor();
  assert.equal(await guest.getByRole("button",{name:"Lock recipient before buying"}).count(),0);
  assert.deepEqual(errors, []);
  console.log("Live bootstrap, reconnect, private gifts, signed-in and anonymous guest isolation, missing artwork, keyboard grove navigation, mobile sign-in, tree creation, shared customization, consecutive guest wishes, photo and doodle reveal, anonymous message, future-clock denial, sealed removal, revocation, release, exchange creation, join, private wishlists, draw, lock, purchase and giver reveal passed");
} finally {
  await browser.close();
}
