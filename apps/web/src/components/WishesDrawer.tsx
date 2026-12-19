"use client";

import { ArtAssetImage } from "@/art/fallbacks";
import { findAsset, resolveArtLabel, type SceneManifest } from "@/art/manifest";
import { NightGlassDrawer } from "@/components/NightGlassDrawer";
import { PixelBadge, PixelIcon, PixelPanel } from "@/components/PixelUI";
import { SealedAttachmentKinds } from "@/components/wishMedia/WishMediaAttachmentsView";
import type { OwnerOrnament } from "@/contracts/api";
import { getMessages } from "@/i18n/messages";
import "./WishesDrawer.css";

export interface WishesDrawerProps {
  open: boolean;
  ornaments: OwnerOrnament[];
  manifest: SceneManifest;
  seasonRevealAt?: string | null;
  onClose: () => void;
  onSelectOrnament: (id: string) => void;
  onHoverOrnament: (id: string | null) => void;
  onShareTree?: () => void;
}

function formatShortDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function resolveOrnamentAsset(manifest: SceneManifest, styleId: string) {
  return (
    findAsset(manifest, styleId) ??
    findAsset(manifest, `ornament.${styleId}`) ??
    manifest.assets.find((asset) => asset.kind === "ornament")
  );
}

export function WishesDrawer({
  open,
  ornaments,
  manifest,
  seasonRevealAt,
  onClose,
  onSelectOrnament,
  onHoverOrnament,
  onShareTree,
}: WishesDrawerProps) {
  const messages = getMessages();

  const readyOrnaments = ornaments.filter((o) => o.state === "revealable");
  const openedOrnaments = ornaments.filter((o) => o.state === "opened");
  const sealedOrnaments = ornaments.filter((o) => o.state === "sealed");

  const revealDateLabel = formatShortDate(
    sealedOrnaments[0]?.revealAt ?? seasonRevealAt ?? ""
  );

  const renderWishRow = (ornament: OwnerOrnament) => {
    const asset = resolveOrnamentAsset(manifest, ornament.styleId);
    const artLabel = asset
      ? resolveArtLabel(asset.labelKey, messages)
      : ornament.styleId;
    const senderName =
      ornament.isAnonymous || !ornament.senderLabel
        ? messages.wish.anonymousSender
        : ornament.senderLabel;
    const arrivedLabel = formatShortDate(ornament.createdAt);
    const isReady = ornament.state === "revealable";
    const isSealed = ornament.state === "sealed";

    return (
      <li key={ornament.id}>
        <button
          type="button"
          className={`nook-wish-row ${isReady ? "nook-wish-row--ready" : ""}`}
          onClick={() => {
            onHoverOrnament(null);
            onSelectOrnament(ornament.id);
          }}
          onMouseEnter={() => onHoverOrnament(ornament.id)}
          onMouseLeave={() => onHoverOrnament(null)}
          onFocus={() => onHoverOrnament(ornament.id)}
          onBlur={() => onHoverOrnament(null)}
        >
          <span className="nook-wish-row__left">
            <span className="nook-wish-row__frame">
              {asset ? (
                <ArtAssetImage
                  asset={asset}
                  basePath={manifest.basePath}
                  alt={artLabel}
                  decorative
                  className={`nook-wish-row__sprite ${isSealed ? "nook-wish-row__sprite--sealed" : ""
                    }`}
                />
              ) : null}
            </span>
            <span className="nook-wish-row__meta">
              <span className="nook-wish-row__sender">{senderName}</span>
              <span className="nook-wish-row__date">
                {isReady
                  ? "Unwraps now"
                  : arrivedLabel
                    ? `Arrived ${arrivedLabel}`
                    : artLabel}
              </span>
              <SealedAttachmentKinds kinds={ornament.attachmentKinds} variant="row" />
            </span>
          </span>

          {isReady ? (
            <PixelBadge variant="gold" aria-label="Ready to open">
              <PixelIcon name="unlocked" />
              <span>Open</span>
            </PixelBadge>
          ) : isSealed ? (
            <span className="nook-wish-row__status" aria-label={messages.wish.sealedBadge}><PixelIcon name="locked" /></span>
          ) : (
            <span className="nook-wish-row__status" aria-label={messages.wish.openedBadge}><PixelIcon name="check" /></span>
          )}
        </button>
      </li>
    );
  };

  return (
    <NightGlassDrawer open={open} onClose={onClose} title="Wishes" titleIcon={<PixelIcon name="wish-sealed" size={32} />} panelVariant="starlight">
      <section
        id="accessible-tree-list"
        className="nook-wishes-list"
        aria-label="Wishes"
        tabIndex={-1}
      >
        {ornaments.length === 0 ? (
          <PixelPanel variant="starlight" as="div" className="nook-wishes-empty">
            <p className="nook-wishes-empty__text">
              {messages.tree.emptyOwnerHint}
            </p>
            {onShareTree && (
              <button
                type="button"
                className="nook-btn nook-btn-primary"
                onClick={onShareTree}
              >
                {messages.tree.shareTreeAction}
              </button>
            )}
          </PixelPanel>
        ) : (
          <>
            {readyOrnaments.length > 0 && (
              <div className="nook-wish-group">
                <h3 className="nook-wish-eyebrow nook-wish-eyebrow--gold">
                  {messages.wish.revealableBadge}
                </h3>
                <ul className="nook-wish-items">
                  {readyOrnaments.map(renderWishRow)}
                </ul>
              </div>
            )}

            {openedOrnaments.length > 0 && (
              <div className="nook-wish-group">
                <h3 className="nook-wish-eyebrow nook-wish-eyebrow--secondary">
                  {messages.wish.openedBadge}
                </h3>
                <ul className="nook-wish-items">
                  {openedOrnaments.map(renderWishRow)}
                </ul>
              </div>
            )}

            {sealedOrnaments.length > 0 && (
              <div className="nook-wish-group">
                <h3 className="nook-wish-eyebrow nook-wish-eyebrow--muted">
                  {revealDateLabel
                    ? `Sealed until ${revealDateLabel}`
                    : messages.wish.sealedBadge}
                </h3>
                <ul className="nook-wish-items">
                  {sealedOrnaments.map(renderWishRow)}
                </ul>
              </div>
            )}
          </>
        )}
      </section>
    </NightGlassDrawer>
  );
}
