/**
 * Server-side Supabase Auth access token verification.
 * Calls /auth/v1/user so HS256, ES256/RS256 signing keys, expiry, and revocation are enforced.
 */

export type TokenVerifier = (bearerToken: string) => Promise<string | null>;

export function createSupabaseTokenVerifier(options: {
  supabaseUrl: string;
  serviceRoleKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): TokenVerifier {
  const userUrl = `${options.supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`;
  const serviceRoleKey = options.serviceRoleKey;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 4000;

  return async (bearerToken: string): Promise<string | null> => {
    const token = bearerToken.trim();
    if (!token || token.length > 8192) {
      return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(userUrl, {
        method: "GET",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as { id?: unknown };
      if (typeof data?.id !== "string" || data.id.length === 0 || data.id.length > 128) {
        return null;
      }
      return data.id;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}
