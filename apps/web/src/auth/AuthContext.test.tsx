import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthProvider, useAuth } from "./AuthContext";

vi.mock("@/config/env", () => ({
  loadRuntimeConfig: () => ({
    apiOrigin: "https://api.example.com",
    authIssuer: "https://auth.example.com",
    authClientId: "client-123",
    appSyncUrl: "",
    artBaseUrl: "/art",
    fixtureMode: false,
  }),
}));

function makeJwt(payload: Record<string, unknown>): string {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64({ alg: "RS256" })}.${b64(payload)}.sig`;
}

function Probe() {
  const { isAuthenticated, authError, signIn } = useAuth();
  return (
    <div>
      <span data-testid="auth">{String(isAuthenticated)}</span>
      {authError && <p role="alert">{authError}</p>}
      <button type="button" onClick={() => void signIn()}>Sign in</button>
    </div>
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("drops expired JWT from sessionStorage on mount", () => {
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

it("surfaces authError when /oauth2/token returns non-ok", async () => {
  window.sessionStorage.setItem("nook.pkce.state", "s1");
  window.sessionStorage.setItem("nook.pkce.verifier", "v1");
  window.history.replaceState({}, "", "/auth?code=abc&state=s1");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("bad", { status: 400 })));

  render(<AuthProvider><Probe /></AuthProvider>);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByTestId("auth").textContent).toBe("false");
});

it("handles trailing slash on /exchanges/<id>/ when starting PKCE sign-in", async () => {
  const id = "a".repeat(32);
  window.history.replaceState({}, "", `/exchanges/${id}/`);
  const assignSpy = vi.fn();
  const originalLocation = window.location;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, pathname: `/exchanges/${id}/`, origin: "http://localhost:3000", search: "", assign: assignSpy },
  });
  try {
    render(<AuthProvider><Probe /></AuthProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(assignSpy).toHaveBeenCalledTimes(1));
    expect(window.sessionStorage.getItem("nook.pkce.returnHub")).toBe(`/exchanges/${id}`);
    expect(String(assignSpy.mock.calls[0]?.[0])).toContain("client_id=client-123");
    expect(String(assignSpy.mock.calls[0]?.[0])).toContain("redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fauth");
  } finally {
    Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  }
});
