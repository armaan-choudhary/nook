"use client";

import { Keepsake } from "@/keepsakes/Keepsake";
import type { TreeInput } from "@/keepsakes/tree";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import { PixelDivider, PixelIcon, PixelModal } from "@/components/PixelUI";
import type { TreeSummary } from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import "./ShareTreeModal.css";

export interface ShareTreeModalProps {
  scene: TreeInput;
  season: string;
  open: boolean;
  tree: TreeSummary;
  initialShareUrl?: string | null;
  onClose: () => void;
  onTreeUpdated: (update: {
    shareActive: boolean;
    shareExpiresAt: string | null;
    version: number;
    shareUrl?: string | null;
  }) => void;
  onRefreshTree?: () => void | Promise<void>;
  onCopied?: () => void;
}

function toAbsoluteShareUrl(url: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("/") && typeof window !== "undefined") {
    return `${window.location.origin}${url}`;
  }
  return url;
}

export function ShareTreeModal({
  scene, season,
  open,
  tree,
  initialShareUrl = null,
  onClose,
  onTreeUpdated,
  onRefreshTree,
  onCopied,
}: ShareTreeModalProps) {
  const { client } = useApi();
  const messages = getMessages();

  const [shareUrl, setShareUrl] = useState<string | null>(initialShareUrl);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoIssuedRef = useRef<string | null>(null);

  const ensureShareLink = useCallback(async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const res = await client.issueTreeLink(tree.id, {
        expectedVersion: tree.version,
        idempotencyKey: createIdempotencyKey(),
      });
      setShareUrl(res.shareUrl);
      onTreeUpdated({
        shareActive: true,
        shareExpiresAt: res.expiresAt,
        version: res.version,
        shareUrl: res.shareUrl,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          void onRefreshTree?.();
        }
        setError(messages.errors[err.code]);
      } else {
        setError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setBusy(false);
    }
  }, [client, messages.errors, onRefreshTree, onTreeUpdated, tree.id, tree.version]);

  useEffect(() => {
    setShareUrl(initialShareUrl);
    setCopied(false);
    setError(null);
    if (!open) {
      autoIssuedRef.current = null;
      return;
    }
    if (initialShareUrl) return;
    if (autoIssuedRef.current === tree.id) return;
    autoIssuedRef.current = tree.id;
    void ensureShareLink();
  }, [ensureShareLink, initialShareUrl, open, tree.id]);

  if (!open) {
    return null;
  }

  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const displayShareUrl = toAbsoluteShareUrl(shareUrl);

  const handleCopy = async () => {
    if (!displayShareUrl || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(displayShareUrl);
      setCopied(true);
      onCopied?.();
    } catch {
      setError(messages.errors.TEMPORARILY_UNAVAILABLE);
    }
  };

  const handleNativeShare = async () => {
    if (!displayShareUrl || !canNativeShare) return;
    try {
      await navigator.share({
        title: messages.app.name,
        text: "Hang a wish on my Nook tree!",
        url: displayShareUrl,
      });
    } catch {
      // User cancelled native share sheet.
    }
  };

  const formattedExpiry = tree.shareExpiresAt
    ? new Date(tree.shareExpiresAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <PixelModal labelledBy="share-tree-modal-title" onClose={onClose} closeDisabled={busy} closeLabel={messages.app.close} className="share-tree-modal">
        <div className="pixel-modal__header">
          <h2 id="share-tree-modal-title" className="pixel-modal__title">
            {messages.share.title}
          </h2>
        </div>
        <PixelDivider />

        <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.55, color: "var(--text-secondary)" }}>
          {messages.share.description}
        </p>

        {error && (
          <div className="nook-alert nook-alert-error" role="alert">
            {error}
          </div>
        )}

        <Keepsake card={{kind:"portrait",tree:scene,name:tree.displayName,season}} />
        {displayShareUrl && tree.shareActive && !busy && <Keepsake card={{kind:"invitation",tree:scene,name:tree.displayName,season}} />}
        {displayShareUrl ? (
          <>
            <div className="share-tree-modal__link-group">
              <input
                type="text"
                readOnly
                className="nook-input"
                value={displayShareUrl}
                aria-label={messages.tree.shareTreeAction}
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className="share-tree-modal__actions">
                <button
                  type="button"
                  className="nook-btn nook-btn-primary"
                  onClick={() => void handleCopy()}
                  disabled={busy}
                >
                  {copied ? (
                    <>
                      <PixelIcon name="check" />
                      <span>{messages.share.copied}</span>
                    </>
                  ) : (
                    messages.share.copyLink
                  )}
                </button>
                {canNativeShare && (
                  <button
                    type="button"
                    className="nook-btn"
                    onClick={() => void handleNativeShare()}
                    disabled={busy}
                  >
                    {messages.share.nativeShare}
                  </button>
                )}
              </div>
            </div>

            {formattedExpiry && (
              <p className="share-tree-modal__expiry tabular-nums">
                {formatMessage(messages.share.expiresNotice, { date: formattedExpiry })}
              </p>
            )}
          </>
        ) : busy ? (
          <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary)" }} role="status">
            {messages.app.loading}
          </p>
        ) : (
          <div className="share-tree-modal__actions">
            <button
              type="button"
              className="nook-btn nook-btn-primary"
              onClick={() => void ensureShareLink()}
            >
              {messages.app.retry}
            </button>
          </div>
        )}
    </PixelModal>
  );
}
