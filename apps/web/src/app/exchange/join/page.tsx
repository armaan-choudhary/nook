"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { formatBudget } from "@/components/exchangeHelpers";
import { ProfileBar } from "@/components/ProfileBar";
import type { ExchangePreviewResponse } from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";

const PENDING_JOIN_STORAGE_KEY = "nook_pending_exchange_join";

function readTokenFromHash(): string | null {
  if (typeof window === "undefined") return null;
  const rawHash = window.location.hash.replace(/^#/, "");
  if (!rawHash) return null;
  const params = new URLSearchParams(rawHash);
  const token = params.get("token")?.trim();
  return token && token.length > 0 ? token : null;
}

function readPendingJoinToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_JOIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; expires?: number };
    if (typeof parsed.expires !== "number" || parsed.expires <= Date.now()) {
      window.sessionStorage.removeItem(PENDING_JOIN_STORAGE_KEY);
      return null;
    }
    return typeof parsed.token === "string" && parsed.token.trim().length > 0
      ? parsed.token.trim()
      : null;
  } catch {
    return null;
  }
}

export default function JoinExchangePage() {
  const router = useRouter();
  const { client } = useApi();
  const {
    isAuthenticated,
    isFixtureMode,
    hasAuthIssuer,
    authError,
    devAccounts,
    signIn,
  } = useAuth();
  const messages = getMessages();

  const captured = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [tokenChecked, setTokenChecked] = useState(false);

  const [preview, setPreview] = useState<ExchangePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [selectedDevAccount, setSelectedDevAccount] = useState<string>(
    devAccounts[0]?.userId ?? ""
  );
  const [displayName, setDisplayName] = useState("");
  const displayNameDirtyRef = useRef(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedDevAccount && devAccounts[0]?.userId) {
      setSelectedDevAccount(devAccounts[0].userId);
    }
  }, [devAccounts, selectedDevAccount]);

  useEffect(() => {
    const syncToken = () => {
      const hashToken = readTokenFromHash();
      if (hashToken) window.history.replaceState(window.history.state, "", window.location.pathname);
      const resolvedToken = hashToken ?? captured.current ?? readPendingJoinToken();
      captured.current = resolvedToken;
      setPreview(null);
      setPreviewError(null);
      setJoinError(null);
      setToken(resolvedToken);
      setTokenChecked(true);
    };
    syncToken();
    window.addEventListener("hashchange", syncToken);
    return () => window.removeEventListener("hashchange", syncToken);
  }, []);

  useEffect(() => {
    if (!tokenChecked || !token || typeof window === "undefined") return;
    if (!isAuthenticated) {
      try {
        window.sessionStorage.setItem(
          PENDING_JOIN_STORAGE_KEY,
          JSON.stringify({ token, expires: Date.now() + 10 * 60_000 })
        );
      } catch {
        // Ignore storage errors in restricted environments.
      }
    }
  }, [isAuthenticated, token, tokenChecked]);

  const loadPreview = useCallback(
    async (inviteToken: string) => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const res = await client.previewExchange(inviteToken);
        setPreview(res);
      } catch (err) {
        if (err instanceof ApiError) {
          setPreviewError(messages.errors[err.code]);
        } else {
          setPreviewError(messages.errors.TEMPORARILY_UNAVAILABLE);
        }
      } finally {
        setPreviewLoading(false);
      }
    },
    [client, messages]
  );

  useEffect(() => {
    if (!tokenChecked || !token) return;
    void loadPreview(token);
  }, [loadPreview, token, tokenChecked]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void (async () => {
      try {
        const me = await client.getMe();
        if (!cancelled && !displayNameDirtyRef.current) {
          setDisplayName(me.displayName);
        }
      } catch {
        // Display name input remains editable even if profile fetch fails.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, isAuthenticated]);

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !preview?.canJoin) return;
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setJoinError(messages.errors.INVALID_INPUT);
      return;
    }

    setJoining(true);
    setJoinError(null);
    try {
      const joined = await client.joinExchange({
        token,
        displayName: trimmedName,
        idempotencyKey: createIdempotencyKey(),
      });
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(PENDING_JOIN_STORAGE_KEY);
      }
      router.push(`/exchanges/${encodeURIComponent(joined.id)}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setJoinError(messages.errors[err.code]);
      } else {
        setJoinError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setJoining(false);
    }
  };

  const formattedRevealDate = preview
    ? new Date(preview.revealAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";

  return (
    <div className="nook-page-shell">
      <ProfileBar />

      <main style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        {!tokenChecked || previewLoading ? (
          <section className="nook-card">
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              {messages.app.loading}
            </p>
          </section>
        ) : !token ? (
          <section className="nook-card" role="alert">
            <h1 style={{ fontFamily: "var(--font-display)", marginTop: 0, fontSize: "24px" }}>
              {messages.wish.invalidLinkTitle}
            </h1>
            <p style={{ color: "var(--text-secondary)" }}>{messages.wish.invalidLinkBody}</p>
            <Link href="/" className="nook-btn">
              {messages.wish.goHome}
            </Link>
          </section>
        ) : previewError || !preview ? (
          <section className="nook-card nook-alert-error" role="alert">
            <h1 style={{ fontFamily: "var(--font-display)", marginTop: 0, fontSize: "24px" }}>
              {messages.wish.invalidLinkTitle}
            </h1>
            <p style={{ color: "var(--text-secondary)" }}>
              {previewError ?? messages.wish.invalidLinkBody}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              <button
                type="button"
                className="nook-btn"
                onClick={() => void loadPreview(token)}
              >
                {messages.app.retry}
              </button>
              <Link href="/" className="nook-btn">
                {messages.wish.goHome}
              </Link>
            </div>
          </section>
        ) : (
          <section className="nook-card" style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <h1 style={{ fontFamily: "var(--font-display)", margin: 0, fontSize: "26px" }}>
              {formatMessage(messages.exchange.previewTitle, { name: preview.name })}
            </h1>

            <dl
              style={{
                margin: 0,
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(12rem, 1fr))",
                gap: "14px",
              }}
            >
              <div>
                <dt style={{ color: "var(--text-muted)", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {messages.exchange.budgetLabel}
                </dt>
                <dd className="tabular-nums" style={{ margin: "4px 0 0", fontWeight: 600 }}>
                  {formatBudget(preview.budgetMinor, preview.currency)}
                </dd>
              </div>
              {preview.challenge && <div style={{ overflowWrap: "anywhere" }}>
                <dt>Gift challenge</dt>
                <dd style={{ margin: 0 }}>{preview.challenge}</dd>
              </div>}
              <div>
                <dt style={{ color: "var(--text-muted)", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {messages.exchange.revealAtLabel}
                </dt>
                <dd className="tabular-nums" style={{ margin: "4px 0 0", fontWeight: 600 }}>
                  {formattedRevealDate}
                </dd>
              </div>
            </dl>

            {!preview.canJoin ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div className="nook-alert" role="status">
                  {messages.exchange.joinClosed}
                </div>
                <div>
                  <Link href="/" className="nook-btn">
                    {messages.wish.goHome}
                  </Link>
                </div>
              </div>
            ) : !isAuthenticated ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div
                className="nook-alert"
                style={{ display: "flex", flexDirection: "column", gap: "12px" }}
              >
                {authError && (
                  <p className="nook-alert nook-alert-error" role="alert" style={{ margin: 0 }}>
                    {authError}
                  </p>
                )}
                <p style={{ margin: 0 }}>{messages.exchange.signInToJoin}</p>

                {isFixtureMode && devAccounts.length > 0 ? (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "flex-end",
                      gap: "10px",
                    }}
                  >
                    <label className="nook-label" style={{ minWidth: "14rem", flex: "1 1 14rem" }}>
                      <span>{messages.auth.devAccountLabel}</span>
                      <select
                        className="nook-select"
                        value={selectedDevAccount}
                        onChange={(e) => setSelectedDevAccount(e.target.value)}
                      >
                        {devAccounts.map((acc) => (
                          <option key={acc.userId} value={acc.userId}>
                            {acc.displayName}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="nook-btn nook-btn-primary"
                      onClick={() => void signIn(selectedDevAccount)}
                    >
                      {messages.auth.signInAction}
                    </button>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      className="nook-btn nook-btn-primary"
                      onClick={() => hasAuthIssuer ? void signIn() : router.push("/auth?return=join")}
                    >
                      {messages.auth.signInAction}
                    </button>
                  </div>
                )}
              </div>
              <div>
                <Link href="/" className="nook-btn">
                  {messages.wish.goHome}
                </Link>
              </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleJoin(e)}
                style={{ display: "flex", flexDirection: "column", gap: "16px" }}
              >
                {joinError && (
                  <div className="nook-alert nook-alert-error" role="alert">
                    {joinError}
                  </div>
                )}

                <label className="nook-label">
                  <span>{messages.exchange.joinDisplayNameLabel}</span>
                  <input
                    type="text"
                    className="nook-input"
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      displayNameDirtyRef.current = true;
                    }}
                    required
                    disabled={joining}
                  />
                </label>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <button
                    type="submit"
                    className="nook-btn nook-btn-primary"
                    disabled={joining}
                  >
                    {joining ? messages.app.saving : messages.exchange.joinAction}
                  </button>
                  <Link href="/" className="nook-btn">
                    {messages.wish.goHome}
                  </Link>
                </div>
              </form>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
