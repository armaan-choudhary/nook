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
import { getSupabaseClient } from "@/auth/supabase";
import { loadRuntimeConfig } from "@/config/env";
import { FIXTURE_ACCOUNTS } from "@/fixtures/fixtureApiClient";

export interface DevAccount {
  userId: string;
  displayName: string;
}

export interface AuthActionResult {
  ok: boolean;
  needsConfirmation?: boolean;
  error?: string;
}

export interface AuthContextValue {
  userId: string | null;
  token: string | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  isFixtureMode: boolean;
  hasSupabaseAuth: boolean;
  authError: string | null;
  clearAuthError: () => void;
  devAccounts: ReadonlyArray<DevAccount>;
  signIn: (tokenOrAccountId?: string) => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<AuthActionResult>;
  signUpWithPassword: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<AuthActionResult>;
  signOut: () => void;
  switchDevAccount: (nextUserId: string) => void;
  sessionVersion: number;
}

const FIXTURE_USER_KEY = "nook.fixture.userId";
const LIVE_TOKEN_KEY = "nook.auth.token";

const AuthContext = createContext<AuthContextValue | null>(null);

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

function getSafeRuntimeAuthConfig(): {
  fixtureMode: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
} {
  try {
    const cfg = loadRuntimeConfig();
    return {
      fixtureMode: cfg.fixtureMode,
      supabaseUrl: cfg.supabaseUrl,
      supabaseAnonKey: cfg.supabaseAnonKey,
    };
  } catch {
    return { fixtureMode: false, supabaseUrl: "", supabaseAnonKey: "" };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { fixtureMode, supabaseUrl, supabaseAnonKey } = useMemo(
    () => getSafeRuntimeAuthConfig(),
    []
  );
  const hasSupabaseAuth = !fixtureMode && Boolean(supabaseUrl && supabaseAnonKey);
  const supabase = useMemo(
    () => (hasSupabaseAuth ? getSupabaseClient(supabaseUrl, supabaseAnonKey) : null),
    [hasSupabaseAuth, supabaseAnonKey, supabaseUrl]
  );

  const devAccounts: ReadonlyArray<DevAccount> = useMemo(
    () => (process.env.NODE_ENV !== "production" && fixtureMode ? FIXTURE_ACCOUNTS : []),
    [fixtureMode]
  );

  const [userId, setUserId] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const clearAuthError = useCallback(() => setAuthError(null), []);
  // Even two opaque local tokens can share the same fallback user ID.
  const [sessionVersion, setSessionVersion] = useState(0);
  const resetSession = useCallback(() => setSessionVersion((version) => version + 1), []);

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  // Restore session state (fixture mode, Supabase Auth, or local bearer token mode).
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    if (fixtureMode) {
      const savedUserId = window.sessionStorage.getItem(FIXTURE_USER_KEY);
      if (savedUserId && devAccounts.some((acc) => acc.userId === savedUserId)) {
        setUserId(savedUserId);
      }
      setAuthLoading(false);
      return;
    }

    if (supabase) {
      let active = true;
      let hasStoredSession = false;
      try {
        hasStoredSession = Object.keys(window.localStorage).some(
          (key) => key.startsWith("sb-") && key.endsWith("-auth-token")
        );
      } catch {
        hasStoredSession = false;
      }
      if (!hasStoredSession) {
        setAuthLoading(false);
      }

      void supabase.auth
        .getSession()
        .then(({ data, error }) => {
          if (!active) return;
          if (error) {
            setAuthError("Your sign-in session could not be restored. Please sign in again.");
            setToken(null);
            setUserId(null);
            return;
          }
          const session = data.session;
          if (session?.access_token) {
            setToken(session.access_token);
            setUserId(session.user.id);
          } else {
            setToken(null);
            setUserId(null);
          }
        })
        .catch(() => {
          if (!active) return;
          setAuthError("Your sign-in session could not be restored. Please sign in again.");
          setToken(null);
          setUserId(null);
        })
        .finally(() => {
          if (active) setAuthLoading(false);
        });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        if (session?.access_token) {
          setToken(session.access_token);
          setUserId(session.user.id);
        } else {
          setToken(null);
          setUserId(null);
        }
        setAuthLoading(false);
      });

      return () => {
        active = false;
        subscription.unsubscribe();
      };
    }

    const savedToken = window.sessionStorage.getItem(LIVE_TOKEN_KEY);
    if (savedToken) {
      if (isJwtExpired(savedToken)) {
        window.sessionStorage.removeItem(LIVE_TOKEN_KEY);
      } else {
        setToken(savedToken);
        setUserId(decodeJwtSubject(savedToken) ?? "user");
      }
    }
    setAuthLoading(false);
  }, [devAccounts, fixtureMode, supabase]);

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
      if (trimmed && !supabase) {
        resetSession();
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(LIVE_TOKEN_KEY, trimmed);
        }
        setToken(trimmed);
        setUserId(decodeJwtSubject(trimmed) ?? "user");
      }
    },
    [devAccounts, fixtureMode, resetSession, supabase]
  );

  const signInWithPassword = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!supabase) {
        return { ok: false, error: "Email sign-in is not configured." };
      }
      setAuthError(null);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        const message = error.message || "Invalid email or password.";
        setAuthError(message);
        return { ok: false, error: message };
      }
      if (!data.session?.access_token) {
        const message = "Sign-in could not be completed. Please try again.";
        setAuthError(message);
        return { ok: false, error: message };
      }
      resetSession();
      setToken(data.session.access_token);
      setUserId(data.session.user.id);
      return { ok: true };
    },
    [resetSession, supabase]
  );

  const signUpWithPassword = useCallback(
    async (
      email: string,
      password: string,
      displayName?: string
    ): Promise<AuthActionResult> => {
      if (!supabase) {
        return { ok: false, error: "Account creation is not configured." };
      }
      setAuthError(null);
      const trimmedName = displayName?.trim() ?? "";
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: trimmedName ? { data: { display_name: trimmedName } } : undefined,
      });
      if (error) {
        const message = error.message || "Could not create account. Please try again.";
        setAuthError(message);
        return { ok: false, error: message };
      }
      if (!data.session?.access_token) {
        return { ok: true, needsConfirmation: true };
      }
      resetSession();
      setToken(data.session.access_token);
      setUserId(data.session.user.id);
      return { ok: true, needsConfirmation: false };
    },
    [resetSession, supabase]
  );

  const signOut = useCallback(() => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(FIXTURE_USER_KEY);
      window.sessionStorage.removeItem(LIVE_TOKEN_KEY);
    }
    if (supabase) {
      void supabase.auth.signOut();
    }
    setUserId(null);
    setToken(null);
    resetSession();
  }, [resetSession, supabase]);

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
      authLoading,
      isFixtureMode: fixtureMode,
      hasSupabaseAuth,
      authError,
      clearAuthError,
      devAccounts,
      signIn,
      signInWithPassword,
      signUpWithPassword,
      signOut,
      switchDevAccount,
      sessionVersion,
    }),
    [
      authError,
      authLoading,
      clearAuthError,
      devAccounts,
      fixtureMode,
      hasSupabaseAuth,
      sessionVersion,
      signIn,
      signInWithPassword,
      signOut,
      signUpWithPassword,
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
