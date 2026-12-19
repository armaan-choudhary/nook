"use client";

import { useCallback, useEffect, useState } from "react";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import type { ExchangeDetail, ExchangeRevealResponse } from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import { useServerClock } from "@/sync/useServerClock";

export interface ExchangeLifecycleActionsProps {
  exchange: ExchangeDetail;
  serverNowIso: string | null;
  onLeft: () => void;
  onEnded?: () => void;
  onUpdated: () => void;
}

function formatRevealDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) {
    return iso;
  }
  return new Date(parsed).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function ExchangeLifecycleActions({
  exchange,
  serverNowIso,
  onLeft,
  onEnded,
  onUpdated,
}: ExchangeLifecycleActionsProps) {
  const { client } = useApi();
  const messages = getMessages();
  const clock = useServerClock(serverNowIso);

  const [confirmAction, setConfirmAction] = useState<"leave" | "end" | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [reveal, setReveal] = useState<ExchangeRevealResponse | null>(null);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealSealed, setRevealSealed] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);

  const canLeave = exchange.allowedActions.includes("leave");
  const canEnd = exchange.allowedActions.includes("end");
  const showRevealSection =
    exchange.phase === "drawn" || exchange.phase === "revealed";

  const countdown = clock.formatCountdown(exchange.revealAt);
  const shouldFetchReveal =
    showRevealSection &&
    (exchange.allowedActions.includes("reveal") ||
      exchange.phase === "revealed" ||
      countdown.isReached);

  const loadReveal = useCallback(async () => {
    if (!shouldFetchReveal) {
      setReveal(null);
      setRevealSealed(false);
      return;
    }
    setRevealLoading(true);
    setRevealError(null);
    setRevealSealed(false);
    try {
      const res = await client.getExchangeReveal(exchange.id);
      setReveal(res);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "SEALED" || err.status === 423) {
          setReveal(null);
          setRevealSealed(true);
        } else {
          setRevealError(messages.errors[err.code]);
        }
      } else {
        setRevealError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setRevealLoading(false);
    }
  }, [client, exchange.id, messages, shouldFetchReveal]);

  useEffect(() => {
    setConfirmAction(null);
    setActionError(null);
  }, [exchange.id, exchange.version]);

  useEffect(() => {
    if (!shouldFetchReveal) {
      setReveal(null);
      setRevealSealed(false);
      setRevealError(null);
      return;
    }
    void loadReveal();
  }, [exchange.phase, exchange.version, loadReveal, shouldFetchReveal]);

  if (!canLeave && !canEnd && !showRevealSection) {
    return null;
  }

  const handleConfirmLeave = async () => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await client.leaveExchange(exchange.id, {
        expectedVersion: exchange.version,
        idempotencyKey: createIdempotencyKey(),
      });
      onLeft();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          setConfirmAction(null);
          onUpdated();
        }
        setActionError(messages.errors[err.code]);
      } else {
        setActionError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnd = async () => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await client.endExchange(exchange.id, {
        expectedVersion: exchange.version,
        confirm: true,
        idempotencyKey: createIdempotencyKey(),
      });
      setConfirmAction(null);
      (onEnded ?? onLeft)();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          setConfirmAction(null);
          onUpdated();
        }
        setActionError(messages.errors[err.code]);
      } else {
        setActionError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setBusy(false);
    }
  };

  const formattedRevealAt = formatRevealDate(exchange.revealAt);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {showRevealSection && (
        <section
          className="nook-card"
          aria-labelledby="reveal-heading"
          style={{ display: "flex", flexDirection: "column", gap: "12px" }}
        >
          <h2
            id="reveal-heading"
            style={{ fontFamily: "var(--font-display)", margin: 0, fontSize: "20px" }}
          >
            {messages.exchange.revealHeading}
          </h2>

          {revealError && (
            <div className="nook-alert nook-alert-error" role="alert">
              {revealError}
            </div>
          )}

          {revealLoading && !reveal && (
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              {messages.app.loading}
            </p>
          )}

          {reveal && (
            <p
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: "18px",
                fontWeight: 600,
                color: "var(--accent-gold)",
              }}
            >
              {formatMessage(messages.exchange.giverLabel, {
                name: reveal.giverDisplayName,
              })}
            </p>
          )}

          {(!shouldFetchReveal || revealSealed) && !reveal && (
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              {formatMessage(messages.exchange.revealPending, {
                revealAt: formattedRevealAt,
              })}
            </p>
          )}
        </section>
      )}

      {(canLeave || canEnd) && (
        <section
          className="nook-card"
          style={{ display: "flex", flexDirection: "column", gap: "12px" }}
        >
          {actionError && (
            <div className="nook-alert nook-alert-error" role="alert">
              {actionError}
            </div>
          )}

          {confirmAction === null ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {canLeave && (
                <button
                  type="button"
                  className="nook-btn nook-btn-danger"
                  disabled={busy}
                  onClick={() => {
                    setActionError(null);
                    setConfirmAction("leave");
                  }}
                >
                  {messages.exchange.leaveAction}
                </button>
              )}

              {canEnd && (
                <button
                  type="button"
                  className="nook-btn nook-btn-danger"
                  disabled={busy}
                  onClick={() => {
                    setActionError(null);
                    setConfirmAction("end");
                  }}
                >
                  {messages.exchange.endAction}
                </button>
              )}
            </div>
          ) : (
            <div
              className="nook-alert nook-alert-error"
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              <p style={{ margin: 0 }}>
                {confirmAction === "leave"
                  ? messages.exchange.leaveConfirm
                  : messages.exchange.endConfirm}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button
                  type="button"
                  className="nook-btn nook-btn-danger"
                  disabled={busy}
                  onClick={() =>
                    void (confirmAction === "leave"
                      ? handleConfirmLeave()
                      : handleConfirmEnd())
                  }
                >
                  {busy
                    ? messages.app.saving
                    : confirmAction === "leave"
                      ? messages.exchange.leaveAction
                      : messages.exchange.endAction}
                </button>
                <button
                  type="button"
                  className="nook-btn"
                  disabled={busy}
                  onClick={() => setConfirmAction(null)}
                >
                  {messages.app.cancel}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
