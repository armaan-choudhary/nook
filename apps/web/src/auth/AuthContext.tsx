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

function decodeJwtSubject(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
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

function getSafeRuntimeAuthConfig(): { fixtureMode: boolean; authIssuer: string } {
  try {
    const cfg = loadRuntimeConfig();
    return { fixtureMode: cfg.fixtureMode, authIssuer: cfg.authIssuer };
  } catch {
    return { fixtureMode: false, authIssuer: "" };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { fixtureMode, authIssuer } = useMemo(() => getSafeRuntimeAuthConfig(), []);
  const devAccounts: ReadonlyArray<DevAccount> = useMemo(
    () => (process.env.NODE_ENV !== "production" && fixtureMode ? FIXTURE_ACCOUNTS : []),
    [fixtureMode]
  );

  const [userId, setUserId] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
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
        const clientId = process.env.NEXT_PUBLIC_AUTH_CLIENT_ID ?? "nook-web";
        const path = window.location.pathname;
        if (!["/", "/auth", "/exchange/join"].includes(path)) return;
        const redirectUri = `${window.location.origin}${path}`;
        const body = new URLSearchParams({
          grant_type: "authorization_code",
          client_id: clientId,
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
            if (!res.ok) return;
            const data = (await res.json()) as {
              access_token?: string;
            };
            const nextToken = data.access_token ?? null;
            if (nextToken) {
              window.sessionStorage.setItem(LIVE_TOKEN_KEY, nextToken);
              if (path === "/auth" && hub && /^\/exchanges\/[0-9a-f]{32}$/.test(hub)) {
                window.location.replace(hub);
                return;
              }
              setToken(nextToken);
              setUserId(decodeJwtSubject(nextToken) ?? "user");
            }
          })
          .catch(() => setToken(null));
        return;
      }
    }

    const savedToken = window.sessionStorage.getItem(LIVE_TOKEN_KEY);
    if (savedToken) {
      setToken(savedToken);
      setUserId(decodeJwtSubject(savedToken) ?? "user");
    }
  }, [authIssuer, devAccounts, fixtureMode]);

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
        const verifier = generateRandomUrlSafe(48);
        const state = generateRandomUrlSafe(24);
        const challenge = await computePkceChallenge(verifier);
        window.sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
        window.sessionStorage.setItem(PKCE_STATE_KEY, state);

        const clientId = process.env.NEXT_PUBLIC_AUTH_CLIENT_ID ?? "nook-web";
        const current = window.location.pathname;
        const isHub = /^\/exchanges\/[0-9a-f]{32}$/.test(current);
        const path = isHub ? "/auth" : current;
        if (!["/", "/auth", "/exchange/join"].includes(path)) return;
        if (isHub) window.sessionStorage.setItem(RETURN_HUB, current);
        else window.sessionStorage.removeItem(RETURN_HUB);
        const redirectUri = `${window.location.origin}${path}`;
        const authUrl = new URL(`${authIssuer}/oauth2/authorize`);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("client_id", clientId);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("scope", "openid profile email");
        authUrl.searchParams.set("code_challenge_method", "S256");
        authUrl.searchParams.set("code_challenge", challenge);
        authUrl.searchParams.set("state", state);
        window.location.assign(authUrl.toString());
      }
    },
    [authIssuer, devAccounts, fixtureMode, resetSession]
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
      devAccounts,
      signIn,
      signOut,
      switchDevAccount,
      sessionVersion,
    }),
    [
      authIssuer,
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
