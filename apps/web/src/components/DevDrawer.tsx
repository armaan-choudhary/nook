"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/auth/AuthContext";
import { PixelIconButton } from "@/components/PixelUI";
import { getMessages } from "@/i18n/messages";

export function DevDrawer() {
  const { isFixtureMode, userId, devAccounts, switchDevAccount } = useAuth();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const messages = getMessages();

  useEffect(() => {
    if (!open) return;
    selectRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!isFixtureMode || devAccounts.length === 0) {
    return null;
  }

  return (
    <div
      className={`nook-dev-container${open ? " is-open" : ""}`}
      style={{
        position: "fixed",
        right: "var(--space-3)",
        bottom: open
          ? "calc(76px + env(safe-area-inset-bottom, 0px))"
          : "calc(var(--space-3) + env(safe-area-inset-bottom, 0px))",
        zIndex: open ? 45 : 25,
      }}
    >
      {open ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Developer account switcher"
          className="nook-card nook-dev-panel"
          style={{
            padding: "14px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            minWidth: "14rem",
            maxWidth: "calc(100vw - 24px)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <strong style={{ fontSize: "12.5px", color: "var(--text-primary)" }}>
              {messages.auth.devAccountLabel}
            </strong>
            <PixelIconButton
              icon="close"
              aria-label={messages.app.close}
              onClick={() => {
                setOpen(false);
                requestAnimationFrame(() => triggerRef.current?.focus());
              }}
            />
          </div>
          <label className="nook-label">
            <span className="sr-only">{messages.auth.devAccountLabel}</span>
            <select
              ref={selectRef}
              aria-label={messages.auth.devAccountLabel}
              className="nook-select"
              style={{ width: "100%", fontSize: "16px" }}
              value={userId ?? ""}
              onChange={(e) => {
                if (e.target.value) {
                  void switchDevAccount(e.target.value);
                }
              }}
            >
              {devAccounts.map((acc) => (
                <option key={acc.userId} value={acc.userId}>
                  {acc.displayName}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          className="nook-dev-trigger"
          onClick={() => setOpen(true)}
          aria-label={messages.auth.devAccountLabel}
        >
          Dev
        </button>
      )}
    </div>
  );
}
