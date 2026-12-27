"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PixelIconButton } from "@/components/PixelUI";
import { getMessages } from "@/i18n/messages";
import "./NightGlassDrawer.css";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(dialog: HTMLElement) {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => !element.closest('dialog:not([open]), [hidden], [inert], [aria-hidden="true"]'),
  );
}

export interface NightGlassDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  headerLeft?: ReactNode;
  headerAction?: ReactNode;
  closeDisabled?: boolean;
  panelVariant?: "starlight" | "letter" | "exchange" | "frost" | "customize";
  className?: string;
  titleIcon?: ReactNode;
  children: ReactNode;
}

export function NightGlassDrawer({
  open,
  onClose,
  title,
  headerLeft,
  headerAction,
  closeDisabled = false,
  panelVariant = "frost",
  className,
  titleIcon,
  children,
}: NightGlassDrawerProps) {
  const messages = getMessages();
  const titleId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  const [present, setPresent] = useState(open);

  const requestClose = () => {
    if (closeDisabled || !open) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && dialogRef.current?.contains(active)) {
      active.blur();
    }
    onCloseRef.current();
  };
  const requestCloseRef = useRef(requestClose);
  const isClosing = !open && present;
  useEffect(() => {
    onCloseRef.current = onClose;
    closeDisabledRef.current = closeDisabled;
    requestCloseRef.current = requestClose;
  });

  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => {
        setPresent(true);
      }, 0);
      return () => window.clearTimeout(id);
    }
    if (!present) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && dialogRef.current?.contains(active)) {
      active.blur();
    }
    const timer = window.setTimeout(() => setPresent(false), 180);
    return () => window.clearTimeout(timer);
  }, [open, present]);

  useEffect(() => {
    if (!open || !present) return;
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = dialogRef.current;
    dialog?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (dialog?.querySelector("dialog[open]")) return;
      if (event.target instanceof Element && event.target.closest("dialog[open]")) return;
      if (event.key === "Escape" && !closeDisabledRef.current) {
        if (event.target instanceof Element && event.target.closest(".nook-ss-form select")) {
          dialog?.focus();
          return;
        }
        requestCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = getFocusableElements(dialog);
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open, present]);

  if (!present) {
    return null;
  }

  return (
    <>
      <div
        aria-hidden="true"
        className={isClosing ? "nook-drawer-scrim is-closing" : "nook-drawer-scrim"}
        onClick={requestClose}
      />
      <aside
        ref={dialogRef}
        className={["nook-drawer nook-panel", `is-${panelVariant}`, className, isClosing ? "is-closing" : ""].filter(Boolean).join(" ")}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-hidden={isClosing || undefined}
        inert={isClosing || undefined}
        tabIndex={-1}
      >
        <header className="nook-drawer__header">
          <div className="nook-drawer__title-group">
            {headerLeft}
            {titleIcon ? <span className="nook-drawer__title-icon">{titleIcon}</span> : null}
            <h2 id={titleId} className="nook-drawer__title">{title}</h2>
          </div>
          <div className="nook-drawer__header-right">
            {headerAction}
            <PixelIconButton
              icon="close"
              aria-label={messages.app.close}
              onClick={requestClose}
              disabled={closeDisabled}
            />
          </div>
        </header>
        <div className="nook-drawer__body">{children}</div>
      </aside>
    </>
  );
}
