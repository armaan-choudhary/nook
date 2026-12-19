export interface RuntimeConfig {
  apiOrigin: string;
  authIssuer: string;
  authClientId: string;
  appSyncUrl: string;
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
 * Never silently falls back to demo/fixture data if API_ORIGIN is missing.
 */
export function loadRuntimeConfig(
  source: Record<string, string | undefined> = {
    NEXT_PUBLIC_API_ORIGIN: process.env.NEXT_PUBLIC_API_ORIGIN,
    NEXT_PUBLIC_AUTH_ISSUER: process.env.NEXT_PUBLIC_AUTH_ISSUER,
    NEXT_PUBLIC_AUTH_CLIENT_ID: process.env.NEXT_PUBLIC_AUTH_CLIENT_ID,
    NEXT_PUBLIC_APPSYNC_URL: process.env.NEXT_PUBLIC_APPSYNC_URL,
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

  const apiOrigin = source.NEXT_PUBLIC_API_ORIGIN?.trim() ?? "";
  if (!fixtureMode) {
    if (!apiOrigin) {
      throw new ConfigError(
        "Missing NEXT_PUBLIC_API_ORIGIN. Provide a valid API origin or explicitly set NEXT_PUBLIC_FIXTURE_MODE=opt-in in development."
      );
    }
    if (!isValidUrl(apiOrigin)) {
      throw new ConfigError(`Invalid NEXT_PUBLIC_API_ORIGIN: "${apiOrigin}". Expected http(s) URL.`);
    }
  }

  const authIssuer = source.NEXT_PUBLIC_AUTH_ISSUER?.trim() ?? "";
  if (authIssuer && !isValidUrl(authIssuer)) {
    throw new ConfigError(`Invalid NEXT_PUBLIC_AUTH_ISSUER: "${authIssuer}".`);
  }

  const authClientId = source.NEXT_PUBLIC_AUTH_CLIENT_ID?.trim() ?? "";
  if (authIssuer && !fixtureMode && !authClientId) {
    throw new ConfigError(
      "Missing NEXT_PUBLIC_AUTH_CLIENT_ID. Required when NEXT_PUBLIC_AUTH_ISSUER is set."
    );
  }

  const appSyncUrl = source.NEXT_PUBLIC_APPSYNC_URL?.trim() ?? "";
  if (appSyncUrl && !isValidUrl(appSyncUrl)) {
    throw new ConfigError(`Invalid NEXT_PUBLIC_APPSYNC_URL: "${appSyncUrl}". Expected http(s) URL.`);
  }

  const artBaseUrl = source.NEXT_PUBLIC_ART_BASE_URL?.trim() || "/art";

  return {
    apiOrigin: apiOrigin.replace(/\/+$/, ""),
    authIssuer: authIssuer.replace(/\/+$/, ""),
    authClientId,
    appSyncUrl: appSyncUrl.replace(/\/+$/, ""),
    artBaseUrl: artBaseUrl.replace(/\/+$/, ""),
    fixtureMode,
  };
}
