"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DEFAULT_SCENE_MANIFEST } from "@/art/manifest";
import { useApi } from "@/api/ApiProvider";
import { useAuth } from "@/auth/AuthContext";
import { PixelDivider, PixelIcon } from "@/components/PixelUI";
import { TreeScene } from "@/components/TreeScene";
import { getMessages } from "@/i18n/messages";
import "./AuthPage.css";

type AuthMode = "signin" | "signup";

function getPasswordStrength(value: string): { label: string; width: string; color: string } {
  if (!value) return { label: "8+ characters", width: "0%", color: "transparent" };
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d|[^A-Za-z0-9]/.test(value)) score += 1;
  if (score <= 1) return { label: "Weak", width: "28%", color: "#dd3752" };
  if (score === 2) return { label: "Fair", width: "56%", color: "#ffc04c" };
  if (score === 3) return { label: "Good", width: "80%", color: "#8ad6b4" };
  return { label: "Strong", width: "100%", color: "#58c996" };
}

function resolveReturnPath(raw: string | null): string {
  if (raw === "join") return "/exchange/join";
  if (raw && /^\/exchanges\/[0-9a-f]{32}$/.test(raw)) return raw;
  return "/";
}

function AuthPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { client } = useApi();
  const {
    isAuthenticated,
    isFixtureMode,
    hasSupabaseAuth,
    authError,
    clearAuthError,
    devAccounts,
    signIn,
    signInWithPassword,
    signUpWithPassword,
  } = useAuth();
  const messages = getMessages();

  const afterSignIn = resolveReturnPath(searchParams.get("return"));
  const initialMode: AuthMode =
    searchParams.get("mode") === "signup" ? "signup" : "signin";
  const [mode, setMode] = useState<AuthMode>(initialMode);

  const [selectedAccount, setSelectedAccount] = useState<string>(
    devAccounts[0]?.userId ?? ""
  );
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [bearerToken, setBearerToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const pendingDisplayNameRef = useRef<string>("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(searchParams.get("mode") === "signup" ? "signup" : "signin");
    setError(null);
  }, [searchParams]);

  useEffect(() => {
    if (!selectedAccount && devAccounts[0]?.userId) {
      setSelectedAccount(devAccounts[0].userId);
    }
  }, [devAccounts, selectedAccount]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (pendingDisplayNameRef.current) {
      const name = pendingDisplayNameRef.current;
      pendingDisplayNameRef.current = "";
      void (async () => {
        try {
          const profile = await client.getMe();
          await client.patchMe({
            displayName: name,
            expectedVersion: profile.version,
          });
        } catch {
          // Display name can be updated later from inside the app.
        } finally {
          router.replace(afterSignIn);
        }
      })();
      return;
    }
    router.replace(afterSignIn);
  }, [afterSignIn, client, isAuthenticated, router]);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfoMessage(null);
    const params = new URLSearchParams();
    if (next === "signup") params.set("mode", "signup");
    const ret = searchParams.get("return");
    if (ret) params.set("return", ret);
    const qs = params.toString();
    router.replace(qs ? `/auth?${qs}` : "/auth", {
      scroll: false,
    });
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next: AuthMode = mode === "signin" ? "signup" : "signin";
      switchMode(next);
      document.getElementById(`auth-tab-${next}`)?.focus();
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfoMessage(null);
    clearAuthError();

    if (hasSupabaseAuth && !isFixtureMode) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError("Enter a valid email address.");
        return;
      }
      if (password.length < (mode === "signup" ? 8 : 1)) {
        setError(
          mode === "signup"
            ? "Use at least 8 characters for your password."
            : "Enter your password."
        );
        return;
      }
      setSubmitting(true);
      try {
        if (mode === "signup") {
          const trimmedName = displayName.trim();
          const result = await signUpWithPassword(email, password, trimmedName);
          if (!result.ok) {
            setError(result.error ?? "Could not create account.");
            return;
          }
          if (result.needsConfirmation) {
            setInfoMessage(
              "Account created. Check your email to confirm your address before signing in."
            );
            return;
          }
          if (trimmedName) {
            pendingDisplayNameRef.current = trimmedName;
          }
          return;
        }
        const result = await signInWithPassword(email, password);
        if (!result.ok) {
          setError(result.error ?? "Invalid email or password.");
          return;
        }
        router.replace(afterSignIn);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!isFixtureMode && !hasSupabaseAuth) {
      const trimmed = bearerToken.trim();
      if (!trimmed) {
        setError("Enter your access token to continue.");
        return;
      }
      setSubmitting(true);
      try {
        await signIn(trimmed);
        router.replace(afterSignIn);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === "signup") {
      if (!displayName.trim()) {
        setError("Enter a display name for your tree.");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError("Enter a valid email address.");
        return;
      }
      if (password.length < 8) {
        setError("Use at least 8 characters for your password.");
        return;
      }
    }

    setSubmitting(true);
    try {
      await signIn(selectedAccount || devAccounts[0]?.userId);
      router.replace(afterSignIn);
    } finally {
      setSubmitting(false);
    }
  };

  const heading =
    mode === "signup" ? "Create your account" : "Welcome back";
  const subtitle =
    mode === "signup"
      ? "Grow a winter tree for friends to decorate with sealed wishes."
      : "Sign in to check your tree, wishes, and Secret Santa exchanges.";

  return (
    <div className="nook-auth-page">
      <div className="nook-welcome-backdrop" aria-hidden="true" inert>
        <TreeScene
          manifest={DEFAULT_SCENE_MANIFEST}
          treeStyleId="spruce"
          ornaments={[]}
          gifts={[]}
          isGuestView={true}
          snowEnabled={true}
          sky="Dusk"
          lightsEnabled={true}
          emptyPrompt={null}
          onSelectOrnament={() => {}}
        />
      </div>
      <div className="nook-welcome-scrim" aria-hidden="true" />

      <header className="nook-auth-topbar">
        <Link href="/" className="nook-auth-topbar__brand">
          <span>{messages.app.name}</span>
          <PixelIcon name="sparkle" className="nook-hud__brand-sparkle" />
        </Link>
        <Link href="/" className="nook-auth-back">
          <PixelIcon name="back" />
          <span>Back to home</span>
        </Link>
      </header>

      <main className="nook-auth-card" aria-labelledby="auth-heading">
        <div className="nook-auth-head">
          <h1 id="auth-heading" className="nook-auth-title">
            {heading}
          </h1>
          <p className="nook-auth-subtitle">{subtitle}</p>
        </div>

        <div className="nook-auth-tabs" role="tablist" aria-label="Account mode">
          <button
            id="auth-tab-signin"
            type="button"
            role="tab"
            className="nook-auth-tab"
            aria-selected={mode === "signin"}
            aria-controls="auth-tabpanel"
            tabIndex={mode === "signin" ? 0 : -1}
            onClick={() => switchMode("signin")}
            onKeyDown={handleTabKeyDown}
          >
            {messages.auth.signInAction}
          </button>
          <button
            id="auth-tab-signup"
            type="button"
            role="tab"
            className="nook-auth-tab"
            aria-selected={mode === "signup"}
            aria-controls="auth-tabpanel"
            tabIndex={mode === "signup" ? 0 : -1}
            onClick={() => switchMode("signup")}
            onKeyDown={handleTabKeyDown}
          >
            Create account
          </button>
        </div>

        <PixelDivider />

        {(error || authError) && (
          <p className="nook-alert nook-alert-error" role="alert" style={{ margin: 0 }}>
            {error ?? authError}
          </p>
        )}

        {infoMessage && (
          <p className="nook-alert" role="status" style={{ margin: 0 }}>
            {infoMessage}
          </p>
        )}

        <form
          id="auth-tabpanel"
          role="tabpanel"
          aria-labelledby={`auth-tab-${mode}`}
          className="nook-auth-form"
          onSubmit={handleSubmit}
          noValidate
        >
          {hasSupabaseAuth && !isFixtureMode && (
            <>
              {mode === "signup" && (
                <div className="nook-auth-field">
                  <label className="nook-label" htmlFor="auth-name-input">
                    {messages.auth.displayNameLabel}
                  </label>
                  <input
                    id="auth-name-input"
                    type="text"
                    className="nook-input"
                    placeholder="e.g. Maya"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={40}
                    autoComplete="name"
                  />
                </div>
              )}

              <div className="nook-auth-field">
                <label className="nook-label" htmlFor="auth-email-input">
                  Email address
                </label>
                <input
                  id="auth-email-input"
                  type="email"
                  className="nook-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="nook-auth-field">
                <label className="nook-label" htmlFor="auth-password-input">
                  Password
                </label>
                <div className="nook-auth-password-wrap">
                  <input
                    id="auth-password-input"
                    type={showPassword ? "text" : "password"}
                    className="nook-input"
                    placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                  />
                  <button
                    type="button"
                    className="nook-auth-toggle-pw"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {mode === "signup" && (
                  <div className="nook-auth-strength" aria-live="polite">
                    <div className="nook-auth-strength__bar">
                      <div
                        className="nook-auth-strength__fill"
                        style={{ width: strength.width, background: strength.color }}
                      />
                    </div>
                    <span>{strength.label}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="nook-btn nook-btn-primary"
                disabled={submitting}
              >
                {submitting
                  ? messages.app.loading
                  : mode === "signup"
                    ? "Create account"
                    : messages.auth.signInAction}
              </button>
            </>
          )}

          {!isFixtureMode && !hasSupabaseAuth && (
            <>
              <div className="nook-auth-field">
                <label className="nook-label" htmlFor="auth-bearer-input">
                  Access token
                </label>
                <input
                  id="auth-bearer-input"
                  type="password"
                  className="nook-input"
                  value={bearerToken}
                  onChange={(e) => setBearerToken(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
              <button
                type="submit"
                className="nook-btn nook-btn-primary"
                disabled={submitting}
              >
                {submitting ? messages.app.loading : messages.auth.signInAction}
              </button>
            </>
          )}

          {isFixtureMode && mode === "signin" && (
            <>
              <div className="nook-auth-field">
                <label className="nook-label" htmlFor="auth-dev-select">
                  {messages.auth.devAccountLabel}
                </label>
                <select
                  id="auth-dev-select"
                  className="nook-select"
                  value={selectedAccount}
                  onChange={(e) => setSelectedAccount(e.target.value)}
                >
                  {devAccounts.map((acc) => (
                    <option key={acc.userId} value={acc.userId}>
                      {acc.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <p className="nook-auth-note">
                Local preview mode keeps your session inside this browser only — no real password required.
              </p>
              <button
                type="submit"
                className="nook-btn nook-btn-primary"
                disabled={submitting}
              >
                {submitting ? messages.app.loading : messages.auth.signInAction}
              </button>
            </>
          )}

          {isFixtureMode && mode === "signup" && (
            <>
              <div className="nook-auth-field">
                <label className="nook-label" htmlFor="auth-name-input">
                  {messages.auth.displayNameLabel}
                </label>
                <input
                  id="auth-name-input"
                  type="text"
                  className="nook-input"
                  placeholder="e.g. Maya"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={40}
                  autoComplete="name"
                />
              </div>

              <div className="nook-auth-field">
                <label className="nook-label" htmlFor="auth-email-input">
                  Email address
                </label>
                <input
                  id="auth-email-input"
                  type="email"
                  className="nook-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>

              <div className="nook-auth-field">
                <label className="nook-label" htmlFor="auth-password-input">
                  Password
                </label>
                <div className="nook-auth-password-wrap">
                  <input
                    id="auth-password-input"
                    type={showPassword ? "text" : "password"}
                    className="nook-input"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="nook-auth-toggle-pw"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <div className="nook-auth-strength" aria-live="polite">
                  <div className="nook-auth-strength__bar">
                    <div
                      className="nook-auth-strength__fill"
                      style={{ width: strength.width, background: strength.color }}
                    />
                  </div>
                  <span>{strength.label}</span>
                </div>
              </div>

              <div className="nook-auth-field">
                <label className="nook-label" htmlFor="auth-starter-select">
                  Preview profile
                </label>
                <select
                  id="auth-starter-select"
                  className="nook-select"
                  value={selectedAccount}
                  onChange={(e) => setSelectedAccount(e.target.value)}
                >
                  {devAccounts.map((acc) => (
                    <option key={acc.userId} value={acc.userId}>
                      {acc.displayName}
                    </option>
                  ))}
                </select>
              </div>

              <p className="nook-auth-note">
                Local preview validates this form in your browser and signs into the selected preview profile without sending passwords to a server.
              </p>

              <button
                type="submit"
                className="nook-btn nook-btn-primary"
                disabled={submitting}
              >
                {submitting ? messages.app.loading : "Create account"}
              </button>
            </>
          )}
        </form>

        <p className="nook-auth-switch-hint">
          {mode === "signup" ? "Already have an account? " : "New to Nook? "}
          <button
            type="button"
            className="nook-auth-switch-link"
            onClick={() => switchMode(mode === "signup" ? "signin" : "signup")}
          >
            {mode === "signup" ? messages.auth.signInAction : "Create account"}
          </button>
        </p>
      </main>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="nook-auth-page">
          <div className="nook-auth-card" role="status">
            <p className="nook-auth-subtitle">Loading…</p>
          </div>
        </div>
      }
    >
      <AuthPageInner />
    </Suspense>
  );
}
