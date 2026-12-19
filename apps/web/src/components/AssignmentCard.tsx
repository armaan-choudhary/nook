"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import type { AssignmentResponse, ExchangeDetail } from "@/contracts/api";
import { getMessages } from "@/i18n/messages";

export interface AssignmentCardProps {
  exchange: ExchangeDetail;
  onUpdated: () => void;
}

export function AssignmentCard({ exchange, onUpdated }: AssignmentCardProps) {
  const { client } = useApi();
  const messages = getMessages();

  const [assignment, setAssignment] = useState<AssignmentResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isVisiblePhase =
    exchange.phase === "drawn" ||
    exchange.phase === "paused" ||
    exchange.phase === "revealed";
  const isPaused = exchange.phase === "paused";

  const requestRef = useRef(0);

  useEffect(() => () => {
    requestRef.current += 1;
  }, []);

  const loadAssignment = useCallback(async () => {
    if (!isVisiblePhase || isPaused) {
      requestRef.current += 1;
      setAssignment(null);
      return;
    }
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const res = await client.getAssignment(exchange.id);
      if (request !== requestRef.current) return;
      setAssignment(res);
      setError(null);
    } catch (err) {
      if (request !== requestRef.current) return;
      setAssignment(null);
      if (err instanceof ApiError) {
        if (err.code === "GROUP_PAUSED") {
          setError(messages.errors.GROUP_PAUSED);
          onUpdated();
        } else {
          setError(messages.errors[err.code]);
        }
      } else {
        setError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [client, exchange.id, isPaused, isVisiblePhase, messages, onUpdated]);

  useEffect(() => {
    setError(null);
    if (!isVisiblePhase || isPaused) {
      setAssignment(null);
      setLoading(false);
      return;
    }
    void loadAssignment();
  }, [exchange.id, exchange.phase, exchange.version, isPaused, isVisiblePhase, loadAssignment]);

  if (!isVisiblePhase) {
    return null;
  }

  const handleAssignmentAction = async (action: "lock" | "purchase") => {
    if (!assignment || busy || isPaused) return;
    setBusy(true);
    setError(null);
    const payload = {
      expectedVersion: assignment.groupVersion,
      assignmentRevision: assignment.assignmentRevision,
      idempotencyKey: createIdempotencyKey(),
    };

    try {
      const updated =
        action === "lock"
          ? await client.lockAssignment(exchange.id, payload)
          : await client.markPurchased(exchange.id, payload);
      setAssignment(updated);
      onUpdated();
    } catch (err) {
      if (err instanceof ApiError) {
        if (
          err.code === "ASSIGNMENT_CHANGED" ||
          err.code === "VERSION_CONFLICT" ||
          err.code === "GROUP_PAUSED" ||
          err.code === "RESOURCE_UNAVAILABLE" ||
          err.code === "SIGN_IN_REQUIRED"
        ) {
          setAssignment(null);
          setError(messages.errors[err.code]);
          onUpdated();
          if (err.code === "VERSION_CONFLICT" || err.code === "ASSIGNMENT_CHANGED") {
            void loadAssignment();
          }
        } else {
          setError(messages.errors[err.code]);
        }
      } else {
        setError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setBusy(false);
    }
  };

  const canLock = Boolean(
    !isPaused &&
      assignment &&
      !assignment.locked &&
      exchange.allowedActions.includes("lock")
  );
  const canPurchase = Boolean(
    !isPaused &&
      assignment &&
      assignment.locked &&
      !assignment.purchased &&
      exchange.allowedActions.includes("purchase")
  );

  return (
    <section
      className="nook-card"
      aria-labelledby="assignment-heading"
      style={{ display: "flex", flexDirection: "column", gap: "16px" }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
        }}
      >
        <h2
          id="assignment-heading"
          style={{ fontFamily: "var(--font-display)", margin: 0, fontSize: "20px" }}
        >
          {messages.exchange.assignmentHeading}
        </h2>

        {assignment && !isPaused && (
          <div style={{ display: "flex", gap: "8px" }}>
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

      {isPaused && (
        <div className="nook-alert nook-alert-error" role="status">
          {messages.exchange.pausedBanner}
        </div>
      )}

      {error && (
        <div className="nook-alert nook-alert-error" role="alert">
          {error}
        </div>
      )}

      {!isPaused && loading && !assignment && (
        <p style={{ margin: 0, color: "var(--text-secondary)" }}>
          {messages.app.loading}
        </p>
      )}

      {!isPaused && assignment && (
        <>
          {assignment.needsReview && (
            <div className="nook-alert" role="status">
              {messages.exchange.needsReviewBanner}
            </div>
          )}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              padding: "14px 16px",
              borderRadius: "var(--radius-md)",
              background: "var(--surface-card)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <p
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: "20px",
                fontWeight: 600,
                color: "var(--accent-gold)",
              }}
            >
              {assignment.recipientDisplayName}
            </p>

            <dl
              style={{
                margin: 0,
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              {assignment.recipientWishlist.ideas && (
                <div>
                  <dt style={{ color: "var(--text-muted)", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                    {messages.exchange.ideasLabel}
                  </dt>
                  <dd style={{ margin: "3px 0 0", whiteSpace: "pre-wrap" }}>
                    {assignment.recipientWishlist.ideas}
                  </dd>
                </div>
              )}

              {assignment.recipientWishlist.dislikes && (
                <div>
                  <dt style={{ color: "var(--text-muted)", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                    {messages.exchange.dislikesLabel}
                  </dt>
                  <dd style={{ margin: "3px 0 0", whiteSpace: "pre-wrap" }}>
                    {assignment.recipientWishlist.dislikes}
                  </dd>
                </div>
              )}

              {assignment.recipientWishlist.city && (
                <div>
                  <dt style={{ color: "var(--text-muted)", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                    City
                  </dt>
                  <dd style={{ margin: "3px 0 0" }}>
                    {assignment.recipientWishlist.city}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {(canLock || canPurchase) && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {canLock && (
                <button
                  type="button"
                  className="nook-btn nook-btn-primary"
                  disabled={busy || isPaused}
                  onClick={() => void handleAssignmentAction("lock")}
                >
                  {busy ? messages.app.saving : messages.exchange.lockAction}
                </button>
              )}

              {canPurchase && (
                <button
                  type="button"
                  className="nook-btn nook-btn-gold"
                  disabled={busy || isPaused}
                  onClick={() => void handleAssignmentAction("purchase")}
                >
                  {busy ? messages.app.saving : messages.exchange.purchaseAction}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
