"use client";

import { useState } from "react";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import type { ExchangeDetail } from "@/contracts/api";
import { getMessages } from "@/i18n/messages";

export interface ExchangeDrawControlsProps {
  exchange: ExchangeDetail;
  onDrawn: () => void;
}

export function ExchangeDrawControls({
  exchange,
  onDrawn,
}: ExchangeDrawControlsProps) {
  const { client } = useApi();
  const messages = getMessages();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!exchange.allowedActions.includes("draw")) {
    return null;
  }

  const handleDraw = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await client.drawExchange(exchange.id, {
        expectedVersion: exchange.version,
        idempotencyKey: createIdempotencyKey(),
      });
      onDrawn();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "DRAW_IMPOSSIBLE") {
          setError(messages.exchange.drawImpossible);
        } else if (err.code === "VERSION_CONFLICT") {
          setError(messages.errors.VERSION_CONFLICT);
          onDrawn();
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

  return (
    <section
      className="nook-card"
      aria-labelledby="draw-controls-heading"
      style={{ display: "flex", flexDirection: "column", gap: "14px" }}
    >
      <h2
        id="draw-controls-heading"
        style={{ fontFamily: "var(--font-display)", margin: 0, fontSize: "20px" }}
      >
        {messages.exchange.drawAction}
      </h2>

      {error && (
        <div className="nook-alert nook-alert-error" role="alert">
          {error}
        </div>
      )}

      <div>
        <button
          type="button"
          className="nook-btn nook-btn-primary"
          disabled={busy}
          onClick={() => void handleDraw()}
        >
          {busy ? messages.app.saving : messages.exchange.drawAction}
        </button>
      </div>
    </section>
  );
}
