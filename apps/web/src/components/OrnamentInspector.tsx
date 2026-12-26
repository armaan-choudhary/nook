"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import { ArtAssetImage } from "@/art/fallbacks";
import {
  DEFAULT_SCENE_MANIFEST,
  findAsset,
  resolveArtLabel,
  type SceneManifest,
} from "@/art/manifest";
import { PixelDivider, PixelIcon, PixelModal } from "@/components/PixelUI";
import {
  SealedAttachmentKinds,
  WishMediaAttachmentsView,
} from "@/components/wishMedia/WishMediaAttachmentsView";
import type { OwnerOrnament, WishDetail } from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import { useServerClock } from "@/sync/useServerClock";
import "./OrnamentInspector.css";

export interface OrnamentInspectorProps {
  recipient?: string;
  treeId: string;
  treeVersion: number;
  ornament: OwnerOrnament;
  manifest?: SceneManifest;
  serverNowIso: string | null;
  onClose: () => void;
  onUpdated: () => void;
}

const SHAKE_HINTS = [
  "You hear the faint crinkle of ribbon and pine needles inside.",
  "It feels warm in your hands — like a quiet memory waiting for New Year.",
  "A soft chime echoes from beneath the wax seal.",
  "Smells faintly of cedarwood and winter cocoa.",
] as const;

const UNWRAP_SPARKS = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx / 24) * Math.PI * 2 + (idx % 3) * 0.12;
  const dist = 68 + (idx % 4) * 26;
  return {
    id: idx,
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist - 14),
    size: idx % 3 === 0 ? 7 : 5,
    delayMs: (idx % 5) * 28,
    color: idx % 2 === 0 ? "#EFC26D" : "#FFF6E2",
  };
});

function formatShortDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) {
    return iso;
  }
  return new Date(parsed).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function formatRevealDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) {
    return iso;
  }
  return new Date(parsed).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function pickShakeHint(ornamentId: string): string {
  let hash = 0;
  for (let i = 0; i < ornamentId.length; i += 1) {
    hash = (hash * 31 + ornamentId.charCodeAt(i)) % 997;
  }
  return SHAKE_HINTS[hash % SHAKE_HINTS.length] ?? SHAKE_HINTS[0];
}

export function OrnamentInspector({
  recipient,
  treeId,
  treeVersion,
  ornament,
  manifest = DEFAULT_SCENE_MANIFEST,
  serverNowIso,
  onClose,
  onUpdated,
}: OrnamentInspectorProps) {
  const { client } = useApi();
  const messages = getMessages();
  const clock = useServerClock(serverNowIso);

  const [wishDetail, setWishDetail] = useState<WishDetail | null>(null);
  const [loadingWish, setLoadingWish] = useState(false);
  const [opening, setOpening] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [shaking, setShaking] = useState(false);
  const [shakeHint, setShakeHint] = useState<string | null>(null);
  const [unwrapBurst, setUnwrapBurst] = useState(false);

  const onUpdatedRef = useRef(onUpdated);
  useEffect(() => {
    onUpdatedRef.current = onUpdated;
  });
  const loadedWishIdRef = useRef<string | null>(null);

  const busy = opening || removing;

  const countdown = clock.formatCountdown(ornament.revealAt);
  const canAttemptOpen = ornament.state !== "sealed" || countdown.isReached;

  const openAndMarkRead = useCallback(async () => {
    setOpening(true);
    setError(null);
    try {
      const detail = await client.getWish(treeId, ornament.wishId);
      const readRes = await client.markWishRead(
        treeId,
        ornament.wishId,
        createIdempotencyKey()
      );
      loadedWishIdRef.current = ornament.wishId;
      setWishDetail({
        ...detail,
        openedAt: readRes.openedAt ?? detail.openedAt,
      });
      setUnwrapBurst(true);
      onUpdatedRef.current();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "SEALED" || err.status === 423) {
          setError(messages.errors.SEALED);
        } else {
          setError(messages.errors[err.code]);
        }
      } else {
        setError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setOpening(false);
    }
  }, [client, messages, ornament.wishId, treeId]);

  useEffect(() => {
    // Keep freshly unwrapped stationery and its sparkle burst mounted when parent refreshes state to "opened".
    if (loadedWishIdRef.current === ornament.wishId && ornament.state === "opened") {
      return;
    }
    loadedWishIdRef.current = null;
    setWishDetail(null);
    setError(null);
    setConfirmRemove(false);
    setOpening(false);
    setRemoving(false);
    setShaking(false);
    setShakeHint(null);
    setUnwrapBurst(false);

    let cancelled = false;

    if (ornament.state === "opened") {
      setLoadingWish(true);
      void client
        .getWish(treeId, ornament.wishId)
        .then((detail) => {
          if (!cancelled) {
            loadedWishIdRef.current = ornament.wishId;
            setWishDetail(detail);
          }
        })
        .catch((err) => {
          if (cancelled) return;
          if (err instanceof ApiError) {
            setError(messages.errors[err.code]);
          } else {
            setError(messages.errors.TEMPORARILY_UNAVAILABLE);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoadingWish(false);
          }
        });
    } else if (ornament.state === "revealable") {
      setLoadingWish(true);
      void client
        .getWish(treeId, ornament.wishId)
        .then(async (detail) => {
          if (cancelled) return;
          const readRes = await client.markWishRead(
            treeId,
            ornament.wishId,
            createIdempotencyKey()
          );
          if (!cancelled) {
            loadedWishIdRef.current = ornament.wishId;
            setWishDetail({
              ...detail,
              openedAt: readRes.openedAt ?? detail.openedAt,
            });
            setUnwrapBurst(true);
            onUpdatedRef.current();
          }
        })
        .catch((err) => {
          if (cancelled) return;
          if (err instanceof ApiError) {
            setError(
              err.code === "SEALED" || err.status === 423
                ? messages.errors.SEALED
                : messages.errors[err.code]
            );
          } else {
            setError(messages.errors.TEMPORARILY_UNAVAILABLE);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoadingWish(false);
          }
        });
    } else {
      setLoadingWish(false);
    }

    return () => {
      cancelled = true;
    };
  }, [client, messages, ornament.id, ornament.state, ornament.wishId, treeId]);

  const handleRemoveOrnament = async () => {
    if (busy) return;
    setRemoving(true);
    setError(null);
    try {
      await client.deleteOrnament(treeId, ornament.id, treeVersion);
      onUpdatedRef.current();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          setConfirmRemove(false);
          setError(messages.errors.VERSION_CONFLICT);
          onUpdatedRef.current();
        } else {
          setError(messages.errors[err.code]);
        }
      } else {
        setError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setRemoving(false);
    }
  };

  const handleShakeEnvelope = () => {
    setShaking(false);
    window.requestAnimationFrame(() => {
      setShaking(true);
      setShakeHint(pickShakeHint(ornament.id));
    });
  };

  const ornamentAsset =
    findAsset(manifest, ornament.styleId) ??
    findAsset(manifest, `ornament.${ornament.styleId}`) ??
    manifest.assets.find((asset) => asset.kind === "ornament");
  const artLabel = ornamentAsset
    ? resolveArtLabel(ornamentAsset.labelKey, messages)
    : ornament.styleId;

  const senderDisplay =
    wishDetail !== null
      ? wishDetail.isAnonymous || !wishDetail.senderLabel
        ? messages.wish.anonymousSender
        : wishDetail.senderLabel
      : ornament.isAnonymous || !ornament.senderLabel
        ? messages.wish.anonymousSender
        : ornament.senderLabel;

  const arrivedDate = formatShortDate(ornament.createdAt);
  const shortRevealDate = formatRevealDate(ornament.revealAt);
  const showStationery =
    wishDetail !== null ||
    (ornament.state === "revealable" && loadingWish) ||
    ornament.state === "opened";

  const removeActionLabel =
    ornament.state === "opened" || wishDetail !== null
      ? "Remove ornament"
      : messages.wish.removeOrnamentAction;

  return (
    <PixelModal
      className={`nook-letter-shell${showStationery ? " is-stationery" : ""}`}
      labelledBy="ornament-inspector-title"
      onClose={onClose}
      closeDisabled={busy}
      closeLabel={messages.app.close}
    >
        {showStationery ? (
          <article
            className={`nook-stationery-card ${
              unwrapBurst ? "nook-stationery-card--unwrapping" : ""
            }`}
          >
            {unwrapBurst && (
              <div className="nook-unwrap-burst" aria-hidden="true">
                {UNWRAP_SPARKS.map((spark) => (
                  <span
                    key={spark.id}
                    className="nook-unwrap-spark"
                    style={
                      {
                        width: `${spark.size}px`,
                        height: `${spark.size}px`,
                        animationDelay: `${spark.delayMs}ms`,
                        "--tx": `${spark.tx}px`,
                        "--ty": `${spark.ty}px`,
                        "--spark-color": spark.color,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>
            )}
            <div className="nook-stationery-card__top">
              <div className="nook-stationery-card__crest">
                {ornamentAsset ? (
                  <ArtAssetImage
                    asset={ornamentAsset}
                    basePath={manifest.basePath}
                    alt={artLabel}
                    decorative
                    className="nook-stationery-card__sprite"
                  />
                ) : null}
                <span className="nook-stationery-card__seal">
                  {messages.wish.openedBadge}
                </span>
              </div>

            </div>

            <h2 id="ornament-inspector-title" className="nook-envelope-card__from">
              {senderDisplay}
            </h2>

            {loadingWish && !wishDetail ? (
              <p
                style={{
                  margin: 0,
                  color: "var(--muted-on-paper)",
                  fontFamily: "var(--font-serif)",
                }}
              >
                {messages.app.loading}
              </p>
            ) : wishDetail ? (
              <div className="nook-stationery-card__note">
                <p className="nook-stationery-card__message">{wishDetail.text}</p>
                <p className="nook-stationery-card__signature">— {senderDisplay}</p>
                {wishDetail.wishId === ornament.wishId && (
                  <WishMediaAttachmentsView
                    treeId={treeId}
                    wishId={wishDetail.wishId}
                    attachments={wishDetail.attachments}
                    letter={ornamentAsset ? {
                      kind: "letter",
                      text: wishDetail.text,
                      to: recipient,
                      from: wishDetail.isAnonymous || ornament.isAnonymous
                        ? undefined : wishDetail.senderLabel ?? undefined,
                      ornament: manifest.basePath + "/" + ornamentAsset.file,
                    } : undefined}
                  />
                )}
              </div>
            ) : null}

            {error ? (
              <div className="nook-alert nook-alert-error" role="alert">
                {error}
              </div>
            ) : null}

            {!wishDetail && !loadingWish && canAttemptOpen ? (
              <div>
                <button
                  type="button"
                  className="nook-stationery-btn"
                  onClick={() => void openAndMarkRead()}
                  disabled={busy}
                >
                  {messages.wish.openWishAction}
                </button>
              </div>
            ) : null}

            <PixelDivider className="nook-envelope-card__divider" />
            {arrivedDate && (
              <p className="nook-stationery-card__date">
                Hung on your tree · {arrivedDate}
              </p>
            )}

            {!confirmRemove ? (
              <div className="nook-stationery-card__controls">
                <button
                  type="button"
                  className="nook-stationery-btn nook-stationery-btn--primary"
                  onClick={onClose}
                  disabled={busy}
                >
                  Back to tree
                </button>
                <button
                  type="button"
                  className="nook-stationery-btn nook-stationery-btn--ghost"
                  onClick={() => {
                    setError(null);
                    setConfirmRemove(true);
                  }}
                  disabled={busy}
                >
                  {removeActionLabel}
                </button>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                  padding: "12px",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid rgba(184, 50, 63, 0.35)",
                  background: "rgba(184, 50, 63, 0.08)",
                }}
              >
                <p style={{ margin: 0, fontSize: "13.5px" }}>
                  {messages.wish.removeConfirm}
                </p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="nook-stationery-btn nook-stationery-btn--danger"
                    onClick={() => void handleRemoveOrnament()}
                    disabled={busy}
                  >
                    {removeActionLabel}
                  </button>
                  <button
                    type="button"
                    className="nook-stationery-btn"
                    onClick={() => setConfirmRemove(false)}
                    disabled={busy}
                  >
                    {messages.app.cancel}
                  </button>
                </div>
              </div>
            )}
          </article>
        ) : (
          <section
            className={`nook-envelope-card ${
              shaking ? "nook-envelope-card--shaking" : ""
            }`}
            onAnimationEnd={() => setShaking(false)}
          >
            <div className="nook-envelope-card__sprite-wrap">
              {ornamentAsset ? (
                <ArtAssetImage
                  asset={ornamentAsset}
                  basePath={manifest.basePath}
                  alt={artLabel}
                  decorative
                  className="nook-envelope-card__sprite"
                />
              ) : null}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <h2 id="ornament-inspector-title" className="nook-envelope-card__from">
                From {senderDisplay}
              </h2>
              {arrivedDate && (
                <p className="nook-envelope-card__meta tabular-nums">
                  {messages.wish.sealedBadge} · Arrived {arrivedDate}
                </p>
              )}
            </div>

            <div className="nook-envelope-card__countdown">
              <PixelIcon name="locked" />
              <span>
                {canAttemptOpen
                  ? messages.wish.revealableBadge
                  : formatMessage(messages.wish.sealedUntil, {
                      countdown: countdown.text,
                      revealAt: shortRevealDate,
                    })}
              </span>
            </div>

            <SealedAttachmentKinds kinds={ornament.attachmentKinds} variant="envelope" />

            {shakeHint && <p className="nook-envelope-card__hint">{shakeHint}</p>}

            {error ? (
              <div className="nook-alert nook-alert-error" role="alert">
                {error}
              </div>
            ) : null}

            <div className="nook-envelope-card__actions">
              {canAttemptOpen ? (
                <button
                  type="button"
                  className="nook-btn nook-btn-gold"
                  onClick={() => void openAndMarkRead()}
                  disabled={busy}
                >
                  {messages.wish.openWishAction}
                </button>
              ) : (
                <button
                  type="button"
                  className="nook-btn nook-btn-gold"
                  onClick={handleShakeEnvelope}
                  disabled={busy}
                >
                  <PixelIcon name="sparkle" />
                  <span>Shake envelope</span>
                </button>
              )}
            </div>

            <PixelDivider className="nook-envelope-card__divider" />
            <div className="nook-envelope-card__footer">
              {!confirmRemove ? (
                <button
                  type="button"
                  className="nook-btn nook-btn-ghost"
                  style={{ fontSize: "12.5px", color: "var(--text-muted)" }}
                  onClick={() => {
                    setError(null);
                    setConfirmRemove(true);
                  }}
                  disabled={busy}
                >
                  {messages.wish.removeOrnamentAction}
                </button>
              ) : (
                <div
                  className="nook-alert nook-alert-error"
                  style={{
                    width: "100%",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    textAlign: "left",
                  }}
                >
                  <p style={{ margin: 0 }}>{messages.wish.removeConfirm}</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <button
                      type="button"
                      className="nook-btn nook-btn-danger"
                      onClick={() => void handleRemoveOrnament()}
                      disabled={busy}
                    >
                      {messages.wish.removeOrnamentAction}
                    </button>
                    <button
                      type="button"
                      className="nook-btn"
                      onClick={() => setConfirmRemove(false)}
                      disabled={busy}
                    >
                      {messages.app.cancel}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
    </PixelModal>
  );
}
