import { describe, expect, it } from "vitest";
import { ConfigError, loadRuntimeConfig } from "./env";

describe("loadRuntimeConfig", () => {
  it("rejects missing API and Supabase config when fixture mode is not enabled", () => {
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

  it("defaults apiOrigin to empty (same-origin) when Supabase config is set", () => {
    const cfg = loadRuntimeConfig({
      NODE_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co/",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-123",
    });
    expect(cfg.apiOrigin).toBe("");
    expect(cfg.supabaseUrl).toBe("https://demo.supabase.co");
    expect(cfg.supabaseAnonKey).toBe("anon-key-123");
  });

  it("rejects missing NEXT_PUBLIC_SUPABASE_ANON_KEY when Supabase URL is set", () => {
    expect(() =>
      loadRuntimeConfig({
        NODE_ENV: "production",
        NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      })
    ).toThrow(ConfigError);
  });

  it("rejects invalid NEXT_PUBLIC_SUPABASE_URL", () => {
    expect(() =>
      loadRuntimeConfig({
        NODE_ENV: "production",
        NEXT_PUBLIC_API_ORIGIN: "https://api.nook.example.com",
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
      })
    ).toThrow(ConfigError);
  });
});
