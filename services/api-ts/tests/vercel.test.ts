import assert from "node:assert/strict";
import { it } from "node:test";
import endpoint from "../../../api/nook.js";

it("serves original and rewritten API URLs with the Vercel production origin", async () => {
  const env = process.env;
  try {
    process.env = {
      VERCEL: "1",
      VERCEL_PROJECT_PRODUCTION_URL: "nook.example.invalid",
      NEXT_PUBLIC_SUPABASE_URL: "https://supabase.example.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "mock",
      SUPABASE_DB_URL: "postgres://localhost:5432/unused",
      LINK_SECRET: "synthetic-test-only".repeat(3),
    };
    const root = "https://preview.example.invalid";
    const health = await endpoint.fetch(new Request(root + "/v1/health"));
    assert.equal(health.status, 200);
    const bootstrap = await endpoint.fetch(new Request(root + "/api/nook?__nook_route=bootstrap"));
    assert.equal(bootstrap.status, 200);
    assert.equal((await bootstrap.json() as {manifestUrl: string}).manifestUrl,
      "https://nook.example.invalid/art/manifest.json");
    const invalid = await endpoint.fetch(new Request(root + "/api/nook?__nook_route=visits", {
      method: "POST", body: "{", headers: {"content-type": "application/json"},
    }));
    assert.equal(invalid.status, 400);
  } finally {
    process.env = env;
  }
});
