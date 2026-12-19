// Local T07 rehearsal only. All identity and API traffic is intercepted.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

// Optional offline rehearsal of a dev static export with synthetic domains.
const release = process.env.NOOK_TEST_RELEASE;
if (release) assert.match(release, /^[a-zA-Z0-9_-]+$/);
const origin = release ? "https://web.example.invalid" : "http://127.0.0.1:3110";
const hub = "/exchanges/" + "a".repeat(32);
const login = "https://login.example.invalid";
const api = "https://api.example.invalid";
const policy = JSON.parse(await readFile(new URL("../../../services/api/policy.json", import.meta.url)));
const routes = ["/auth", "/exchange/join"];
if (release) {
  policy.manifestUrl = origin + "/art/releases/dev/" + policy.artRevision + "/manifest.json";
  routes.push(hub);
}

async function serveStatic(route, url) {
  const root = new URL(`../../../dist/hosting/dev/${release}/`, import.meta.url);
  let path = decodeURIComponent(url.pathname);
  if (path === "/") path = "/index.html";
  if (["/auth", "/visit", "/exchange/join"].includes(path)) path += ".html";
  if (path === hub) path = "/exchanges/shell.html";
  if (path === hub + ".txt") path = "/exchanges/shell.txt";
  const prefix = path.startsWith("/art/releases/") ? "" : "/web/dev/" + release;
  const file = new URL("." + prefix + path, root);
  assert.ok(file.href.startsWith(root.href));
  return route.fulfill({ path: file.pathname });
}

const browser = await chromium.launch();

try {
  for (const path of routes) {
    const joining = path === "/exchange/join";
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    let challenge;
    let exchanged = false;
    let authenticated = false;
    let previews = 0;
    let confirmed = false;
    const callback = origin + (path === hub ? "/auth" : path);
    const violations = [];
    page.on("console", message => {
      if (/content security policy/i.test(message.text())) violations.push(message.type());
    });
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin) return release ? serveStatic(route, url) : route.continue();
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
        // A fresh navigation keeps the callback inside Playwright routing even
        // in browsers that do not intercept the next hop of a synthetic 302.
        return route.fulfill({
          contentType: "text/html",
          body: `<a href="${result.href.replaceAll("&", "&amp;")}">Confirm simulated account</a>`,
        });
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
      if (url.pathname === "/v1/exchanges/join") {
        assert.ok(joining && confirmed && req.method() === "POST");
        assert.ok(req.postDataJSON().token === "synthetic-invite");
        return route.fulfill({ json: { id: hub.split("/")[2] } });
      }
      assert.equal(req.method(), "GET");
      authenticated = true;
      const data = {
        ["/v1" + hub]: { id: hub.split("/")[2], name: "Private rehearsal", role: "member",
          phase: "open", allowedActions: [], roster: [], version: 1, budgetMinor: 20000,
          currency: "INR", timeZone: "UTC", revealAt: policy.season.wishRevealAt,
          joinUntil: policy.season.acceptingWishesUntil },
        ["/v1" + hub + "/wishlist"]: { ideas: "", dislikes: "", city: "", version: 1 },
        "/v1/me": { displayName: "Test" },
        "/v1/me/tree": { tree: null, canCreateTree: true, ornaments: [] },
        "/v1/me/exchanges": { exchanges: [] },
      };
      assert.ok(Object.hasOwn(data, url.pathname));
      return route.fulfill({ json: data[url.pathname] });
    });
    // The static sign-in form is visible before React attaches its handler.
    // Bootstrap begins in ApiProvider's first effect, after hydration.
    const hydrated = page.waitForResponse(api + "/v1/bootstrap");
    await page.goto(origin + path + (joining ? "#token=synthetic-invite" : ""));
    await hydrated;
    const button = joining || path === hub
      ? page.locator("main").getByRole("button", { name: "Sign in", exact: true })
      : page.getByRole("button", { name: "Continue to sign in" });
    await button.waitFor();
    assert.ok(page.url() === origin + path);
    await button.click();
    await page.getByRole("link", { name: "Confirm simulated account" }).waitFor();
    assert.ok(challenge);
    const exchange = page.waitForResponse(login + "/oauth2/token");
    await page.getByRole("link", { name: "Confirm simulated account" }).click();
    await exchange;
    assert.ok(exchanged);
    if (joining) {
      await page.getByLabel("Name for this exchange").waitFor();
      await page.waitForFunction(() => document.querySelector("main form input")?.value === "Test");
      assert.ok(previews >= 2);
    } else if (path === hub) {
      await page.getByRole("heading", { name: "Private rehearsal" }).waitFor();
    } else {
      await page.getByRole("button", { name: "Grow my seasonal tree" }).waitFor();
    }
    assert.ok(page.url() === origin + (path === "/auth" ? "/" : path));
    if (release && joining) {
      confirmed = true;
      await page.getByRole("button", { name: "Join exchange" }).click();
      await page.getByRole("heading", { name: "Private rehearsal" }).waitFor();
      assert.ok(page.url() === origin + hub);
    }
    if (release && path === "/auth") {
      await page.waitForFunction(() =>
        document.querySelector('img[src^="/art/releases/dev/"][src*="?sha256="]')?.naturalWidth > 0
      );
      await page.goto(origin + "/visit");
      await page.getByText("This invitation isn’t active").waitFor();
    }
    assert.deepEqual(violations, []);
    assert.ok(exchanged && authenticated);
    await page.close();
    console.log(path, "simulated PKCE callback and authenticated read passed");
  }
} finally {
  await browser.close();
}
