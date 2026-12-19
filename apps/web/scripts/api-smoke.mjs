// Run against the fixture-disabled web build and a loopback API only.
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium, request } from "@playwright/test";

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
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const visit = guest.waitForResponse("http://127.0.0.1:8000/v1/visits");
  await guest.goto(link);
  const visitor = await visit;
  assert.equal(visitor.status(), 200);
  assert.ok(!/Private lights|Private bells|exchanges|giftStyleId/.test(await visitor.text()));
  await guest.getByRole("button", { name: "Hang a wish" }).waitFor();
  assert.equal(await guest.locator(".nook-scene-gift").count(), 0);
  assert.equal(new URL(guest.url()).hash, "");
  guest.on("pageerror", error => errors.push(error.message));
  async function send(name, text) {
    const action = name => guest.getByRole("button", {name, exact:true});
    await action("Hang a wish").click();
    await guest.getByRole("radio").first().click();
    await action("Write your wish").click();
    await guest.getByLabel("Your wish", {exact:true}).fill(text);
    await guest.getByLabel("Your name", {exact:true}).fill(name);
    await action("Preview wish").click();
    const delivery = guest.waitForResponse("http://127.0.0.1:8000/v1/visits/wishes");
    await action("Hang on tree").click();
    assert.equal((await delivery).status(),201);
    await action("Back to tree").click();
  }
  await send("Sam", "Synthetic holiday message");
  await send("Taylor", "Discard this note");
  assert.equal(await guest.locator("#customize-tree").count(), 0);
  // Refresh the tree version after the guest writes.
  await page.reload();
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
  await dialog.getByText("Synthetic holiday message").waitFor();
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
  await writeFile(process.env.NOOK_EXCHANGE_RELEASE,"released");
  await guest.reload();
  await guest.getByText(/Your Secret Santa is /).waitFor();
  assert.equal(await guest.getByRole("button",{name:"Lock recipient before buying"}).count(),0);
  assert.deepEqual(errors, []);
  console.log("Live bootstrap, reconnect, private gifts, guest isolation, missing artwork, keyboard grove navigation, mobile sign-in, tree creation, guest submission, sealed removal, revocation, release, exchange creation, join, private wishlists, draw, lock, purchase and giver reveal passed");
} finally {
  await browser.close();
}
