export interface RuntimeConfig {
  apiOrigin: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  artBaseUrl: string;
  fixtureMode: boolean;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function isValidUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validates deployment and development runtime configuration.
 * Never silently falls back to demo/fixture data if required origins are missing.
 */
export function loadRuntimeConfig(
  source: Record<string, string | undefined> = {
    NEXT_PUBLIC_API_ORIGIN: process.env.NEXT_PUBLIC_API_ORIGIN,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_ART_BASE_URL: process.env.NEXT_PUBLIC_ART_BASE_URL,
    NEXT_PUBLIC_FIXTURE_MODE: process.env.NEXT_PUBLIC_FIXTURE_MODE,
    NODE_ENV: process.env.NODE_ENV,
  }
): RuntimeConfig {
  const isProd = source.NODE_ENV === "production";
  const fixtureMode = !isProd && source.NEXT_PUBLIC_FIXTURE_MODE === "opt-in";

  if (isProd && source.NEXT_PUBLIC_FIXTURE_MODE === "opt-in") {
    throw new ConfigError("NEXT_PUBLIC_FIXTURE_MODE=opt-in is forbidden in production builds.");
  }

  const supabaseUrl = source.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  if (supabaseUrl && !isValidUrl(supabaseUrl)) {
    throw new ConfigError(`Invalid NEXT_PUBLIC_SUPABASE_URL: "${supabaseUrl}". Expected http(s) URL.`);
  }

  const supabaseAnonKey = source.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  if (supabaseUrl && !fixtureMode && !supabaseAnonKey) {
    throw new ConfigError(
      "Missing NEXT_PUBLIC_SUPABASE_ANON_KEY. Required when NEXT_PUBLIC_SUPABASE_URL is set."
    );
  }

  const apiOrigin = source.NEXT_PUBLIC_API_ORIGIN?.trim() ?? "";
  if (apiOrigin && !isValidUrl(apiOrigin)) {
    throw new ConfigError(`Invalid NEXT_PUBLIC_API_ORIGIN: "${apiOrigin}". Expected http(s) URL.`);
  }

  // In Supabase mode, empty apiOrigin defaults to same-origin (/v1/* on Netlify).
  if (!fixtureMode && !apiOrigin && !supabaseUrl) {
    throw new ConfigError(
      "Missing NEXT_PUBLIC_API_ORIGIN or NEXT_PUBLIC_SUPABASE_URL. Provide a valid API/Supabase configuration or explicitly set NEXT_PUBLIC_FIXTURE_MODE=opt-in in development."
    );
  }

  const artBaseUrl = source.NEXT_PUBLIC_ART_BASE_URL?.trim() || "/art";

  return {
    apiOrigin: apiOrigin.replace(/\/+$/, ""),
    supabaseUrl: supabaseUrl.replace(/\/+$/, ""),
    supabaseAnonKey,
    artBaseUrl: artBaseUrl.replace(/\/+$/, ""),
    fixtureMode,
  };
}
