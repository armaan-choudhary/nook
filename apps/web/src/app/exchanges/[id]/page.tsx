"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ExchangeMailbox } from "@/components/ExchangeMailbox";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { AssignmentCard } from "@/components/AssignmentCard";
import { ExchangeDrawControls } from "@/components/ExchangeDrawControls";
import { ExchangeLifecycleActions } from "@/components/ExchangeLifecycleActions";
import { formatBudget, getExchangePhaseLabel, pairKey, toJoinInviteUrl } from "@/components/exchangeHelpers";
import { PixelIcon } from "@/components/PixelUI";
import { ProfileBar } from "@/components/ProfileBar";
import type {
  ExchangeDetail,
  ExchangeRulesResponse,
  ExclusionPair,
  WishlistResponse,
} from "@/contracts/api";
import { getMessages } from "@/i18n/messages";
import { usePollingRefresh } from "@/sync/usePollingRefresh";

function getPhasePillClass(phase: ExchangeDetail["phase"]): string {
  switch (phase) {
    case "drawn":
      return "nook-pill nook-pill--matched";
    case "paused":
      return "nook-pill nook-pill--danger";
    case "revealed":
      return "nook-pill nook-pill--revealed";
    default:
      return "nook-pill nook-pill--open";
  }
}

export default function ExchangeHubPage() {
  const params = useParams<{ id: string }>();
  const [pathId, setPathId] = useState("");
  useEffect(() => {
    const match = window.location.pathname.match(/^\/exchanges\/([a-f0-9]{32})\/?$/);
    setPathId(match?.[1] ?? "");
  }, [params?.id]);
  const exchangeId = params?.id === "shell" ? pathId : params?.id ?? "";

  const { sessionVersion, userId } = useAuth();
  return <ExchangeHub key={JSON.stringify([sessionVersion, userId, exchangeId])} exchangeId={exchangeId} />;
}

function ExchangeHub({ exchangeId }: { exchangeId: string }) {
  const router = useRouter();
  const { client, bootstrap } = useApi();
  const {
    isAuthenticated,
    isFixtureMode,
    authError,
    devAccounts,
    signIn,
  } = useAuth();
  const messages = getMessages();

  const [selectedDevAccount, setSelectedDevAccount] = useState<string>(
    devAccounts[0]?.userId ?? ""
  );

  const [exchange, setExchange] = useState<ExchangeDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [wishlist, setWishlist] = useState<WishlistResponse | null>(null);
  const [ideas, setIdeas] = useState("");
  const [dislikes, setDislikes] = useState("");
  const [city, setCity] = useState("");
  const [savingWishlist, setSavingWishlist] = useState(false);
  const [wishlistError, setWishlistError] = useState<string | null>(null);
  const [wishlistSaved, setWishlistSaved] = useState(false);

  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [rules, setRules] = useState<ExchangeRulesResponse | null>(null);
  const [draftExclusions, setDraftExclusions] = useState<ExclusionPair[]>([]);
  const [pairA, setPairA] = useState("");
  const [pairB, setPairB] = useState("");
  const [savingRules, setSavingRules] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [rulesSaved, setRulesSaved] = useState(false);

  useEffect(() => {
    if (!selectedDevAccount && devAccounts[0]?.userId) {
      setSelectedDevAccount(devAccounts[0].userId);
    }
  }, [devAccounts, selectedDevAccount]);

  const exchangeDataRequest = useRef(0);
  const wishlistVersion = useRef<number | null>(null);
  const rulesVersion = useRef<number | null>(null);
  const loadExchangeData = useCallback(async () => {
    if (!isAuthenticated || !exchangeId) return;
    const request = ++exchangeDataRequest.current;
    setLoading(true);
    setLoadError(null);
    try {
      const [detail, wl] = await Promise.all([
        client.getExchange(exchangeId),
        client.getWishlist(exchangeId),
      ]);
      if (request !== exchangeDataRequest.current) return;
      setExchange(detail);
      setWishlist(wl);
      if (wishlistVersion.current !== wl.version) {
        wishlistVersion.current = wl.version;
        setIdeas(wl.ideas);
        setDislikes(wl.dislikes);
        setCity(wl.city);
      }

      if (detail.role === "host" && detail.phase === "open") {
        const fetchedRules = await client.getExchangeRules(exchangeId);
        if (request !== exchangeDataRequest.current) return;
        setRules(fetchedRules);
        if (rulesVersion.current !== fetchedRules.version) {
          rulesVersion.current = fetchedRules.version;
          setDraftExclusions(fetchedRules.exclusions);
        }
        const first = detail.roster[0]?.rosterId ?? "";
        const second = detail.roster[1]?.rosterId ?? first;
        setPairA((prev) => prev || first);
        setPairB((prev) => prev || second);
      } else {
        setRules(null);
        setDraftExclusions([]);
      }
    } catch (err) {
      if (request !== exchangeDataRequest.current) return;
      setExchange(null);
      setWishlist(null);
      if (err instanceof ApiError) {
        setLoadError(messages.errors[err.code]);
      } else {
        setLoadError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
      return err instanceof ApiError ? err.retryAfterSeconds ?? 0 : 0;
    } finally {
      if (request === exchangeDataRequest.current) setLoading(false);
    }
  }, [client, exchangeId, isAuthenticated, messages]);

  useEffect(() => {
    void loadExchangeData();
  }, [loadExchangeData]);

  usePollingRefresh(loadExchangeData, {
    intervalSeconds: bootstrap?.limits.refreshSeconds ?? 30,
    enabled: Boolean(isAuthenticated && exchangeId && exchange && exchange.phase !== "ended"),
  });

  const handleSaveWishlist = async (e: FormEvent) => {
    e.preventDefault();
    if (!exchange || !wishlist) return;
    setSavingWishlist(true);
    setWishlistError(null);
    setWishlistSaved(false);
    try {
      const updated = await client.putWishlist(exchange.id, {
        ideas,
        dislikes,
        city,
        expectedVersion: wishlist.version,
      });
      setWishlist(updated);
      wishlistVersion.current = updated.version;
      setIdeas(updated.ideas);
      setDislikes(updated.dislikes);
      setCity(updated.city);
      setWishlistSaved(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          try {
            const latest = await client.getWishlist(exchange.id);
            setWishlist(latest);
            wishlistVersion.current = latest.version;
            setIdeas(latest.ideas);
            setDislikes(latest.dislikes);
            setCity(latest.city);
          } catch {
            // Keep conflict message visible if refresh fails.
          }
        }
        setWishlistError(messages.errors[err.code]);
      } else {
        setWishlistError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setSavingWishlist(false);
    }
  };

  const handleIssueInvite = async () => {
    if (!exchange) return;
    setInviteBusy(true);
    setInviteError(null);
    setInviteCopied(false);
    try {
      const res = await client.issueExchangeLink(exchange.id, {
        expectedVersion: exchange.version,
        idempotencyKey: createIdempotencyKey(),
      });
      setInviteUrl(toJoinInviteUrl(res.shareUrl));
      if (rulesVersion.current === exchange.version) rulesVersion.current = res.version;
      setRules(prev => prev?.version === exchange.version ? { ...prev, version: res.version } : prev);
      setExchange((prev) =>
        prev ? { ...prev, shareActive: true, version: res.version } : prev
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          void loadExchangeData();
        }
        setInviteError(messages.errors[err.code]);
      } else {
        setInviteError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRevokeInvite = async () => {
    if (!exchange) return;
    setInviteBusy(true);
    setInviteError(null);
    setInviteCopied(false);
    try {
      const res = await client.revokeExchangeLink(exchange.id, {
        expectedVersion: exchange.version,
        idempotencyKey: createIdempotencyKey(),
      });
      setInviteUrl(null);
      if (rulesVersion.current === exchange.version) rulesVersion.current = res.version;
      setRules(prev => prev?.version === exchange.version ? { ...prev, version: res.version } : prev);
      setExchange((prev) =>
        prev ? { ...prev, shareActive: res.shareActive, version: res.version } : prev
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          void loadExchangeData();
        }
        setInviteError(messages.errors[err.code]);
      } else {
        setInviteError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setInviteBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!inviteUrl || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopied(true);
    } catch {
      setInviteError(messages.errors.TEMPORARILY_UNAVAILABLE);
    }
  };

  const handleAddExclusion = () => {
    if (!pairA || !pairB || pairA === pairB) return;
    const key = pairKey(pairA, pairB);
    if (draftExclusions.some((p) => pairKey(p.aRosterId, p.bRosterId) === key)) {
      return;
    }
    setDraftExclusions((prev) => [...prev, { aRosterId: pairA, bRosterId: pairB }]);
    setRulesSaved(false);
  };

  const handleRemoveExclusion = (aRosterId: string, bRosterId: string) => {
    const key = pairKey(aRosterId, bRosterId);
    setDraftExclusions((prev) =>
      prev.filter((p) => pairKey(p.aRosterId, p.bRosterId) !== key)
    );
    setRulesSaved(false);
  };

  const handleSaveRules = async () => {
    if (!exchange || !rules) return;
    setSavingRules(true);
    setRulesError(null);
    setRulesSaved(false);
    try {
      const updated = await client.putExchangeRules(exchange.id, {
        exclusions: draftExclusions,
        expectedVersion: rules.version,
      });
      setRules(updated);
      rulesVersion.current = updated.version;
      setExchange(prev => prev?.version === rules.version ? { ...prev, version: updated.version } : prev);
      setDraftExclusions(updated.exclusions);
      setRulesSaved(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          try {
            const latest = await client.getExchangeRules(exchange.id);
            setRules(latest);
            rulesVersion.current = latest.version;
            setDraftExclusions(latest.exclusions);
          } catch {
            // Keep conflict message visible if refresh fails.
          }
        }
        setRulesError(messages.errors[err.code]);
      } else {
        setRulesError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setSavingRules(false);
    }
  };

  const memberNameById = new Map(
    exchange?.roster.map((m) => [m.rosterId, m.displayName]) ?? []
  );

  const canEditWishlist = Boolean(
    exchange &&
      exchange.phase !== "ended" &&
      exchange.allowedActions.includes("editWishlist")
  );
  const isOpenHost = Boolean(
    exchange && exchange.role === "host" && exchange.phase === "open"
  );

  return (
    <div className="nook-page-shell">
      <ProfileBar />

      <main style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        <div>
          <Link href="/" className="nook-btn nook-btn-sky">
            <PixelIcon name="back" />
            <span>{messages.wish.goHome}</span>
          </Link>
        </div>

        {!isAuthenticated ? (
          <section
            className="nook-card"
            style={{ display: "flex", flexDirection: "column", gap: "16px" }}
          >
            <h1 style={{ fontFamily: "var(--font-display)", margin: 0, fontSize: "26px" }}>
              {messages.auth.signInTitle}
            </h1>
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              {messages.auth.signInSubtitle}
            </p>
            {isFixtureMode && devAccounts.length > 0 ? (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                  gap: "12px",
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
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {authError && (
                  <p className="nook-alert nook-alert-error" role="alert" style={{ margin: 0 }}>
                    {authError}
                  </p>
                )}
                <div>
                  <button
                    type="button"
                    className="nook-btn nook-btn-primary"
                    onClick={() => router.push(`/auth?return=${encodeURIComponent(exchangeId ? `/exchanges/${exchangeId}` : "")}`)}
                  >
                    {messages.auth.signInAction}
                  </button>
                </div>
              </div>
            )}
          </section>
        ) : loading && !exchange ? (
          <section className="nook-card">
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              {messages.app.loading}
            </p>
          </section>
        ) : loadError || !exchange ? (
          <section className="nook-card nook-alert-error" role="alert">
            <p style={{ marginTop: 0 }}>
              {loadError ?? messages.errors.RESOURCE_UNAVAILABLE}
            </p>
            <button
              type="button"
              className="nook-btn"
              onClick={() => void loadExchangeData()}
            >
              {messages.app.retry}
            </button>
          </section>
        ) : (
          <>
            <section
              className="nook-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "14px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <h1 style={{ fontFamily: "var(--font-display)", margin: 0, fontSize: "26px" }}>
                  {exchange.name}
                </h1>
                <span className={getPhasePillClass(exchange.phase)}>
                  {getExchangePhaseLabel(exchange.phase)}
                </span>
              </div>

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
                    {formatBudget(exchange.budgetMinor, exchange.currency)}
                  </dd>
                </div>
              {exchange.challenge && <div style={{ overflowWrap: "anywhere" }}>
                <dt>Gift challenge</dt>
                <dd style={{ margin: 0 }}>{exchange.challenge}</dd>
              </div>}
                <div>
                  <dt style={{ color: "var(--text-muted)", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                    {messages.exchange.revealAtLabel}
                  </dt>
                  <dd className="tabular-nums" style={{ margin: "4px 0 0", fontWeight: 600 }}>
                    {new Date(exchange.revealAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </dd>
                </div>
              </dl>
            </section>

            {exchange.phase === "drawn" && <ExchangeMailbox key={`mailbox-${exchange.id}`} id={exchange.id} />}
            <AssignmentCard
              key={`assignment-${exchange.id}`}
              exchange={exchange}
              onUpdated={loadExchangeData}
            />

            <ExchangeDrawControls
              exchange={exchange}
              onDrawn={() => void loadExchangeData()}
            />

            <section className="nook-card" aria-labelledby="wishlist-heading">
              <h2
                id="wishlist-heading"
                style={{ fontFamily: "var(--font-display)", marginTop: 0, fontSize: "20px" }}
              >
                {messages.exchange.wishlistHeading}
              </h2>

              {wishlistError && (
                <div
                  className="nook-alert nook-alert-error"
                  role="alert"
                  style={{ marginBottom: "14px" }}
                >
                  {wishlistError}
                </div>
              )}

              {wishlistSaved && (
                <div
                  className="nook-alert nook-alert-pine"
                  role="status"
                  style={{ marginBottom: "14px" }}
                >
                  Wishlist saved
                </div>
              )}

              <form
                onSubmit={(e) => void handleSaveWishlist(e)}
                style={{ display: "flex", flexDirection: "column", gap: "16px" }}
              >
                <label className="nook-label">
                  <span>{messages.exchange.ideasLabel}</span>
                  <textarea
                    className="nook-textarea"
                    rows={3}
                    value={ideas}
                    onChange={(e) => {
                      setIdeas(e.target.value);
                      setWishlistSaved(false);
                    }}
                    disabled={!canEditWishlist || savingWishlist}
                  />
                </label>

                <label className="nook-label">
                  <span>{messages.exchange.dislikesLabel}</span>
                  <textarea
                    className="nook-textarea"
                    rows={2}
                    value={dislikes}
                    onChange={(e) => {
                      setDislikes(e.target.value);
                      setWishlistSaved(false);
                    }}
                    disabled={!canEditWishlist || savingWishlist}
                  />
                </label>

                <label className="nook-label">
                  <span>{messages.exchange.cityLabel}</span>
                  <input
                    type="text"
                    className="nook-input"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setWishlistSaved(false);
                    }}
                    disabled={!canEditWishlist || savingWishlist}
                  />
                </label>

                {canEditWishlist && (
                  <div>
                    <button
                      type="submit"
                      className="nook-btn nook-btn-primary"
                      disabled={savingWishlist || !wishlist}
                    >
                      {savingWishlist ? messages.app.saving : messages.exchange.saveWishlist}
                    </button>
                  </div>
                )}
              </form>
            </section>

            <section className="nook-card" aria-labelledby="roster-heading">
              <h2
                id="roster-heading"
                style={{ fontFamily: "var(--font-display)", marginTop: 0, fontSize: "20px" }}
              >
                {messages.exchange.rosterHeading}
              </h2>
              <ul
                style={{
                  listStyle: "none",
                  padding: 0,
                  margin: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                {exchange.roster.map((member) => (
                  <li
                    key={member.rosterId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      padding: "10px 14px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--surface-card)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <span>
                      {member.displayName}
                      {member.isSelf ? (
                        <span style={{ color: "var(--accent-gold)", marginLeft: "6px", fontSize: "12px" }}>
                          (You)
                        </span>
                      ) : null}
                    </span>
                    <span
                      style={{
                        fontSize: "12px",
                        color: "var(--text-muted)",
                        textTransform: "capitalize",
                      }}
                    >
                      {member.role}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {isOpenHost && (
              <>
                <section className="nook-card" aria-labelledby="invite-heading">
                  <h2
                    id="invite-heading"
                    style={{ fontFamily: "var(--font-display)", marginTop: 0, fontSize: "20px" }}
                  >
                    {messages.exchange.inviteHeading}
                  </h2>

                  {inviteError && (
                    <div
                      className="nook-alert nook-alert-error"
                      role="alert"
                      style={{ marginBottom: "14px" }}
                    >
                      {inviteError}
                    </div>
                  )}

                  {!exchange.shareActive && (
                    <p style={{ color: "var(--text-secondary)", marginTop: 0 }}>
                      {messages.share.revokedNotice}
                    </p>
                  )}

                  {inviteUrl && exchange.shareActive && (
                    <div style={{ marginBottom: "14px" }}>
                      <input
                        type="text"
                        readOnly
                        className="nook-input"
                        value={inviteUrl}
                        aria-label={messages.exchange.inviteHeading}
                        onFocus={(e) => e.currentTarget.select()}
                      />
                    </div>
                  )}

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <button
                      type="button"
                      className="nook-btn nook-btn-primary"
                      disabled={inviteBusy}
                      onClick={() => void handleIssueInvite()}
                    >
                      {messages.share.rotateLink}
                    </button>

                    {inviteUrl && exchange.shareActive && (
                      <button
                        type="button"
                        className="nook-btn"
                        disabled={inviteBusy}
                        onClick={() => void handleCopyInvite()}
                      >
                        {inviteCopied ? (
                          <>
                            <PixelIcon name="check" />
                            <span>{messages.share.copied}</span>
                          </>
                        ) : (
                          messages.share.copyLink
                        )}
                      </button>
                    )}

                    {exchange.shareActive && (
                      <button
                        type="button"
                        className="nook-btn nook-btn-danger"
                        disabled={inviteBusy}
                        onClick={() => void handleRevokeInvite()}
                      >
                        {messages.share.revokeLink}
                      </button>
                    )}
                  </div>
                </section>

                <section className="nook-card" aria-labelledby="rules-heading">
                  <h2
                    id="rules-heading"
                    style={{ fontFamily: "var(--font-display)", marginTop: 0, fontSize: "20px" }}
                  >
                    {messages.exchange.rulesHeading}
                  </h2>

                  {rulesError && (
                    <div
                      className="nook-alert nook-alert-error"
                      role="alert"
                      style={{ marginBottom: "14px" }}
                    >
                      {rulesError}
                    </div>
                  )}

                  {rulesSaved && (
                    <div
                      className="nook-alert nook-alert-pine"
                      role="status"
                      style={{ marginBottom: "14px" }}
                    >
                      Exclusions saved
                    </div>
                  )}

                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "10px",
                      marginBottom: "14px",
                    }}
                  >
                    <select
                      aria-label="First person to exclude"
                      className="nook-select"
                      style={{ flex: "1 1 10rem" }}
                      value={pairA}
                      onChange={(e) => setPairA(e.target.value)}
                      disabled={savingRules || exchange.roster.length < 2}
                    >
                      {exchange.roster.map((m) => (
                        <option key={m.rosterId} value={m.rosterId}>
                          {m.displayName}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Second person to exclude"
                      className="nook-select"
                      style={{ flex: "1 1 10rem" }}
                      value={pairB}
                      onChange={(e) => setPairB(e.target.value)}
                      disabled={savingRules || exchange.roster.length < 2}
                    >
                      {exchange.roster.map((m) => (
                        <option key={m.rosterId} value={m.rosterId}>
                          {m.displayName}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      className="nook-btn"
                      disabled={
                        savingRules ||
                        exchange.roster.length < 2 ||
                        !pairA ||
                        !pairB ||
                        pairA === pairB
                      }
                      onClick={handleAddExclusion}
                    >
                      {messages.exchange.addExclusion}
                    </button>
                  </div>

                  {draftExclusions.length > 0 && (
                    <ul
                      style={{
                        listStyle: "none",
                        padding: 0,
                        margin: "0 0 14px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                      }}
                    >
                      {draftExclusions.map((pair) => {
                        const key = pairKey(pair.aRosterId, pair.bRosterId);
                        const nameA = memberNameById.get(pair.aRosterId) ?? pair.aRosterId;
                        const nameB = memberNameById.get(pair.bRosterId) ?? pair.bRosterId;
                        return (
                          <li
                            key={key}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "10px",
                              padding: "10px 14px",
                              borderRadius: "var(--radius-sm)",
                              background: "var(--surface-card)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            <span>
                              {nameA} ↔ {nameB}
                            </span>
                            <button
                              type="button"
                              className="nook-btn nook-btn-ghost"
                              style={{ minHeight: "44px", padding: "0 12px", fontSize: "12.5px" }}
                              disabled={savingRules}
                              onClick={() =>
                                handleRemoveExclusion(pair.aRosterId, pair.bRosterId)
                              }
                            >
                              Remove
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <button
                    type="button"
                    className="nook-btn nook-btn-primary"
                    disabled={savingRules || !rules || exchange.roster.length < 2}
                    onClick={() => void handleSaveRules()}
                  >
                    {savingRules ? messages.app.saving : messages.exchange.saveRules}
                  </button>
                </section>
              </>
            )}

            <ExchangeLifecycleActions
              exchange={exchange}
              serverNowIso={bootstrap?.serverNow ?? null}
              onLeft={() => router.push("/")}
              onUpdated={loadExchangeData}
            />
          </>
        )}
      </main>
    </div>
  );
}
