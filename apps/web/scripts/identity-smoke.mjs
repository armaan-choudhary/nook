// Local hosted-export rehearsal. Intercepts same-origin /v1/* and mocked Supabase Auth/Realtime.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { chromium } from "@playwright/test";

const origin = "https://nook.example.invalid";
const supabaseOrigin = "https://supabase.example.invalid";
const hub = "/exchanges/" + "a".repeat(32);
const policy = JSON.parse(
  await readFile(new URL("../../../services/api-ts/policy.json", import.meta.url), "utf8")
);
policy.manifestUrl = `${origin}/art/manifest.json`;

async function serveStatic(route, url) {
  const root = new URL("../out/", import.meta.url);
  let path = decodeURIComponent(url.pathname);
  if (path === "/") path = "/index.html";
  if (["/auth", "/visit", "/exchange/join"].includes(path)) path += ".html";
  if (path === hub) path = "/exchanges/shell.html";
  if (path === hub + ".txt") path = "/exchanges/shell.txt";
  const file = new URL("." + path, root);
  assert.ok(file.href.startsWith(root.href));
  try {
    statSync(file);
    return route.fulfill({ path: file.pathname });
  } catch {
    return route.fulfill({ status: 404, body: "Not found" });
  }
}

const fakeJwt = [
  Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
  Buffer.from(
    JSON.stringify({
      sub: "11111111-1111-1111-1111-111111111111",
      email: "maya@example.invalid",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
  ).toString("base64url"),
  "sig",
].join(".");

const browser = await chromium.launch();
try {
  for (const routePath of ["/auth", "/exchange/join", hub]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const violations = [];
    let signedIn = false;
    let authenticatedRead = false;
    let previews = 0;
    const isJoin = routePath === "/exchange/join";

    page.on("console", (msg) => {
      if (/content security policy/i.test(msg.text())) violations.push(msg.text());
    });

    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === supabaseOrigin && url.pathname === "/auth/v1/token") {
        const body = req.postDataJSON();
        assert.equal(body.email, "maya@example.invalid");
        assert.equal(body.password, "Winter2026!");
        signedIn = true;
        return route.fulfill({
          json: {
            access_token: fakeJwt,
            token_type: "bearer",
            expires_in: 3600,
            refresh_token: "fake-refresh",
            user: {
              id: "11111111-1111-1111-1111-111111111111",
              email: "maya@example.invalid",
              aud: "authenticated",
            },
          },
        });
      }
      if (url.origin === supabaseOrigin) {
        return route.fulfill({ json: {} });
      }
      if (url.origin !== origin) {
        return route.abort();
      }
      if (!url.pathname.startsWith("/v1/")) {
        return serveStatic(route, url);
      }
      if (url.pathname === "/v1/bootstrap") {
        return route.fulfill({
          json: {
            ...policy,
            serverNow: new Date().toISOString(),
            capabilities: {
              photoWishes: true,
              voiceNoteWishes: true,
              doodleWishes: true,
              anonymousThreads: true,
              liveSync: false,
            },
          },
        });
      }
      if (url.pathname === "/v1/exchange-previews") {
        previews += 1;
        return route.fulfill({
          json: {
            name: "Rehearsal",
            canJoin: true,
            budgetMinor: 20000,
            currency: "INR",
            revealAt: policy.season.wishRevealAt,
          },
        });
      }
      assert.ok(signedIn && req.headers().authorization === `Bearer ${fakeJwt}`);
      if (url.pathname === "/v1/exchanges/join") {
        return route.fulfill({ json: { id: hub.split("/")[2] } });
      }
      authenticatedRead = true;
      const data = {
        ["/v1" + hub]: {
          id: hub.split("/")[2],
          name: "Private rehearsal",
          role: "member",
          phase: "open",
          allowedActions: [],
          roster: [],
          version: 1,
          budgetMinor: 20000,
          currency: "INR",
          timeZone: "UTC",
          revealAt: policy.season.wishRevealAt,
          joinUntil: policy.season.acceptingWishesUntil,
        },
        ["/v1" + hub + "/wishlist"]: { ideas: "", dislikes: "", city: "", version: 1 },
        "/v1/me": { userId: "a".repeat(64), displayName: "Maya", version: 1 },
        "/v1/me/tree": { tree: null, canCreateTree: true, ornaments: [] },
        "/v1/me/exchanges": { exchanges: [] },
      };
      assert.ok(Object.hasOwn(data, url.pathname), `Unexpected route: ${url.pathname}`);
      return route.fulfill({ json: data[url.pathname] });
    });

    const hydrated = page.waitForResponse(`${origin}/v1/bootstrap`);
    await page.goto(origin + routePath + (isJoin ? "#token=synthetic-invite" : ""));
    await hydrated;

    if (isJoin || routePath === hub) {
      await page.locator("main").getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByLabel("Email address").waitFor();
    }

    await page.getByLabel("Email address").fill("maya@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("Winter2026!");
    await page.locator("main form").getByRole("button", { name: "Sign in", exact: true }).click();

    if (isJoin) {
      await page.getByLabel("Name for this exchange").waitFor();
      assert.ok(previews >= 1);
    } else if (routePath === hub) {
      await page.getByRole("heading", { name: "Private rehearsal" }).waitFor();
    } else {
      await page.getByRole("button", { name: "Grow my seasonal tree" }).waitFor();
    }

    assert.equal(violations.length, 0, `CSP violations: ${violations.join("; ")}`);
    assert.ok(signedIn && authenticatedRead);
    await context.close();
    console.log(routePath, "Supabase email/password sign-in and static CSP passed");
  }
} finally {
  await browser.close();
}
