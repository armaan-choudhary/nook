"use client";

import { useEffect, useState } from "react";
import { Keepsake } from "@/keepsakes/Keepsake";
import type { Card } from "@/keepsakes/templates";
import type { Insert } from "@/keepsakes/render";
import { useApi } from "@/api/ApiProvider";
import { PixelButton, PixelIcon } from "@/components/PixelUI";
import type { WishAttachmentDescriptor, WishMediaKind } from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import {
  formatBytes,
  formatDurationMs,
  getWishMediaKindLabel,
  getWishMediaLetterCaption,
} from "./validation";
import "./WishMedia.css";

export function SealedAttachmentKinds({
  kinds,
  variant = "envelope",
}: {
  kinds: WishMediaKind[] | undefined;
  variant?: "envelope" | "row";
}) {
  const { wishMedia } = getMessages();
  if (!kinds || kinds.length === 0) return null;

  const uniqueLabels = Array.from(new Set(kinds.map(getWishMediaKindLabel)));
  const ariaLabel = formatMessage(wishMedia.sealedIncludes, {
    kinds: uniqueLabels.join(", "),
  });

  if (variant === "row") {
    return (
      <span className="wm-row-kinds" aria-label={ariaLabel}>
        {uniqueLabels.map((label) => (
          <span key={label} className="wm-row-kind-tag">
            {label}
          </span>
        ))}
      </span>
    );
  }

  return (
    <div className="wm-sealed-kinds" aria-label={ariaLabel}>
      {uniqueLabels.map((label) => (
        <span key={label} className="wm-sealed-pill">
          <PixelIcon name="sparkle" size={24} />
          <span>{label}</span>
        </span>
      ))}
    </div>
  );
}

export interface WishMediaAttachmentsViewProps {
  treeId: string;
  wishId: string;
  attachments?: WishAttachmentDescriptor[];
  letter?: Extract<Card, {kind: "letter"}>;
}

interface AttachmentLoadState {
  status: "loading" | "ready" | "error";
  readUrl?: string;
}

const emptyAttachments: WishAttachmentDescriptor[] = [];

export function WishMediaAttachmentsView({
  treeId,
  wishId,
  attachments = emptyAttachments,
  letter,
}: WishMediaAttachmentsViewProps) {
  const { client } = useApi();
  const { wishMedia } = getMessages();
  const [attempt, setAttempt] = useState(0);
  const [states, setStates] = useState<Record<string, AttachmentLoadState>>({});
  const [expanded, setExpanded] = useState<{ url: string; label: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    const release = (url: string) => {
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    };
    const initial: Record<string, AttachmentLoadState> = {};
    for (const att of attachments) {
      initial[att.id] = { status: "loading" };
    }
    setStates(initial);
    setExpanded(null);

    for (const att of attachments) {
      void client
        .getWishAttachmentReadUrl(treeId, wishId, att.id)
        .then((res) => {
          if (cancelled) return release(res.readUrl);
          objectUrls.push(res.readUrl);
          setStates((prev) => ({
            ...prev,
            [att.id]: { status: "ready", readUrl: res.readUrl },
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setStates((prev) => ({
            ...prev,
            [att.id]: { status: "error" },
          }));
        });
    }

    return () => {
      cancelled = true;
      objectUrls.forEach(release);
    };
  }, [attachments, client, treeId, wishId, attempt]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setExpanded(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [expanded]);

  const media: Insert[] = [];
  for (const att of attachments) {
    const item = states[att.id];
    if (item?.status === "ready" && item.readUrl && att.kind !== "voiceNote") {
      media.push({kind: att.kind, url: item.readUrl});
    }
  }
  const visuals = attachments.filter(a => a.kind !== "voiceNote");
  const complete = visuals.length === media.length;
  const keepsake = letter && complete && (letter.text.trim() || media.length > 0) ? (
    <Keepsake card={letter} media={media} voice={attachments.some(a => a.kind === "voiceNote")} />
  ) : null;
  if (attachments.length === 0) return keepsake;

  return (
    <div className="wm-viewer" aria-label={wishMedia.attachmentsHeading}>
      <p className="wm-viewer__heading">{wishMedia.attachmentsHeading}</p>

      {attachments.map((att) => {
        const label = getWishMediaKindLabel(att.kind);
        const heading = getWishMediaLetterCaption(att.kind);
        const state = states[att.id] ?? { status: "loading" };
        const metaParts = [formatBytes(att.sizeBytes)];
        if (att.durationMs !== undefined) {
          metaParts.push(formatDurationMs(att.durationMs));
        }

        return (
          <div key={att.id} className="wm-viewer-item">
            <div className="wm-viewer-item__head">
              <span>{heading}</span>
              <span className="tabular-nums">{metaParts.join(" · ")}</span>
            </div>

            {state.status === "loading" ? (
              <p className="wm-viewer-status">{wishMedia.attachmentsLoading}</p>
            ) : state.status === "error" || !state.readUrl ? (
              <p className="wm-viewer-status" role="alert">
                {wishMedia.attachmentsUnavailable}
              </p>
            ) : att.kind === "voiceNote" ? (
              <>
                <audio
                  controls
                  preload="none"
                  src={state.readUrl}
                  className="wm-audio"
                  aria-label={label}
                />
                <span className="wm-hint">{wishMedia.voiceNoAutoplay}</span>
              </>
            ) : (
              <button
                type="button"
                className="wm-viewer-thumb-btn"
                aria-label={`${wishMedia.openPreview}: ${label}`}
                onClick={() => setExpanded({ url: state.readUrl!, label })}
              >
                <img src={state.readUrl} alt={`${label} attachment`} className="wm-viewer-img" />
              </button>
            )}
          </div>
        );
      })}

      {attachments.some(att => states[att.id]?.status === "error") && (
        <PixelButton onClick={() => setAttempt(n => n + 1)}>Retry attachments</PixelButton>
      )}
      {keepsake}
      {expanded && (
        <div
          className="wm-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={expanded.label}
          onClick={() => setExpanded(null)}
        >
          <img
            src={expanded.url}
            alt={`${expanded.label} full preview`}
            onClick={(event) => event.stopPropagation()}
          />
          <PixelButton type="button" onClick={() => setExpanded(null)}>
            {wishMedia.closePreview}
          </PixelButton>
        </div>
      )}
    </div>
  );
}
