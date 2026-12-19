import { describe, expect, it } from "vitest";
import { ConfigError, loadRuntimeConfig } from "./env";

describe("loadRuntimeConfig", () => {
  it("rejects missing NEXT_PUBLIC_API_ORIGIN when fixture mode is not enabled", () => {
    expect(() =>
      loadRuntimeConfig({
        NODE_ENV: "development",
      })
    ).toThrow(ConfigError);
  });

  it("rejects fixture mode in production builds", () => {
    expect(() =>
      loadRuntimeConfig({
        NODE_ENV: "production",
        NEXT_PUBLIC_API_ORIGIN: "https://api.example.com",
        NEXT_PUBLIC_FIXTURE_MODE: "opt-in",
      })
    ).toThrow(ConfigError);
  });

  it("accepts explicit opt-in fixture mode in non-production", () => {
    const cfg = loadRuntimeConfig({
      NODE_ENV: "development",
      NEXT_PUBLIC_FIXTURE_MODE: "opt-in",
    });
    expect(cfg.fixtureMode).toBe(true);
    expect(cfg.artBaseUrl).toBe("/art");
  });

  it("accepts valid API origin in production", () => {
    const cfg = loadRuntimeConfig({
      NODE_ENV: "production",
      NEXT_PUBLIC_API_ORIGIN: "https://api.nook.example.com/",
    });
    expect(cfg.fixtureMode).toBe(false);
    expect(cfg.apiOrigin).toBe("https://api.nook.example.com");
  });

  it("rejects missing NEXT_PUBLIC_AUTH_CLIENT_ID when auth issuer is set", () => {
    expect(() =>
      loadRuntimeConfig({
        NODE_ENV: "production",
        NEXT_PUBLIC_API_ORIGIN: "https://api.nook.example.com",
        NEXT_PUBLIC_AUTH_ISSUER: "https://auth.nook.example.com",
      })
    ).toThrow(ConfigError);
  });

  it("rejects invalid NEXT_PUBLIC_APPSYNC_URL", () => {
    expect(() =>
      loadRuntimeConfig({
        NODE_ENV: "production",
        NEXT_PUBLIC_API_ORIGIN: "https://api.nook.example.com",
        NEXT_PUBLIC_APPSYNC_URL: "not-a-url",
      })
    ).toThrow(ConfigError);
  });
});
