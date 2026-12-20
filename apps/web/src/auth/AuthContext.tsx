"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { loadRuntimeConfig } from "@/config/env";
import { FIXTURE_ACCOUNTS } from "@/fixtures/fixtureApiClient";

export interface DevAccount {
  userId: string;
  displayName: string;
}

export interface AuthContextValue {
  userId: string | null;
  token: string | null;
  isAuthenticated: boolean;
  isFixtureMode: boolean;
  hasAuthIssuer: boolean;
  authError: string | null;
  clearAuthError: () => void;
  devAccounts: ReadonlyArray<DevAccount>;
  signIn: (tokenOrAccountId?: string) => Promise<void>;
  signOut: () => void;
  switchDevAccount: (nextUserId: string) => void;
  sessionVersion: number;
}

const FIXTURE_USER_KEY = "nook.fixture.userId";
const RETURN_HUB = "nook.pkce.returnHub";
const LIVE_TOKEN_KEY = "nook.auth.token";
const PKCE_VERIFIER_KEY = "nook.pkce.verifier";
const PKCE_STATE_KEY = "nook.pkce.state";

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizePath(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as unknown;
    return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function decodeJwtSubject(token: string): string | null {
  const payload = decodeJwtPayload(token);
  return typeof payload?.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
}

function isJwtExpired(token: string): boolean {
  // Opaque bearer tokens (used by loopback dev/smoke) carry no client-readable exp;
  // let the server validate them. Fail closed on 3-part JWTs with invalid/missing exp.
  if (token.split(".").length !== 3) {
    return false;
  }
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return true;
  }
  return payload.exp * 1000 <= Date.now();
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function generateRandomUrlSafe(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function computePkceChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return toBase64Url(new Uint8Array(digest));
}

function getSafeRuntimeAuthConfig(): { fixtureMode: boolean; authIssuer: string; authClientId: string } {
  try {
    const cfg = loadRuntimeConfig();
    return { fixtureMode: cfg.fixtureMode, authIssuer: cfg.authIssuer, authClientId: cfg.authClientId };
  } catch {
    return { fixtureMode: false, authIssuer: "", authClientId: "" };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { fixtureMode, authIssuer, authClientId } = useMemo(() => getSafeRuntimeAuthConfig(), []);
  const devAccounts: ReadonlyArray<DevAccount> = useMemo(
    () => (process.env.NODE_ENV !== "production" && fixtureMode ? FIXTURE_ACCOUNTS : []),
    [fixtureMode]
  );

  const [userId, setUserId] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const clearAuthError = useCallback(() => setAuthError(null), []);
  // Even two opaque local tokens can share the same fallback user ID.
  const [sessionVersion, setSessionVersion] = useState(0);
  const resetSession = useCallback(() => setSessionVersion(version => version + 1), []);

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  // Restore sessionStorage state and handle Cognito PKCE callback on mount.
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    if (fixtureMode) {
      const savedUserId = window.sessionStorage.getItem(FIXTURE_USER_KEY);
      if (savedUserId && devAccounts.some((acc) => acc.userId === savedUserId)) {
        setUserId(savedUserId);
      }
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");

    if (code && state && authIssuer) {
      window.history.replaceState(window.history.state, "", window.location.pathname);
      const expectedState = window.sessionStorage.getItem(PKCE_STATE_KEY);
      const verifier = window.sessionStorage.getItem(PKCE_VERIFIER_KEY);
      const hub = window.sessionStorage.getItem(RETURN_HUB);
      window.sessionStorage.removeItem(RETURN_HUB);
      window.sessionStorage.removeItem(PKCE_STATE_KEY);
      window.sessionStorage.removeItem(PKCE_VERIFIER_KEY);

      if (expectedState && verifier && state === expectedState) {
        const path = normalizePath(window.location.pathname);
        if (!["/", "/auth", "/exchange/join"].includes(path)) return;
        if (!authClientId) {
          setAuthError("Sign-in is not configured properly. Please try again later.");
          return;
        }
        const redirectUri = `${window.location.origin}${path}`;
        const body = new URLSearchParams({
          grant_type: "authorization_code",
          client_id: authClientId,
          code,
          redirect_uri: redirectUri,
          code_verifier: verifier,
        });

        void fetch(`${authIssuer}/oauth2/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        })
          .then(async (res) => {
            if (!res.ok) {
              setAuthError("Sign-in could not be completed. Please try again.");
              return;
            }
            const data = (await res.json()) as {
              access_token?: string;
            };
            const nextToken = data.access_token ?? null;
            if (!nextToken) {
              setAuthError("Sign-in could not be completed. Please try again.");
              return;
            }
            setAuthError(null);
            window.sessionStorage.setItem(LIVE_TOKEN_KEY, nextToken);
            const normalizedHub = hub ? normalizePath(hub) : "";
            if (path === "/auth" && normalizedHub && /^\/exchanges\/[0-9a-f]{32}$/.test(normalizedHub)) {
              window.location.replace(normalizedHub);
              return;
            }
            setToken(nextToken);
            setUserId(decodeJwtSubject(nextToken) ?? "user");
          })
          .catch(() => {
            setToken(null);
            setAuthError("Sign-in could not be completed. Please try again.");
          });
        return;
      }
      setAuthError("Your sign-in session expired or did not match. Please try again.");
      return;
    }

    const savedToken = window.sessionStorage.getItem(LIVE_TOKEN_KEY);
    if (savedToken) {
      if (isJwtExpired(savedToken)) {
        window.sessionStorage.removeItem(LIVE_TOKEN_KEY);
        return;
      }
      setToken(savedToken);
      setUserId(decodeJwtSubject(savedToken) ?? "user");
    }
  }, [authClientId, authIssuer, devAccounts, fixtureMode]);

  const signIn = useCallback(
    async (tokenOrAccountId?: string) => {
      if (fixtureMode) {
        const target =
          (tokenOrAccountId &&
            devAccounts.find((acc) => acc.userId === tokenOrAccountId)?.userId) ??
          devAccounts[0]?.userId ??
          null;
        if (!target) return;
        resetSession();
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(FIXTURE_USER_KEY, target);
        }
        setUserId(target);
        setToken(null);
        return;
      }

      const trimmed = tokenOrAccountId?.trim();
      if (trimmed) {
        resetSession();
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(LIVE_TOKEN_KEY, trimmed);
        }
        setToken(trimmed);
        setUserId(decodeJwtSubject(trimmed) ?? "user");
        return;
      }

      if (authIssuer && typeof window !== "undefined") {
        if (!authClientId) {
          setAuthError("Sign-in is not configured properly. Please try again later.");
          return;
        }
        setAuthError(null);
        const verifier = generateRandomUrlSafe(48);
        const state = generateRandomUrlSafe(24);
        const challenge = await computePkceChallenge(verifier);
        window.sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
        window.sessionStorage.setItem(PKCE_STATE_KEY, state);

        const current = normalizePath(window.location.pathname);
        const isHub = /^\/exchanges\/[0-9a-f]{32}$/.test(current);
        const path = isHub ? "/auth" : current;
        if (!["/", "/auth", "/exchange/join"].includes(path)) return;
        if (isHub) window.sessionStorage.setItem(RETURN_HUB, current);
        else window.sessionStorage.removeItem(RETURN_HUB);
        const redirectUri = `${window.location.origin}${path}`;
        const authUrl = new URL(`${authIssuer}/oauth2/authorize`);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("client_id", authClientId);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("scope", "openid profile email");
        authUrl.searchParams.set("code_challenge_method", "S256");
        authUrl.searchParams.set("code_challenge", challenge);
        authUrl.searchParams.set("state", state);
        window.location.assign(authUrl.toString());
      }
    },
    [authClientId, authIssuer, devAccounts, fixtureMode, resetSession]
  );

  const signOut = useCallback(() => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(FIXTURE_USER_KEY);
      window.sessionStorage.removeItem(LIVE_TOKEN_KEY);
      window.sessionStorage.removeItem(RETURN_HUB);
      window.sessionStorage.removeItem(PKCE_VERIFIER_KEY);
      window.sessionStorage.removeItem(PKCE_STATE_KEY);
    }
    setUserId(null);
    setToken(null);
    resetSession();
  }, [resetSession]);

  const switchDevAccount = useCallback(
    (nextUserId: string) => {
      if (!fixtureMode) return;
      const valid = devAccounts.some((acc) => acc.userId === nextUserId);
      if (!valid) return;
      resetSession();
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(FIXTURE_USER_KEY, nextUserId);
      }
      setUserId(nextUserId);
      setToken(null);
    },
    [devAccounts, fixtureMode, resetSession]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      userId,
      token,
      isAuthenticated: fixtureMode ? Boolean(userId) : Boolean(token),
      isFixtureMode: fixtureMode,
      hasAuthIssuer: Boolean(authIssuer),
      authError,
      clearAuthError,
      devAccounts,
      signIn,
      signOut,
      switchDevAccount,
      sessionVersion,
    }),
    [
      authError,
      authIssuer,
      clearAuthError,
      devAccounts,
      fixtureMode,
      sessionVersion,
      signIn,
      signOut,
      switchDevAccount,
      token,
      userId,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
