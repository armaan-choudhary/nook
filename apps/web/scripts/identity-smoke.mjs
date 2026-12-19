// Local T07 rehearsal only. All identity and API traffic is intercepted.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const origin = "http://127.0.0.1:3110";
const login = "https://login.example.invalid";
const api = "https://api.example.invalid";
const policy = JSON.parse(await readFile(new URL("../../../services/api/policy.json", import.meta.url)));
const browser = await chromium.launch();

try {
  for (const path of ["/auth", "/exchange/join"]) {
    const joining = path === "/exchange/join";
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    let challenge;
    let exchanged = false;
    let authenticated = false;
    let previews = 0;
    const callback = origin + path;
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin) return route.continue();
      if (url.origin === login && url.pathname === "/oauth2/authorize") {
        const params = url.searchParams;
        assert.equal(params.get("response_type"), "code");
        assert.equal(params.get("client_id"), "local-browser");
        assert.equal(params.get("redirect_uri"), callback);
        assert.equal(params.get("code_challenge_method"), "S256");
        assert.ok(params.get("state"));
        challenge = params.get("code_challenge");
        const result = new URL(callback);
        result.searchParams.set("state", params.get("state"));
        result.searchParams.set("code", "synthetic");
        return route.fulfill({ status: 302, headers: { location: result.href } });
      }
      if (url.origin === login && url.pathname === "/oauth2/token") {
        const form = new URLSearchParams(req.postData());
        assert.ok(!exchanged && form.get("code") === "synthetic");
        assert.equal(form.get("redirect_uri"), callback);
        assert.equal(form.get("client_id"), "local-browser");
        assert.ok(createHash("sha256").update(form.get("code_verifier")).digest("base64url") === challenge);
        exchanged = true;
        return route.fulfill({ json: { access_token: "synthetic" } });
      }
      if (url.origin !== api) return route.abort();
      if (url.pathname === "/v1/bootstrap") {
        return route.fulfill({ json: { ...policy, serverNow: new Date().toISOString() } });
      }
      if (url.pathname === "/v1/exchange-previews") {
        assert.ok(req.postDataJSON().token === "synthetic-invite");
        previews++;
        return route.fulfill({ json: { name: "Rehearsal", canJoin: true, budgetMinor: 20000,
          currency: "INR", revealAt: policy.season.wishRevealAt } });
      }
      assert.ok(exchanged && req.headers().authorization === "Bearer synthetic");
      assert.equal(req.method(), "GET");
      authenticated = true;
      const data = {
        "/v1/me": { displayName: "Test" },
        "/v1/me/tree": { tree: null, canCreateTree: true, ornaments: [] },
        "/v1/me/exchanges": { exchanges: [] },
      };
      assert.ok(Object.hasOwn(data, url.pathname));
      return route.fulfill({ json: data[url.pathname] });
    });
    await page.goto(callback + (joining ? "#token=synthetic-invite" : ""));
    const button = joining
      ? page.locator("main").getByRole("button", { name: "Sign in", exact: true })
      : page.getByRole("button", { name: "Continue to sign in" });
    await button.waitFor();
    assert.ok(page.url() === callback);
    await button.click();
    if (joining) {
      await page.getByLabel("Name for this exchange").waitFor();
      await page.waitForFunction(() => document.querySelector("main form input")?.value === "Test");
      assert.ok(previews >= 2);
    } else {
      await page.getByRole("button", { name: "Grow my seasonal tree" }).waitFor();
    }
    assert.ok(page.url() === (joining ? callback : origin + "/"));
    assert.ok(exchanged && authenticated);
    await page.close();
    console.log(path, "simulated PKCE callback and authenticated read passed");
  }
} finally {
  await browser.close();
}
