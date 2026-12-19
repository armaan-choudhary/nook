"use client";

import React from "react";
import { ArtAssetImage } from "@/art/fallbacks";
import {
  findAsset,
  resolveArtLabel,
  type SceneAsset,
  type SceneManifest,
} from "@/art/manifest";
import type {
  OrnamentBadge,
  SceneGiftItem,
  SceneOrnamentItem,
} from "@/components/TreeScene";
import { getMessages } from "@/i18n/messages";

export interface AccessibleTreeListProps {
  manifest: SceneManifest;
  ornaments: SceneOrnamentItem[];
  gifts?: SceneGiftItem[];
  isGuestView: boolean;
  selectedOrnamentId?: string | null;
  onSelectOrnament: (id: string) => void;
  onSelectGift?: (id: string) => void;
  id?: string;
}

function resolveAssetOrFallback(
  manifest: SceneManifest,
  kind: SceneAsset["kind"],
  styleId: string
): SceneAsset | undefined {
  return (
    findAsset(manifest, styleId) ??
    findAsset(manifest, `${kind}.${styleId}`) ??
    manifest.assets.find((asset) => asset.kind === kind)
  );
}

function getBadgeLabel(
  badge: OrnamentBadge,
  messages: ReturnType<typeof getMessages>
): string {
  switch (badge) {
    case "sealed":
      return messages.wish.sealedBadge;
    case "revealable":
      return messages.wish.revealableBadge;
    case "opened":
      return messages.wish.openedBadge;
  }
}

export function AccessibleTreeList({
  manifest,
  ornaments,
  gifts = [],
  isGuestView,
  selectedOrnamentId,
  onSelectOrnament,
  onSelectGift,
  id = "accessible-tree-list",
}: AccessibleTreeListProps): React.ReactElement {
  const messages = getMessages();

  return (
    <section
      id={id}
      style={{ display: "flex", flexDirection: "column", gap: "14px" }}
      aria-label={messages.tree.listHeading}
      tabIndex={-1}
    >
      <div>
        {ornaments.length === 0 ? (
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>
            {messages.tree.ornamentCountZero}
          </p>
        ) : (
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            {ornaments.map((ornament) => {
              const asset = resolveAssetOrFallback(
                manifest,
                "ornament",
                ornament.styleId
              );
              const artLabel = asset
                ? resolveArtLabel(asset.labelKey, messages)
                : ornament.styleId;
              const badgeText =
                !isGuestView && ornament.badge
                  ? getBadgeLabel(ornament.badge, messages)
                  : null;
              const isSelected = selectedOrnamentId === ornament.id;

              return (
                <li key={ornament.id}>
                  <button
                    type="button"
                    className="nook-btn"
                    aria-pressed={isSelected}
                    style={{
                      width: "100%",
                      justifyContent: "space-between",
                      textAlign: "left",
                      borderRadius: "var(--radius-md)",
                      padding: "10px 14px",
                      minHeight: "48px",
                      background: isSelected
                        ? "var(--accent-gold-soft)"
                        : "var(--surface-card)",
                      borderColor: isSelected
                        ? "var(--border-gold)"
                        : "var(--border-subtle)",
                    }}
                    onClick={() => onSelectOrnament(ornament.id)}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "12px",
                      }}
                    >
                      {asset ? (
                        <ArtAssetImage
                          asset={asset}
                          basePath={manifest.basePath}
                          alt={artLabel}
                          decorative
                          className="nook-scene-overflow-thumb"
                        />
                      ) : null}
                      <span>{ornament.label}{isGuestView && ` · ${artLabel}`}</span>
                    </span>
                    {badgeText ? (
                      <span style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                        {badgeText}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {!isGuestView && gifts.length > 0 ? (
        <div>
          <h3
            style={{
              margin: "0 0 8px",
              fontFamily: "var(--font-display)",
              fontSize: "1rem",
              color: "var(--text-primary)",
            }}
          >
            {messages.tree.giftsHeading}
          </h3>
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            {gifts.map((gift) => {
              const asset = resolveAssetOrFallback(
                manifest,
                "gift",
                gift.styleId
              );
              const artLabel = asset
                ? resolveArtLabel(asset.labelKey, messages)
                : gift.styleId;

              return (
                <li key={gift.id}>
                  <button
                    type="button"
                    className="nook-btn"
                    style={{
                      width: "100%",
                      justifyContent: "space-between",
                      textAlign: "left",
                      borderRadius: "var(--radius-md)",
                      padding: "10px 14px",
                      minHeight: "48px",
                      background: "var(--surface-card)",
                    }}
                    onClick={() => onSelectGift?.(gift.id)}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "12px",
                      }}
                    >
                      {asset ? (
                        <ArtAssetImage
                          asset={asset}
                          basePath={manifest.basePath}
                          alt={artLabel}
                          decorative
                          className="nook-scene-overflow-thumb"
                        />
                      ) : null}
                      <span>{gift.name}</span>
                    </span>
                    {gift.needsReview ? (
                      <span style={{ fontSize: "12.5px", color: "var(--status-danger)" }}>
                        {messages.exchange.needsReviewBanner}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
