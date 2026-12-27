"use client";

import { Keepsake } from "@/keepsakes/Keepsake";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ExchangeMailbox } from "@/components/ExchangeMailbox";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import { formatBudget, getExchangePhaseLabel, pairKey, toJoinInviteUrl } from "@/components/exchangeHelpers";
import { NightGlassDrawer } from "@/components/NightGlassDrawer";
import { PixelBadge, PixelButton, PixelIcon } from "@/components/PixelUI";
import type {
  AssignmentResponse,
  ExchangeDetail,
  ExchangeRevealResponse,
  ExchangeRulesResponse,
  ExchangeSummary,
  ExclusionPair,
  WishlistResponse,
} from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import { useServerClock } from "@/sync/useServerClock";
import "./SecretSantaDrawer.css";

export interface SecretSantaDrawerProps {
  open: boolean;
  exchanges: ExchangeSummary[];
  loading: boolean;
  error: string | null;
  selectedExchangeId: string | null;
  seasonId: string | null;
  supportedCurrencies: string[];
  defaultTimeZone: string;
  serverNowIso: string | null;
  onSelectExchange: (id: string | null) => void;
  onRetryList: () => void;
  onExchangesChanged: () => void;
  onExchangeCreated: (exchange: ExchangeSummary) => void;
  onClose: () => void;
}

type DetailTab = "overview" | "wishlist" | "group";

function formatShortDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getStatusPillInfo(
  phase: ExchangeSummary["phase"],
  needsReview: boolean
): { label: string; className: string } {
  const label = getExchangePhaseLabel(phase, needsReview);
  if (phase === "paused") {
    return { label, className: "nook-pill nook-pill--danger" };
  }
  if (needsReview) {
    return { label, className: "nook-pill nook-pill--warning" };
  }
  switch (phase) {
    case "open":
      return { label, className: "nook-pill nook-pill--open" };
    case "drawn":
      return { label, className: "nook-pill nook-pill--matched" };
    case "revealed":
      return { label, className: "nook-pill nook-pill--revealed" };
    case "ended":
    default:
      return { label, className: "nook-pill nook-pill--open" };
  }
}

export function SecretSantaDrawer({
  open,
  exchanges,
  loading,
  error,
  selectedExchangeId,
  seasonId,
  supportedCurrencies,
  defaultTimeZone,
  serverNowIso,
  onSelectExchange,
  onRetryList,
  onExchangesChanged,
  onExchangeCreated,
  onClose,
}: SecretSantaDrawerProps) {
  const { client } = useApi();
  const messages = getMessages();
  const clock = useServerClock(serverNowIso);
  const clockRef = useRef(clock);
  useEffect(() => {
    clockRef.current = clock;
  });

  const [creating, setCreating] = useState(false);

  // Detail sub-view state
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [detail, setDetail] = useState<ExchangeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [assignment, setAssignment] = useState<AssignmentResponse | null>(null);
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const [assignmentBusy, setAssignmentBusy] = useState(false);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);
  const [visibleRevision, setVisibleRevision] = useState<string | null>(null);
  const recipientRevealed = !!assignment && visibleRevision === assignment.assignmentRevision;

  const [wishlist, setWishlist] = useState<WishlistResponse | null>(null);
  const [ideas, setIdeas] = useState("");
  const [dislikes, setDislikes] = useState("");
  const [city, setCity] = useState("");
  const [savingWishlist, setSavingWishlist] = useState(false);
  const [wishlistError, setWishlistError] = useState<string | null>(null);
  const [wishlistSaved, setWishlistSaved] = useState(false);

  const [rules, setRules] = useState<ExchangeRulesResponse | null>(null);
  const [draftExclusions, setDraftExclusions] = useState<ExclusionPair[]>([]);
  const [pairA, setPairA] = useState("");
  const [pairB, setPairB] = useState("");
  const [savingRules, setSavingRules] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [rulesSaved, setRulesSaved] = useState(false);

  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [drawBusy, setDrawBusy] = useState(false);
  const [drawError, setDrawError] = useState<string | null>(null);

  const [reveal, setReveal] = useState<ExchangeRevealResponse | null>(null);
  const [revealSealed, setRevealSealed] = useState(false);

  const [confirmAction, setConfirmAction] = useState<"leave" | "end" | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);

  // Create exchange form state
  const fallbackCurrency = supportedCurrencies[0] ?? "USD";
  const resolvedTimeZone =
    defaultTimeZone ||
    (typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : "UTC") ||
    "UTC";

  const [newName, setNewName] = useState("");
  const [challenge, setChallenge] = useState("");
  const [customRule, setCustomRule] = useState("");
  const [newBudgetMajor, setNewBudgetMajor] = useState("25");
  const [newCurrency, setNewCurrency] = useState(fallbackCurrency);
  const [newTimeZone, setNewTimeZone] = useState(resolvedTimeZone);
  const [newJoinUntil, setNewJoinUntil] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return toLocalDateTimeInputValue(d);
  });
  const [newRevealAt, setNewRevealAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return toLocalDateTimeInputValue(d);
  });
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setCreating(false);
      setActiveTab("overview");
      setVisibleRevision(null);
      setConfirmAction(null);
    }
  }, [open]);

  useEffect(() => {
    setActiveTab("overview");
    setVisibleRevision(null);
    setConfirmAction(null);
    setInviteUrl(null);
    setInviteCopied(false);
    setWishlistSaved(false);
    setRulesSaved(false);
    setDrawError(null);
    setAssignmentError(null);
    setLifecycleError(null);
  }, [selectedExchangeId]);

  const detailRequest = useRef(0);
  const wishlistVersionRef = useRef<number | null>(null);
  const wishlistDirtyRef = useRef(false);
  const rulesVersionRef = useRef<number | null>(null);
  const rulesDirtyRef = useRef(false);

  useEffect(() => {
    wishlistVersionRef.current = null;
    wishlistDirtyRef.current = false;
    rulesVersionRef.current = null;
    rulesDirtyRef.current = false;
  }, [selectedExchangeId]);

  const loadDetail = useCallback(
    async (exchangeId: string) => {
      const request = ++detailRequest.current;
      setDetailLoading(true);
      setDetailError(null);
      try {
        const [ex, wl] = await Promise.all([
          client.getExchange(exchangeId),
          client.getWishlist(exchangeId),
        ]);
        if (request !== detailRequest.current) return;
        setAssignment(current => current?.groupVersion === ex.version ? current : null);
        setReveal(null);
        setDetail(ex);
        setWishlist(wl);
        if (!wishlistDirtyRef.current && wishlistVersionRef.current !== wl.version) {
          wishlistVersionRef.current = wl.version;
          setIdeas(wl.ideas);
          setDislikes(wl.dislikes);
          setCity(wl.city);
        }

        if (ex.role === "host" && ex.phase === "open") {
          const fetchedRules = await client.getExchangeRules(exchangeId);
          if (request !== detailRequest.current) return;
          setRules(fetchedRules);
          if (!rulesDirtyRef.current && rulesVersionRef.current !== fetchedRules.version) {
            rulesVersionRef.current = fetchedRules.version;
            setDraftExclusions(fetchedRules.exclusions);
          }
          const first = ex.roster[0]?.rosterId ?? "";
          const second = ex.roster[1]?.rosterId ?? first;
          setPairA((prev) => prev || first);
          setPairB((prev) => prev || second);
        } else {
          setRules(null);
          rulesVersionRef.current = null;
          rulesDirtyRef.current = false;
          setDraftExclusions([]);
        }

        if (ex.phase === "drawn" || ex.phase === "revealed") {
          setAssignmentLoading(true);
          try {
            const res = await client.getAssignment(exchangeId);
            if (request !== detailRequest.current) return;
            setAssignment(res);
            setAssignmentError(null);
          } catch (err) {
            if (request !== detailRequest.current) return;
            setAssignment(null);
            if (err instanceof ApiError) {
              setAssignmentError(messages.errors[err.code]);
            }
          } finally {
            if (request === detailRequest.current) setAssignmentLoading(false);
          }
        } else {
          setAssignment(null);
        }

        const countdown = clockRef.current.formatCountdown(ex.revealAt);
        const shouldFetchReveal =
          (ex.phase === "drawn" || ex.phase === "revealed") &&
          (ex.allowedActions.includes("reveal") ||
            ex.phase === "revealed" ||
            countdown.isReached);

        if (shouldFetchReveal) {
          try {
            const rev = await client.getExchangeReveal(exchangeId);
            if (request !== detailRequest.current) return;
            setReveal(rev);
            setRevealSealed(false);
          } catch (err) {
            if (request !== detailRequest.current) return;
            setReveal(null);
            if (err instanceof ApiError && (err.code === "SEALED" || err.status === 423)) {
              setRevealSealed(true);
            }
          }
        } else {
          setReveal(null);
          setRevealSealed(false);
        }
      } catch (err) {
        if (request !== detailRequest.current) return;
        setAssignment(null);
        if (err instanceof ApiError) {
          setDetailError(messages.errors[err.code]);
        } else {
          setDetailError(messages.errors.TEMPORARILY_UNAVAILABLE);
        }
      } finally {
        if (request === detailRequest.current) setDetailLoading(false);
      }
    },
    [client, messages]
  );

  const selectedSummary = exchanges.find(item => item.id === selectedExchangeId);
  useEffect(() => {
    if (!open || !selectedExchangeId || creating) {
      return;
    }
    void loadDetail(selectedExchangeId);
  }, [creating, loadDetail, open, selectedExchangeId, selectedSummary?.version, selectedSummary?.phase]);

  const handleAssignmentAction = async (action: "lock" | "purchase") => {
    if (!detail || !assignment || !recipientRevealed || assignmentBusy || detail.phase === "paused") {
      return;
    }
    setAssignmentBusy(true);
    setAssignmentError(null);
    const payload = {
      expectedVersion: assignment.groupVersion,
      assignmentRevision: assignment.assignmentRevision,
      idempotencyKey: createIdempotencyKey(),
    };
    try {
      const updated =
        action === "lock"
          ? await client.lockAssignment(detail.id, payload)
          : await client.markPurchased(detail.id, payload);
      setAssignment(updated);
      onExchangesChanged();
      void loadDetail(detail.id);
    } catch (err) {
      if (err instanceof ApiError) {
        setAssignmentError(messages.errors[err.code]);
        if (
          err.code === "ASSIGNMENT_CHANGED" ||
          err.code === "VERSION_CONFLICT" ||
          err.code === "GROUP_PAUSED"
        ) {
          setAssignment(null);
          setVisibleRevision(null);
          void loadDetail(detail.id);
          onExchangesChanged();
        }
      } else {
        setAssignmentError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setAssignmentBusy(false);
    }
  };

  const handleSaveWishlist = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !wishlist) return;
    setSavingWishlist(true);
    setWishlistError(null);
    setWishlistSaved(false);
    try {
      const updated = await client.putWishlist(detail.id, {
        ideas,
        dislikes,
        city,
        expectedVersion: wishlist.version,
      });
      setWishlist(updated);
      wishlistVersionRef.current = updated.version;
      wishlistDirtyRef.current = false;
      setIdeas(updated.ideas);
      setDislikes(updated.dislikes);
      setCity(updated.city);
      setWishlistSaved(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setWishlistError(messages.errors[err.code]);
        if (err.code === "VERSION_CONFLICT") {
          wishlistDirtyRef.current = false;
          void loadDetail(detail.id);
        }
      } else {
        setWishlistError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setSavingWishlist(false);
    }
  };

  const handleDraw = async () => {
    if (!detail || drawBusy) return;
    setDrawBusy(true);
    setDrawError(null);
    try {
      await client.drawExchange(detail.id, {
        expectedVersion: detail.version,
        idempotencyKey: createIdempotencyKey(),
      });
      onExchangesChanged();
      void loadDetail(detail.id);
    } catch (err) {
      if (err instanceof ApiError) {
        setDrawError(
          err.code === "DRAW_IMPOSSIBLE"
            ? messages.exchange.drawImpossible
            : messages.errors[err.code]
        );
      } else {
        setDrawError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setDrawBusy(false);
    }
  };

  const handleIssueInvite = async () => {
    if (!detail) return;
    setInviteBusy(true);
    setInviteError(null);
    setInviteCopied(false);
    try {
      const res = await client.issueExchangeLink(detail.id, {
        expectedVersion: detail.version,
        idempotencyKey: createIdempotencyKey(),
      });
      setInviteUrl(toJoinInviteUrl(res.shareUrl));
      if (rulesVersionRef.current === detail.version) rulesVersionRef.current = res.version;
      setRules(prev => prev?.version === detail.version ? { ...prev, version: res.version } : prev);
      setDetail((prev) =>
        prev ? { ...prev, shareActive: true, version: res.version } : prev
      );
    } catch (err) {
      setInviteError(
        err instanceof ApiError
          ? messages.errors[err.code]
          : messages.errors.TEMPORARILY_UNAVAILABLE
      );
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRevokeInvite = async () => {
    if (!detail) return;
    setInviteBusy(true);
    setInviteError(null);
    setInviteCopied(false);
    try {
      const res = await client.revokeExchangeLink(detail.id, {
        expectedVersion: detail.version,
        idempotencyKey: createIdempotencyKey(),
      });
      setInviteUrl(null);
      if (rulesVersionRef.current === detail.version) rulesVersionRef.current = res.version;
      setRules(prev => prev?.version === detail.version ? { ...prev, version: res.version } : prev);
      setDetail((prev) =>
        prev
          ? { ...prev, shareActive: res.shareActive, version: res.version }
          : prev
      );
    } catch (err) {
      setInviteError(
        err instanceof ApiError
          ? messages.errors[err.code]
          : messages.errors.TEMPORARILY_UNAVAILABLE
      );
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
    setDraftExclusions((prev) => [
      ...prev,
      { aRosterId: pairA, bRosterId: pairB },
    ]);
    rulesDirtyRef.current = true;
    setRulesSaved(false);
  };

  const handleRemoveExclusion = (aRosterId: string, bRosterId: string) => {
    const key = pairKey(aRosterId, bRosterId);
    setDraftExclusions((prev) =>
      prev.filter((p) => pairKey(p.aRosterId, p.bRosterId) !== key)
    );
    rulesDirtyRef.current = true;
    setRulesSaved(false);
  };

  const handleSaveRules = async () => {
    if (!detail || !rules) return;
    setSavingRules(true);
    setRulesError(null);
    setRulesSaved(false);
    try {
      const updated = await client.putExchangeRules(detail.id, {
        exclusions: draftExclusions,
        expectedVersion: rules.version,
      });
      setRules(updated);
      rulesVersionRef.current = updated.version;
      rulesDirtyRef.current = false;
      setDetail(prev => prev?.version === rules.version ? { ...prev, version: updated.version } : prev);
      setDraftExclusions(updated.exclusions);
      setRulesSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "VERSION_CONFLICT") {
        rulesDirtyRef.current = false;
        void loadDetail(detail.id);
      }
      setRulesError(
        err instanceof ApiError
          ? messages.errors[err.code]
          : messages.errors.TEMPORARILY_UNAVAILABLE
      );
    } finally {
      setSavingRules(false);
    }
  };

  const handleConfirmLifecycle = async () => {
    if (!detail || !confirmAction || lifecycleBusy) return;
    setLifecycleBusy(true);
    setLifecycleError(null);
    try {
      if (confirmAction === "leave") {
        await client.leaveExchange(detail.id, {
          expectedVersion: detail.version,
          idempotencyKey: createIdempotencyKey(),
        });
        onExchangesChanged();
        onSelectExchange(null);
      } else {
        await client.endExchange(detail.id, {
          expectedVersion: detail.version,
          confirm: true,
          idempotencyKey: createIdempotencyKey(),
        });
        setConfirmAction(null);
        setDetail(null);
        onExchangesChanged();
        onSelectExchange(null);
      }
    } catch (err) {
      setLifecycleError(
        err instanceof ApiError
          ? messages.errors[err.code]
          : messages.errors.TEMPORARILY_UNAVAILABLE
      );
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!seasonId) return;
    setCreateError(null);

    const trimmedName = newName.trim();
    const trimmedTimeZone = newTimeZone.trim();
    const parsedBudget = Number(newBudgetMajor);
    const joinMs = Date.parse(newJoinUntil);
    const revealMs = Date.parse(newRevealAt);

    if (
      (challenge === "Custom" && !customRule.trim()) ||
      !trimmedName ||
      !trimmedTimeZone ||
      !Number.isFinite(parsedBudget) ||
      parsedBudget < 0 ||
      !Number.isFinite(joinMs) ||
      !Number.isFinite(revealMs) ||
      joinMs <= Date.now() ||
      joinMs > revealMs
    ) {
      setCreateError(messages.errors.INVALID_INPUT);
      return;
    }

    setCreateBusy(true);
    try {
      const created = await client.createExchange({
        seasonId,
        name: trimmedName,
        budgetMinor: Math.round(parsedBudget * 100),
        currency: newCurrency,
        challenge: challenge === "Custom" ? customRule.trim() : challenge || undefined,
        timeZone: trimmedTimeZone,
        joinUntil: new Date(joinMs).toISOString(),
        revealAt: new Date(revealMs).toISOString(),
        idempotencyKey: createIdempotencyKey(),
      });
      setChallenge("");
      setCustomRule("");
      setNewName("");
      setCreating(false);
      onExchangesChanged();
      onExchangeCreated(created);
    } catch (err) {
      setCreateError(
        err instanceof ApiError
          ? messages.errors[err.code]
          : messages.errors.TEMPORARILY_UNAVAILABLE
      );
    } finally {
      setCreateBusy(false);
    }
  };

  const isDetailView = !creating && Boolean(selectedExchangeId);
  const memberNameById = new Map(
    detail?.roster.map((m) => [m.rosterId, m.displayName]) ?? []
  );
  const canEditWishlist = Boolean(
    detail &&
    detail.phase !== "ended" &&
    detail.allowedActions.includes("editWishlist")
  );
  const isOpenHost = Boolean(
    detail && detail.role === "host" && detail.phase === "open"
  );
  const canLock = Boolean(
    detail &&
    detail.phase !== "paused" &&
    assignment &&
    !assignment.locked &&
    detail.allowedActions.includes("lock")
  );
  const canPurchase = Boolean(
    detail &&
    detail.phase !== "paused" &&
    assignment &&
    assignment.locked &&
    !assignment.purchased &&
    detail.allowedActions.includes("purchase")
  );

  const headerLeft =
    creating || isDetailView ? (
      <button
        type="button"
        className="nook-ss-back-btn"
        aria-label="Back to exchanges"
        onClick={() => {
          setCreating(false);
          onSelectExchange(null);
        }}
      >
        <PixelIcon name="back" />
      </button>
    ) : undefined;

  const drawerTitle = creating ? messages.exchange.createTitle : messages.tree.giftsHeading;

  return (
    <NightGlassDrawer
      open={open}
      onClose={onClose}
      title={drawerTitle}
      headerLeft={headerLeft}
      titleIcon={headerLeft ? undefined : <PixelIcon name="santa" size={32} />}
      closeDisabled={createBusy || assignmentBusy}
      panelVariant="starlight"
    >
      {creating ? (
        <form
          className="nook-ss-form pixel-form"
          onSubmit={(e) => void handleCreateSubmit(e)}
        >
          {createError && (
            <div className="nook-alert nook-alert-error" role="alert">
              {createError}
            </div>
          )}

          <label className="nook-label">
            <span>{messages.exchange.nameLabel}</span>
            <input
              type="text"
              className="nook-input"
              placeholder="Winter Hearth Exchange"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
              disabled={createBusy}
            />
          </label>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "12px",
            }}
          >
            <label className="nook-label">
              <span>{messages.exchange.budgetLabel}</span>
              <input
                type="number"
                className="nook-input tabular-nums"
                min="0"
                step="0.01"
                value={newBudgetMajor}
                onChange={(e) => setNewBudgetMajor(e.target.value)}
                required
                disabled={createBusy}
              />
            </label>

            <label className="nook-label">
              <span>{messages.exchange.currencyLabel}</span>
              <select
                className="nook-select"
                value={newCurrency}
                onChange={(e) => setNewCurrency(e.target.value)}
                disabled={createBusy}
              >
                {(supportedCurrencies.length > 0
                  ? supportedCurrencies
                  : [fallbackCurrency]
                ).map((curr) => (
                  <option key={curr} value={curr}>
                    {curr}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="nook-label">
            Gift challenge
            <select className="nook-select" value={challenge} disabled={createBusy} onChange={e => setChallenge(e.target.value)}>
              <option value="">No challenge</option>
              {["Handmade", "Inside joke", "One colour", "Under budget", "Custom"].map(rule => <option key={rule}>{rule}</option>)}
            </select>
          </label>
          {challenge === "Custom" && <label className="nook-label">Custom challenge
            <input required maxLength={100} className="nook-input" value={customRule} disabled={createBusy}
              onChange={e => setCustomRule(e.target.value)} />
          </label>}
          <label className="nook-label">
            <span>{messages.exchange.timeZoneLabel}</span>
            <input
              type="text"
              className="nook-input"
              value={newTimeZone}
              onChange={(e) => setNewTimeZone(e.target.value)}
              required
              disabled={createBusy}
            />
          </label>

          <label className="nook-label">
            <span>{messages.exchange.joinUntilLabel}</span>
            <input
              type="datetime-local"
              className="nook-input tabular-nums"
              value={newJoinUntil}
              onChange={(e) => setNewJoinUntil(e.target.value)}
              required
              disabled={createBusy}
            />
          </label>

          <label className="nook-label">
            <span>{messages.exchange.revealAtLabel}</span>
            <input
              type="datetime-local"
              className="nook-input tabular-nums"
              value={newRevealAt}
              onChange={(e) => setNewRevealAt(e.target.value)}
              required
              disabled={createBusy}
            />
          </label>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "8px",
              marginTop: "4px",
            }}
          >
            <button
              type="button"
              className="nook-btn"
              onClick={() => setCreating(false)}
              disabled={createBusy}
            >
              {messages.app.cancel}
            </button>
            <button
              type="submit"
              className="nook-btn nook-btn-primary"
              disabled={createBusy}
            >
              {createBusy ? messages.app.saving : messages.exchange.createAction}
            </button>
          </div>
        </form>
      ) : isDetailView ? (
        <>
          {!detailError && (!detail && detailLoading) ? (
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              {messages.app.loading}
            </p>
          ) : detailError || !detail ? (
            <div className="nook-alert nook-alert-error" role="alert">
              <p style={{ margin: "0 0 10px" }}>
                {detailError ?? messages.errors.RESOURCE_UNAVAILABLE}
              </p>
              <button
                type="button"
                className="nook-btn"
                onClick={() => selectedExchangeId && void loadDetail(selectedExchangeId)}
              >
                {messages.app.retry}
              </button>
            </div>
          ) : (
            <>
              <div className="nook-ss-detail-head">
                <div className="nook-ss-detail-head__row">
                  <h3 className="nook-ss-detail-title">{detail.name}</h3>
                  <span
                    className={
                      getStatusPillInfo(detail.phase, detail.needsReview).className
                    }
                  >
                    {getStatusPillInfo(detail.phase, detail.needsReview).label}
                  </span>
                </div>
                {detail.challenge && <strong>Challenge · {detail.challenge}</strong>}
                <p className="nook-ss-detail-meta">
                  {formatBudget(detail.budgetMinor, detail.currency)} ·{" "}
                  {detail.roster.length} people ·{" "}
                  {formatShortDate(detail.revealAt)}
                </p>
              </div>

              <div className="nook-ss-tabs" role="tablist" aria-label={detail.name}>
                {(["overview", "wishlist", "group"] as const).map((tab, idx, tabs) => (
                  <button
                    key={tab}
                    id={`nook-ss-tab-${tab}`}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab}
                    aria-controls={`nook-ss-panel-${tab}`}
                    tabIndex={activeTab === tab ? 0 : -1}
                    className={`nook-ss-tab ${activeTab === tab ? "nook-ss-tab--active" : ""
                      }`}
                    onClick={() => setActiveTab(tab)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight") {
                        const next = tabs[(idx + 1) % tabs.length]!;
                        setActiveTab(next);
                        document.getElementById(`nook-ss-tab-${next}`)?.focus();
                      } else if (e.key === "ArrowLeft") {
                        const prev = tabs[(idx - 1 + tabs.length) % tabs.length]!;
                        setActiveTab(prev);
                        document.getElementById(`nook-ss-tab-${prev}`)?.focus();
                      }
                    }}
                  >
                    {tab === "overview"
                      ? "Overview"
                      : tab === "wishlist"
                        ? "Wishlist"
                        : "Group"}
                  </button>
                ))}
              </div>

              {activeTab === "overview" && (
                <div
                  id="nook-ss-panel-overview"
                  role="tabpanel"
                  aria-labelledby="nook-ss-tab-overview"
                  style={{ display: "flex", flexDirection: "column", gap: "16px" }}
                >
                  {detail.phase === "paused" && (
                    <div className="nook-alert nook-alert-error" role="status">
                      {messages.exchange.pausedBanner}
                    </div>
                  )}

                  {assignment?.needsReview && detail.phase !== "paused" && (
                    <div className="nook-alert" role="status">
                      {messages.exchange.needsReviewBanner}
                    </div>
                  )}

                  {assignmentError && (
                    <div className="nook-alert nook-alert-error" role="alert">
                      {assignmentError}
                    </div>
                  )}

                  {detail.phase === "open" && (
                    <div className="nook-ss-recipient-card">
                      <p className="nook-ss-section-label">Draw status</p>
                      <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary)" }}>
                        Waiting for everyone to join before{" "}
                        <span className="tabular-nums">
                          {formatShortDate(detail.joinUntil)}
                        </span>
                        .
                      </p>
                      {drawError && (
                        <div className="nook-alert nook-alert-error" role="alert">
                          {drawError}
                        </div>
                      )}
                      {detail.allowedActions.includes("draw") && (
                        <div>
                          <button
                            type="button"
                            className={`nook-btn nook-btn-primary${drawBusy ? " nook-ss-draw-busy" : ""}`}
                            disabled={drawBusy}
                            onClick={() => void handleDraw()}
                          >
                            {drawBusy && <span className="nook-ss-draw-spinner" aria-hidden="true" />}
                            <span>
                              {drawBusy
                                ? messages.app.saving
                                : messages.exchange.drawAction}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {detail.phase === "drawn" && <ExchangeMailbox key={detail.id} id={detail.id} />}
                  {(detail.phase === "drawn" || detail.phase === "revealed") && (
                    <div className="nook-ss-recipient-card">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                        }}
                      >
                        <p className="nook-ss-section-label">
                          {messages.exchange.assignmentHeading}
                        </p>
                        {assignment && (
                          <div style={{ display: "flex", gap: "6px" }}>
                            {assignment.locked && (
                              <span className="nook-pill nook-pill--matched">
                                {messages.exchange.lockedBadge}
                              </span>
                            )}
                            {assignment.purchased && (
                              <span className="nook-pill nook-pill--revealed">
                                {messages.exchange.purchasedBadge}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {assignmentLoading && !assignment ? (
                        <p style={{ margin: 0, color: "var(--text-secondary)" }}>
                          {messages.app.loading}
                        </p>
                      ) : assignment ? (
                        <>
                          {!recipientRevealed ? (
                            <button
                              type="button"
                              className="nook-ss-recipient-cover"
                              onClick={() => setVisibleRevision(assignment.assignmentRevision)}
                            >
                              <span className="nook-ss-recipient-cover__title">
                                Reveal your recipient
                              </span>
                              <span className="nook-ss-recipient-cover__hint">
                                Tap to peek when nobody is looking over your shoulder
                              </span>
                            </button>
                          ) : (
                            <div className="nook-ss-recipient-revealed">
                              <div className="nook-ss-recipient-name-row">
                                <h4 className="nook-ss-recipient-name">
                                  {assignment.recipientDisplayName}
                                </h4>
                                <button
                                  type="button"
                                  className="nook-btn nook-btn-ghost"
                                  style={{ minHeight: "44px", padding: "0 12px", fontSize: "12px" }}
                                  onClick={() => setVisibleRevision(null)}
                                >
                                  Hide
                                </button>
                              </div>

                              <dl className="nook-ss-dl">
                                {assignment.recipientWishlist.ideas && (
                                  <div>
                                    <dt>{messages.exchange.ideasLabel}</dt>
                                    <dd>{assignment.recipientWishlist.ideas}</dd>
                                  </div>
                                )}
                                {assignment.recipientWishlist.dislikes && (
                                  <div>
                                    <dt>{messages.exchange.dislikesLabel}</dt>
                                    <dd>{assignment.recipientWishlist.dislikes}</dd>
                                  </div>
                                )}
                                {assignment.recipientWishlist.city && (
                                  <div>
                                    <dt>City</dt>
                                    <dd>{assignment.recipientWishlist.city}</dd>
                                  </div>
                                )}
                                {!assignment.recipientWishlist.ideas &&
                                  !assignment.recipientWishlist.dislikes &&
                                  !assignment.recipientWishlist.city && (
                                    <p
                                      style={{
                                        margin: 0,
                                        fontSize: "13.5px",
                                        color: "var(--text-secondary)",
                                      }}
                                    >
                                      They haven’t added wishlist notes yet.
                                    </p>
                                  )}
                              </dl>
                            </div>
                          )}

                          {recipientRevealed && (canLock || canPurchase) && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                              {canLock && (
                                <button
                                  type="button"
                                  className="nook-btn nook-btn-primary"
                                  disabled={assignmentBusy}
                                  onClick={() => void handleAssignmentAction("lock")}
                                >
                                  {assignmentBusy
                                    ? messages.app.saving
                                    : messages.exchange.lockAction}
                                </button>
                              )}
                              {canPurchase && (
                                <button
                                  type="button"
                                  className="nook-btn nook-btn-gold"
                                  disabled={assignmentBusy}
                                  onClick={() => void handleAssignmentAction("purchase")}
                                >
                                  {assignmentBusy
                                    ? messages.app.saving
                                    : messages.exchange.purchaseAction}
                                </button>
                              )}
                            </div>
                          )}
                        </>
                      ) : null}
                    </div>
                  )}

                  {(detail.phase === "drawn" || detail.phase === "revealed") && (
                    <div className="nook-ss-recipient-card">
                      <p className="nook-ss-section-label">
                        {messages.exchange.revealHeading}
                      </p>
                      {reveal ? (
                        <p
                          style={{
                            margin: 0,
                            fontFamily: "var(--font-body)",
                            fontSize: "16px",
                            color: "var(--accent-gold)",
                          }}
                        >
                          {formatMessage(messages.exchange.giverLabel, {
                            name: reveal.giverDisplayName,
                          })}
                        </p>
                      ) : (
                        <p style={{ margin: 0, fontSize: "13.5px", color: "var(--text-secondary)" }}>
                          {revealSealed || detail.phase !== "revealed"
                            ? formatMessage(messages.exchange.revealPending, {
                              revealAt: formatShortDate(detail.revealAt),
                            })
                            : "Reveal details are not available yet."}
                        </p>
                      )}
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Link
                      href={`/exchanges/${encodeURIComponent(detail.id)}`}
                      className="nook-btn nook-btn-ghost"
                      style={{ fontSize: "13px" }}
                      onClick={onClose}
                    >
                      <span>Open full page</span>
                      <PixelIcon name="forward" />
                    </Link>
                  </div>
                </div>
              )}

              {activeTab === "wishlist" && (
                <form
                  id="nook-ss-panel-wishlist"
                  role="tabpanel"
                  aria-labelledby="nook-ss-tab-wishlist"
                  className="nook-ss-form"
                  onSubmit={(e) => void handleSaveWishlist(e)}
                >
                  {wishlistError && (
                    <div className="nook-alert nook-alert-error" role="alert">
                      {wishlistError}
                    </div>
                  )}
                  {wishlistSaved && (
                    <div className="nook-alert nook-alert-pine" role="status">
                      Wishlist saved
                    </div>
                  )}

                  <label className="nook-label">
                    <span>{messages.exchange.ideasLabel}</span>
                    <textarea
                      className="nook-textarea"
                      rows={3}
                      placeholder="Books, warm socks, pour-over coffee…"
                      value={ideas}
                      onChange={(e) => {
                        setIdeas(e.target.value);
                        wishlistDirtyRef.current = true;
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
                      placeholder="Allergies or things to avoid…"
                      value={dislikes}
                      onChange={(e) => {
                        setDislikes(e.target.value);
                        wishlistDirtyRef.current = true;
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
                      placeholder="Seattle"
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value);
                        wishlistDirtyRef.current = true;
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
                        {savingWishlist
                          ? messages.app.saving
                          : messages.exchange.saveWishlist}
                      </button>
                    </div>
                  )}
                </form>
              )}

              {activeTab === "group" && (
                <div
                  id="nook-ss-panel-group"
                  role="tabpanel"
                  aria-labelledby="nook-ss-tab-group"
                  style={{ display: "flex", flexDirection: "column", gap: "18px" }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <p className="nook-ss-section-label">
                      {messages.exchange.rosterHeading} ({detail.roster.length})
                    </p>
                    <ul className="nook-ss-roster">
                      {detail.roster.map((member) => (
                        <li key={member.rosterId} className="nook-ss-roster-row">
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
                  </div>

                  {isOpenHost && (
                    <>
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        <p className="nook-ss-section-label">
                          {messages.exchange.inviteHeading}
                        </p>
                        {inviteError && (
                          <div className="nook-alert nook-alert-error" role="alert">
                            {inviteError}
                          </div>
                        )}
                        {!detail.shareActive && (
                          <p className="nook-helper">{messages.share.revokedNotice}</p>
                        )}
                        {inviteUrl && detail.shareActive && !inviteBusy && <Keepsake card={{kind:"ticket",name:detail.name,deadline:formatShortDate(detail.joinUntil)}} />}
                        {inviteUrl && detail.shareActive && (
                          <input
                            type="text"
                            readOnly
                            className="nook-input"
                            value={inviteUrl}
                            aria-label={messages.exchange.inviteHeading}
                            onFocus={(e) => e.currentTarget.select()}
                          />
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
                          {inviteUrl && detail.shareActive && (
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
                          {detail.shareActive && (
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
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        <p className="nook-ss-section-label">
                          {messages.exchange.rulesHeading}
                        </p>
                        {rulesError && (
                          <div className="nook-alert nook-alert-error" role="alert">
                            {rulesError}
                          </div>
                        )}
                        {rulesSaved && (
                          <div className="nook-alert nook-alert-pine" role="status">
                            Exclusions saved
                          </div>
                        )}
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                          <select
                            aria-label="First person to exclude"
                            className="nook-select"
                            style={{ flex: "1 1 8rem" }}
                            value={pairA}
                            onChange={(e) => setPairA(e.target.value)}
                            disabled={savingRules || detail.roster.length < 2}
                          >
                            {detail.roster.map((m) => (
                              <option key={m.rosterId} value={m.rosterId}>
                                {m.displayName}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Second person to exclude"
                            className="nook-select"
                            style={{ flex: "1 1 8rem" }}
                            value={pairB}
                            onChange={(e) => setPairB(e.target.value)}
                            disabled={savingRules || detail.roster.length < 2}
                          >
                            {detail.roster.map((m) => (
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
                              detail.roster.length < 2 ||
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
                          <ul className="nook-ss-roster">
                            {draftExclusions.map((pair) => {
                              const key = pairKey(pair.aRosterId, pair.bRosterId);
                              const nameA =
                                memberNameById.get(pair.aRosterId) ?? pair.aRosterId;
                              const nameB =
                                memberNameById.get(pair.bRosterId) ?? pair.bRosterId;
                              return (
                                <li key={key} className="nook-ss-roster-row">
                                  <span>
                                    {nameA} ↔ {nameB}
                                  </span>
                                  <button
                                    type="button"
                                    className="nook-btn nook-btn-ghost"
                                    style={{ minHeight: "44px", padding: "0 12px", fontSize: "12px" }}
                                    disabled={savingRules}
                                    onClick={() =>
                                      handleRemoveExclusion(
                                        pair.aRosterId,
                                        pair.bRosterId
                                      )
                                    }
                                  >
                                    Remove
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        <div>
                          <button
                            type="button"
                            className="nook-btn nook-btn-primary"
                            disabled={savingRules || !rules || detail.roster.length < 2}
                            onClick={() => void handleSaveRules()}
                          >
                            {savingRules
                              ? messages.app.saving
                              : messages.exchange.saveRules}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {(detail.allowedActions.includes("leave") ||
                    detail.allowedActions.includes("end")) && (
                      <div
                        style={{
                          paddingTop: "12px",
                          borderTop: "1px solid var(--border-subtle)",
                          display: "flex",
                          flexDirection: "column",
                          gap: "10px",
                        }}
                      >
                        {lifecycleError && (
                          <div className="nook-alert nook-alert-error" role="alert">
                            {lifecycleError}
                          </div>
                        )}
                        {confirmAction === null ? (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                            {detail.allowedActions.includes("leave") && (
                              <button
                                type="button"
                                className="nook-btn nook-btn-danger"
                                disabled={lifecycleBusy}
                                onClick={() => setConfirmAction("leave")}
                              >
                                {messages.exchange.leaveAction}
                              </button>
                            )}
                            {detail.allowedActions.includes("end") && (
                              <button
                                type="button"
                                className="nook-btn nook-btn-danger"
                                disabled={lifecycleBusy}
                                onClick={() => setConfirmAction("end")}
                              >
                                {messages.exchange.endAction}
                              </button>
                            )}
                          </div>
                        ) : (
                          <div
                            className="nook-alert nook-alert-error"
                            style={{ display: "flex", flexDirection: "column", gap: "10px" }}
                          >
                            <p style={{ margin: 0 }}>
                              {confirmAction === "leave"
                                ? messages.exchange.leaveConfirm
                                : messages.exchange.endConfirm}
                            </p>
                            <div style={{ display: "flex", gap: "8px" }}>
                              <button
                                type="button"
                                className="nook-btn nook-btn-danger"
                                disabled={lifecycleBusy}
                                onClick={() => void handleConfirmLifecycle()}
                              >
                                {lifecycleBusy
                                  ? messages.app.saving
                                  : confirmAction === "leave"
                                    ? messages.exchange.leaveAction
                                    : messages.exchange.endAction}
                              </button>
                              <button
                                type="button"
                                className="nook-btn"
                                disabled={lifecycleBusy}
                                onClick={() => setConfirmAction(null)}
                              >
                                {messages.app.cancel}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          {error && (
            <div className="nook-alert nook-alert-error" role="alert">
              <p style={{ margin: "0 0 10px" }}>{error}</p>
              <button type="button" className="nook-btn" onClick={onRetryList}>
                {messages.app.retry}
              </button>
            </div>
          )}

          {loading && exchanges.length === 0 ? (
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              {messages.app.loading}
            </p>
          ) : exchanges.length === 0 ? (
            <div className="nook-ss-empty">
              <p className="nook-ss-empty__text">{messages.tree.noExchangesYet}</p>
            </div>
          ) : (
            <ul className="nook-ss-list">
              {exchanges.map((ex) => {
                const pill = getStatusPillInfo(ex.phase, ex.needsReview);
                const roleLabel = ex.role === "host" ? "Host" : "Member";
                return (
                  <li key={ex.id}>
                    <button
                      type="button"
                      className="nook-ss-card"
                      onClick={() => onSelectExchange(ex.id)}
                    >
                      <div className="nook-ss-card__top">
                        <span className="nook-ss-card__identity">
                          <PixelIcon name="gift" size={32} />
                          <span className="nook-ss-card__title">{ex.name}</span>
                        </span>
                        <PixelBadge
                          variant={
                            ex.phase === "paused"
                              ? "red"
                              : ex.phase === "drawn"
                                ? "green"
                                : ex.phase === "revealed"
                                  ? "gold"
                                  : ex.needsReview
                                    ? "gold"
                                    : "violet"
                          }
                        >
                          {pill.label}
                        </PixelBadge>
                      </div>

                      <div className="nook-ss-card__bottom">
                        <span className="nook-ss-card__meta-items">
                          <span>{formatBudget(ex.budgetMinor, ex.currency)}</span>
                          <span>{roleLabel}</span>
                          <span>{formatShortDate(ex.revealAt)}</span>
                        </span>
                        <span className="nook-ss-card__chevron" aria-hidden="true">
                          <PixelIcon name="forward" />
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {seasonId ? (
            <PixelButton
              variant="evergreen"
              icon="add"
              className="nook-ss-create"
              onClick={() => {
                setCreateError(null);
                setCreating(true);
              }}
            >
              New exchange
            </PixelButton>
          ) : null}
        </>
      )}
    </NightGlassDrawer>
  );
}
