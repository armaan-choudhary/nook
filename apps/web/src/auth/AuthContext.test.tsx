import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthProvider, useAuth } from "./AuthContext";

const mockConfig = {
  apiOrigin: "https://api.example.com",
  supabaseUrl: "",
  supabaseAnonKey: "",
  artBaseUrl: "/art",
  fixtureMode: false,
};

const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockSignOut = vi.fn().mockResolvedValue({ error: null });
const mockGetSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
const mockOnAuthStateChange = vi.fn().mockReturnValue({
  data: { subscription: { unsubscribe: vi.fn() } },
});

vi.mock("@/config/env", () => ({
  loadRuntimeConfig: () => mockConfig,
}));

vi.mock("@/auth/supabase", () => ({
  getSupabaseClient: (url: string, key: string) =>
    url && key
      ? {
          auth: {
            getSession: mockGetSession,
            onAuthStateChange: mockOnAuthStateChange,
            signInWithPassword: mockSignInWithPassword,
            signUp: mockSignUp,
            signOut: mockSignOut,
          },
        }
      : null,
}));

function makeJwt(payload: Record<string, unknown>): string {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64({ alg: "HS256" })}.${b64(payload)}.sig`;
}

function Probe() {
  const { isAuthenticated, authLoading, hasSupabaseAuth, authError, signInWithPassword, signUpWithPassword, signOut } = useAuth();
  return (
    <div>
      <span data-testid="auth">{String(isAuthenticated)}</span>
      <span data-testid="loading">{String(authLoading)}</span>
      <span data-testid="supa">{String(hasSupabaseAuth)}</span>
      {authError && <p role="alert">{authError}</p>}
      <button type="button" onClick={() => void signInWithPassword("a@b.co", "secret123")}>
        Email sign in
      </button>
      <button type="button" onClick={() => void signUpWithPassword("a@b.co", "secret123", "Maya")}>
        Email sign up
      </button>
      <button type="button" onClick={() => signOut()}>
        Sign out
      </button>
    </div>
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  mockConfig.supabaseUrl = "";
  mockConfig.supabaseAnonKey = "";
  mockConfig.fixtureMode = false;
  vi.clearAllMocks();
  mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
  mockOnAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: vi.fn() } },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("drops expired JWT from sessionStorage on mount in local token mode", () => {
  window.sessionStorage.setItem(
    "nook.auth.token",
    makeJwt({ sub: "u1", exp: Math.floor(Date.now() / 1000) - 60 })
  );
  render(<AuthProvider><Probe /></AuthProvider>);
  expect(screen.getByTestId("auth").textContent).toBe("false");
  expect(window.sessionStorage.getItem("nook.auth.token")).toBeNull();
});

it("fails closed for 3-part JWT missing exp, non-finite exp, or malformed payload", () => {
  for (const token of [
    makeJwt({ sub: "u1" }),
    makeJwt({ sub: "u1", exp: "not-a-number" }),
    makeJwt({ sub: "u1", exp: null }),
    "bad.jwt.payload",
  ]) {
    window.sessionStorage.setItem("nook.auth.token", token);
    render(<AuthProvider><Probe /></AuthProvider>);
    expect(screen.getByTestId("auth").textContent).toBe("false");
    expect(window.sessionStorage.getItem("nook.auth.token")).toBeNull();
    cleanup();
  }
});

it("keeps opaque non-JWT tokens for server-side validation", () => {
  window.sessionStorage.setItem("nook.auth.token", "opaque-local-token");
  render(<AuthProvider><Probe /></AuthProvider>);
  expect(screen.getByTestId("auth").textContent).toBe("true");
  expect(window.sessionStorage.getItem("nook.auth.token")).toBe("opaque-local-token");
});

it("supports Supabase email/password sign-in and sign-out", async () => {
  mockConfig.supabaseUrl = "https://demo.supabase.co";
  mockConfig.supabaseAnonKey = "anon-key";
  mockSignInWithPassword.mockResolvedValue({
    data: { session: { access_token: "supa-token-1", user: { id: "user-uuid-1" } } },
    error: null,
  });

  render(<AuthProvider><Probe /></AuthProvider>);
  expect(screen.getByTestId("supa").textContent).toBe("true");

  fireEvent.click(screen.getByRole("button", { name: "Email sign in" }));
  await waitFor(() => expect(screen.getByTestId("auth").textContent).toBe("true"));
  expect(mockSignInWithPassword).toHaveBeenCalledWith({ email: "a@b.co", password: "secret123" });

  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(screen.getByTestId("auth").textContent).toBe("false"));
  expect(mockSignOut).toHaveBeenCalledTimes(1);
});

it("surfaces Supabase authError when email/password sign-in fails", async () => {
  mockConfig.supabaseUrl = "https://demo.supabase.co";
  mockConfig.supabaseAnonKey = "anon-key";
  mockSignInWithPassword.mockResolvedValue({
    data: { session: null },
    error: { message: "Invalid login credentials" },
  });

  render(<AuthProvider><Probe /></AuthProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Email sign in" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Invalid login credentials");
  expect(screen.getByTestId("auth").textContent).toBe("false");
});

it("keeps authLoading true while restoring a stored Supabase session", async () => {
  mockConfig.supabaseUrl = "https://demo.supabase.co";
  mockConfig.supabaseAnonKey = "anon-key";
  window.localStorage.setItem("sb-demo-auth-token", "{}");
  let resolveSession!: (value: unknown) => void;
  mockGetSession.mockImplementationOnce(
    () => new Promise((resolve) => { resolveSession = resolve; })
  );

  render(<AuthProvider><Probe /></AuthProvider>);
  expect(screen.getByTestId("loading").textContent).toBe("true");
  expect(screen.getByTestId("auth").textContent).toBe("false");

  resolveSession({
    data: { session: { access_token: "restored-token", user: { id: "u-restored" } } },
    error: null,
  });
  await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
  expect(screen.getByTestId("auth").textContent).toBe("true");
  window.localStorage.removeItem("sb-demo-auth-token");
});
