"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArtAssetImage } from "@/art/fallbacks";
import {
  DEFAULT_SCENE_PROPS,
  findAsset,
  findLayoutForTree,
  resolveArtLabel,
  type AnchorPoint,
  type SceneAsset,
  type SceneManifest,
  type ScenePropPlacement,
} from "@/art/manifest";
import { layers, slots, sprite, thumbnail, type Appearance, type Sprite } from "@/art/appearance";
import { useSceneLook } from "./useSceneLook";
import { Snowfall } from "@/components/Snowfall";
import { PixelIcon } from "@/components/PixelUI";
import { getMessages } from "@/i18n/messages";
import "./TreeScene.css";

export const ORNAMENTS_PER_TREE = 10;

export interface ForestPlacement {
  centerRatio: number;
  scale: number;
  yOffsetRatio: number;
  zIndex: number;
  depthTint?: boolean;
}

/**
 * Depth-layered clearing layout: the active tree stays full-size dead-center
 * while sibling trees step back smaller into the winter horizon.
 */
function getGroveSlotPlacement(
  treeIndex: number,
  activeIndex: number,
  total: number,
  portrait: boolean
): ForestPlacement {
  if (total <= 1 || treeIndex === activeIndex) {
    return { centerRatio: 0.5, scale: 1, yOffsetRatio: 0, zIndex: 22 };
  }
  // Cyclic offset among the non-active trees so swapping feels symmetric and continuous.
  const rel = (treeIndex - activeIndex + total) % total; // 1..total-1
  const bgCount = total - 1;

  if (bgCount === 1) {
    // 2 trees: plant the background tree firmly on the snowy clearing floor just behind the hero & mailbox.
    const onRight = treeIndex > activeIndex;
    return {
      centerRatio: portrait ? (onRight ? 0.84 : 0.16) : onRight ? 0.72 : 0.28,
      scale: portrait ? 0.44 : 0.5,
      yOffsetRatio: portrait ? -0.035 : -0.06,
      zIndex: 5,
      depthTint: true,
    };
  }

  const slotIndex = rel - 1; // 0..bgCount-1
  if (bgCount === 2) {
    const isRight = slotIndex === 0;
    return {
      centerRatio: portrait ? (isRight ? 0.84 : 0.16) : isRight ? 0.72 : 0.28,
      scale: portrait ? 0.42 : 0.48,
      yOffsetRatio: portrait ? -0.035 : -0.06,
      zIndex: 5,
      depthTint: true,
    };
  }

  // 4+ trees: symmetric fanned horizon planted on the snow clearing behind foreground props.
  const slotsDesktop: ForestPlacement[] = [
    { centerRatio: 0.72, scale: 0.5, yOffsetRatio: -0.055, zIndex: 5, depthTint: true },
    { centerRatio: 0.28, scale: 0.5, yOffsetRatio: -0.055, zIndex: 5, depthTint: true },
    { centerRatio: 0.62, scale: 0.4, yOffsetRatio: -0.085, zIndex: 4, depthTint: true },
    { centerRatio: 0.38, scale: 0.4, yOffsetRatio: -0.085, zIndex: 4, depthTint: true },
  ];
  const slotsMobile: ForestPlacement[] = [
    { centerRatio: 0.85, scale: 0.4, yOffsetRatio: -0.03, zIndex: 5, depthTint: true },
    { centerRatio: 0.15, scale: 0.4, yOffsetRatio: -0.03, zIndex: 5, depthTint: true },
    { centerRatio: 0.72, scale: 0.32, yOffsetRatio: -0.055, zIndex: 4, depthTint: true },
    { centerRatio: 0.28, scale: 0.32, yOffsetRatio: -0.055, zIndex: 4, depthTint: true },
  ];
  const pool = portrait ? slotsMobile : slotsDesktop;
  const base = pool[slotIndex % pool.length]!;
  return base;
}

export function groupOrnamentsIntoTrees(
  ornaments: SceneOrnamentItem[],
  perTree: number = ORNAMENTS_PER_TREE
): SceneOrnamentItem[][] {
  if (ornaments.length === 0) return [[]];
  const groups: SceneOrnamentItem[][] = [];
  for (let i = 0; i < ornaments.length; i += perTree) {
    groups.push(ornaments.slice(i, i + perTree));
  }
  return groups;
}

export type OrnamentBadge = "sealed" | "revealable" | "opened";

export interface SceneOrnamentItem {
  id: string;
  styleId: string;
  placementKey: string;
  label: string;
  badge?: OrnamentBadge;
}

export interface SceneGiftItem {
  id: string;
  styleId: string;
  name: string;
  statusLabel?: string;
  needsReview?: boolean;
  isOpen?: boolean;
}

export interface TreeSceneProps {
  appearance?: Appearance;
  editing?: boolean;
  fitContainer?: boolean;
  manifest: SceneManifest;
  treeStyleId: string;
  ornaments: SceneOrnamentItem[];
  gifts?: SceneGiftItem[];
  isGuestView: boolean;
  drawerOpen?: boolean;
  snowEnabled?: boolean;
  sky?: string;
  flurry?: boolean;
  lightsEnabled?: boolean;
  selectedOrnamentId?: string | null;
  arrivingOrnamentId?: string | null;
  highlightedOrnamentId?: string | null;
  emptyPrompt?: string | null;
  revealLabel?: string;
  revealableWishCount?: number;
  inviteCopied?: boolean;
  inviteBusy?: boolean;
  onCopyInviteLink?: () => void;
  onSelectOrnament: (id: string) => void;
  onSelectGift?: (id: string) => void;
  onOpenWishes?: () => void;
  onPropInteract?: (kind?: "mailbox" | "topper" | "cat" | "gift") => void;
}

interface PlacedOrnament {
  item: SceneOrnamentItem;
  anchor: AnchorPoint;
  asset: SceneAsset;
}

interface OverflowOrnament {
  item: SceneOrnamentItem;
  asset: SceneAsset;
}

const GIFT_SLOTS = [
  { id: "gift-a", x: 228, y: 262, size: 49, mobileX: 82, mobileY: 468, mobileSize: 60 },
  { id: "gift-b", x: 282, y: 270, size: 46, mobileX: 142, mobileY: 476, mobileSize: 56 },
  { id: "gift-c", x: 350, y: 270, size: 46, mobileX: 202, mobileY: 476, mobileSize: 56 },
  { id: "gift-d", x: 402, y: 262, size: 49, mobileX: 262, mobileY: 468, mobileSize: 60 },
] as const;

const DECOR_PARCELS = [
  { id: "parcel-kraft", assetId: "gift.kraft", x: 256, y: 278, size: 35, mobileX: 0.36, mobileYOffset: 22, mobileSize: 40, depth: 26, bottomPad: 0.047 },
  { id: "parcel-pine", assetId: "gift.pine", x: 348, y: 279, size: 32, mobileX: 0.62, mobileYOffset: 22, mobileSize: 36, depth: 25, bottomPad: 0.031 },
] as const;

/**
 * Measured transparent bottom padding per default sprite so ground props
 * align by their visible footprint rather than their raw image box.
 */
const DEFAULT_BOTTOM_PAD = {
  mailbox: 0.031,
  fence: 0.146,
  lantern: 0.038,
  holly: 0.125,
  catSleeping: 0.141,
  catSitting: 0.038,
  gift: 0.031,
} as const;

/**
 * Balanced portrait ground-plane clusters around the tree trunk (0.50).
 * Keeps the centre trunk base clear while framing left (utility/arrival),
 * centre (presents flanking the trunk), and right (companion + lantern).
 */
const PORTRAIT_PROP_LAYOUT: Record<string, { x: number; bottomOffset: number; size: number; bottomPad: number; zIndex?: number }> = {
  mailbox: { x: 0.19, bottomOffset: 68, size: 52, bottomPad: DEFAULT_BOTTOM_PAD.mailbox, zIndex: 35 },
  "fence-left": { x: 0.21, bottomOffset: -2, size: 56, bottomPad: DEFAULT_BOTTOM_PAD.fence, zIndex: 6 },
  "fence-right": { x: 0.79, bottomOffset: -2, size: 56, bottomPad: DEFAULT_BOTTOM_PAD.fence, zIndex: 6 },
  cat: { x: 0.71, bottomOffset: 76, size: 56, bottomPad: DEFAULT_BOTTOM_PAD.catSleeping, zIndex: 35 },
  lantern: { x: 0.82, bottomOffset: 12, size: 50, bottomPad: DEFAULT_BOTTOM_PAD.lantern, zIndex: 18 },
  "holly-left": { x: 0.09, bottomOffset: 76, size: 54, bottomPad: DEFAULT_BOTTOM_PAD.holly, zIndex: 40 },
  "holly-right": { x: 0.91, bottomOffset: 76, size: 54, bottomPad: DEFAULT_BOTTOM_PAD.holly, zIndex: 40 },
};

const PORTRAIT_DECOR_SLOTS: readonly { x: number; bottomOffset: number; scale: number; zIndex: number }[] = [
  { x: 0.08, bottomOffset: 48, scale: 0.66, zIndex: 25 }, // leftOuter (e.g. sled — clear of mailbox)
  { x: 0.12, bottomOffset: 14, scale: 0.76, zIndex: 14 }, // leftInner (e.g. wishing well)
  { x: 0.91, bottomOffset: 10, scale: 0.7, zIndex: 17 },  // rightInner (e.g. little pine — beside lantern)
  { x: 0.92, bottomOffset: 48, scale: 0.66, zIndex: 26 }, // rightOuter
];

// Gifts sit on the front/side planks of the round wooden tree deck.
const PORTRAIT_GIFT_X = [0.36, 0.64, 0.43, 0.57] as const;
const PORTRAIT_GIFT_BOTTOM_OFFSET = 14;
const PORTRAIT_GIFT_SIZE = 44;

const DESKTOP_DECOR_ANCHORS: readonly [number, number, number, number][] = [
  // [x, y, maxSceneSize, zIndex] in 640x360 frame — zero overlap with mailbox, mail-sign, deck, or shelter
  [188, 326, 44, 24], // leftOuter (e.g. sled — clean snow right of mail-sign, beside deck)
  [152, 268, 52, 12], // leftInner (e.g. wishing well — above mailbox, inside back-left fence)
  [570, 274, 48, 12], // rightInner (e.g. little pine — right of lantern & log shelter)
  [572, 328, 42, 24], // rightOuter (e.g. snowballs — lower right snow clearing)
];
const DECK_SPARKLES = [
  { left: "18%", top: "48%", delay: "0s", dur: "4.1s" },
  { left: "34%", top: "76%", delay: "-1.6s", dur: "5.2s" },
  { left: "68%", top: "74%", delay: "-0.8s", dur: "4.6s" },
  { left: "82%", top: "46%", delay: "-2.4s", dur: "3.9s" },
] as const;

const SCENERY_BASE = "/art/nook/runtime/scenery";
const CUSTOM_DECOR_BASE = "/art/Nook-Customization/runtime/decor";

const TWINKLE_STARS = [
  { left: "9%", top: "14%", size: 2, delay: "0s", dur: "4.2s" },
  { left: "17%", top: "24%", size: 3, delay: "-1.1s", dur: "5.4s" },
  { left: "27%", top: "9%", size: 2, delay: "-2.4s", dur: "3.9s" },
  { left: "34%", top: "19%", size: 2, delay: "-0.7s", dur: "6.1s" },
  { left: "43%", top: "6%", size: 3, delay: "-3.1s", dur: "4.8s" },
  { left: "58%", top: "11%", size: 2, delay: "-1.6s", dur: "5.2s" },
  { left: "66%", top: "22%", size: 3, delay: "-0.3s", dur: "4.4s" },
  { left: "73%", top: "8%", size: 2, delay: "-2.8s", dur: "6.4s" },
  { left: "81%", top: "17%", size: 2, delay: "-1.9s", dur: "3.7s" },
  { left: "89%", top: "13%", size: 3, delay: "-0.9s", dur: "5.7s" },
] as const;

const TREE_LIGHT_TWINKLES = [
  { left: "48%", top: "22%", size: 3, delay: "0s", dur: "3.8s", color: "#fff4c6" },
  { left: "41%", top: "33%", size: 3, delay: "-1.4s", dur: "4.7s", color: "#ffd578" },
  { left: "57%", top: "31%", size: 2, delay: "-2.6s", dur: "5.2s", color: "#fff6dc" },
  { left: "35%", top: "46%", size: 3, delay: "-0.8s", dur: "4.1s", color: "#ffc963" },
  { left: "51%", top: "44%", size: 4, delay: "-3.1s", dur: "5.9s", color: "#fff2c2" },
  { left: "63%", top: "49%", size: 3, delay: "-1.9s", dur: "3.5s", color: "#ffd98a" },
  { left: "30%", top: "62%", size: 3, delay: "-2.2s", dur: "4.9s", color: "#fff5d2" },
  { left: "44%", top: "60%", size: 2, delay: "-0.5s", dur: "6.3s", color: "#ffcb6b" },
  { left: "58%", top: "63%", size: 3, delay: "-2.9s", dur: "4.4s", color: "#fff3c8" },
  { left: "69%", top: "66%", size: 2, delay: "-1.2s", dur: "5.1s", color: "#ffd682" },
  { left: "36%", top: "76%", size: 3, delay: "-3.5s", dur: "4.6s", color: "#fff6dc" },
  { left: "53%", top: "77%", size: 3, delay: "-1.7s", dur: "3.9s", color: "#ffc75c" },
  { left: "64%", top: "75%", size: 2, delay: "-0.3s", dur: "5.6s", color: "#ffe9a8" },
] as const;

interface SceneMetrics {
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  portrait: boolean;
  frameLeft: number;
  frameTop: number;
  frameWidth: number;
  frameHeight: number;
  scale: number;
  treeLeft: number;
  treeTop: number;
  treeSize: number;
  backdropLeft: number;
  backdropTop: number;
  backdropWidth: number;
  backdropHeight: number;
}

function snapToPhysicalPixel(value: number, dpr: number): number {
  return Math.round(value * dpr) / dpr;
}

function anchored(asset: Sprite, x: number, y: number, scale: number, dpr: number): CSSProperties {
  const width = snapToPhysicalPixel(asset.sceneSize * scale, dpr);
  return {
    width, height: width,
    left: snapToPhysicalPixel(x - width * asset.anchor[0]! / asset.size[0]!, dpr),
    top: snapToPhysicalPixel(y - width * asset.anchor[1]! / asset.size[1]!, dpr),
  };
}

function measureScene(fitContainer: boolean, container?: HTMLElement | null): SceneMetrics {
  const viewportWidth = fitContainer && container ? Math.max(1, container.clientWidth) : window.innerWidth;
  const viewportHeight = fitContainer && container ? Math.max(1, container.clientHeight) : window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  const portrait = fitContainer ? viewportWidth / viewportHeight <= 1.25 : viewportWidth / viewportHeight <= 0.9;

  const frameWidth = snapToPhysicalPixel(
    portrait ? viewportWidth : Math.min(viewportWidth, viewportHeight * (16 / 9)),
    dpr
  );
  const frameHeight = snapToPhysicalPixel(
    portrait ? viewportHeight : frameWidth * (9 / 16),
    dpr
  );
  const frameLeft = snapToPhysicalPixel((viewportWidth - frameWidth) / 2, dpr);
  const frameTop = snapToPhysicalPixel((viewportHeight - frameHeight) / 2, dpr);
  const scale = frameWidth / 640;

  const backdropScale = Math.max(viewportWidth / 640, viewportHeight / 360);
  const backdropWidth = snapToPhysicalPixel(640 * backdropScale, dpr);
  const backdropHeight = snapToPhysicalPixel(360 * backdropScale, dpr);
  const backdropLeft = snapToPhysicalPixel((viewportWidth - backdropWidth) / 2, dpr);
  const backdropTop = snapToPhysicalPixel(
    fitContainer && !portrait && backdropHeight > viewportHeight
      ? (viewportHeight - backdropHeight) * 0.38
      : (viewportHeight - backdropHeight) / 2,
    dpr
  );

  let treeSize: number;
  let treeTop: number;
  if (portrait) {
    if (fitContainer) {
      const heroGround = backdropTop + backdropHeight * 0.77;
      treeSize = snapToPhysicalPixel(
        Math.min(viewportWidth * 0.86, viewportHeight * 0.78, Math.max(160, (heroGround - 12) / 0.97)),
        dpr
      );
      treeTop = snapToPhysicalPixel(heroGround - treeSize * 0.97, dpr);
    } else {
      const isCompact = viewportHeight < 680;
      const isTabletPortrait = viewportWidth >= 600;
      const snowLine = backdropTop + backdropHeight * 0.72;
      const maxSafeGround = viewportHeight - (viewportWidth <= 360 ? 132 : 128);
      const groundFactor = isTabletPortrait ? 0.735 : viewportHeight >= 860 ? 0.735 : 0.755;
      const groundY = Math.max(snowLine, Math.min(backdropTop + backdropHeight * groundFactor, maxSafeGround));
      const safeHeaderTop = isTabletPortrait ? 132 : isCompact ? 148 : 210;
      const maxByHeader = Math.max(180, (groundY - safeHeaderTop) / 0.97);
      treeSize = snapToPhysicalPixel(
        Math.min(
          viewportWidth * (isCompact ? 0.9 : 0.98),
          viewportHeight * (isCompact ? 0.48 : 0.56),
          maxByHeader
        ),
        dpr
      );
      treeTop = snapToPhysicalPixel(groundY - treeSize * 0.97, dpr);
    }
  } else {
    treeSize = snapToPhysicalPixel(256 * scale, dpr);
    treeTop = snapToPhysicalPixel(61 * scale, dpr);
  }
  const treeLeft = snapToPhysicalPixel(
    portrait ? (viewportWidth - treeSize) / 2 : 192 * scale,
    dpr
  );

  return {
    viewportWidth,
    viewportHeight,
    dpr,
    portrait,
    frameLeft,
    frameTop,
    frameWidth,
    frameHeight,
    scale,
    treeLeft,
    treeTop,
    treeSize,
    backdropLeft,
    backdropTop,
    backdropWidth,
    backdropHeight,
  };
}

function resolveAsset(
  manifest: SceneManifest,
  kind: SceneAsset["kind"],
  styleId: string
): SceneAsset | undefined {
  const key = styleId.includes(".") ? styleId : `${kind}.${styleId}`;
  return findAsset(manifest, key) ?? manifest.assets.find((asset) => asset.kind === kind);
}

function assignOrnaments(
  ornaments: SceneOrnamentItem[],
  anchors: AnchorPoint[],
  manifest: SceneManifest
): { placed: PlacedOrnament[]; overflow: OverflowOrnament[] } {
  const byKey = new Map(anchors.map((anchor) => [anchor.id, anchor]));
  const occupied = new Set<string>();
  const placed: PlacedOrnament[] = [];
  const pending: Array<{ item: SceneOrnamentItem; asset: SceneAsset }> = [];

  for (const item of ornaments) {
    const asset = resolveAsset(manifest, "ornament", item.styleId);
    if (!asset) continue;
    const anchor = byKey.get(item.placementKey);
    if (anchor && !occupied.has(anchor.id)) {
      occupied.add(anchor.id);
      placed.push({ item, anchor, asset });
    } else {
      pending.push({ item, asset });
    }
  }

  const open = anchors.filter((anchor) => !occupied.has(anchor.id));
  const overflow: OverflowOrnament[] = [];
  pending.forEach(({ item, asset }, index) => {
    const anchor = open[index];
    if (anchor) {
      occupied.add(anchor.id);
      placed.push({ item, anchor, asset });
    } else {
      overflow.push({ item, asset });
    }
  });

  return { placed, overflow };
}

function labelForBadge(badge: OrnamentBadge | undefined): string {
  const messages = getMessages();
  switch (badge) {
    case "sealed":
      return messages.wish.sealedBadge;
    case "revealable":
      return messages.wish.revealableBadge;
    case "opened":
      return messages.wish.openedBadge;
    default:
      return "";
  }
}

function propPositionStyle(
  prop: ScenePropPlacement,
  metrics: SceneMetrics | null
): CSSProperties {
  if (metrics) {
    const x = metrics.portrait
      ? (prop.mobileX / 390) * metrics.frameWidth
      : prop.x * metrics.scale;
    const y = metrics.portrait
      ? (prop.mobileY / 844) * metrics.frameHeight
      : prop.y * metrics.scale;
    const size = metrics.portrait
      ? Math.min((prop.mobileSize / 390) * metrics.frameWidth, metrics.frameHeight * 0.08)
      : prop.size * metrics.scale;
    return {
      left: `${snapToPhysicalPixel(x, metrics.dpr)}px`,
      top: `${snapToPhysicalPixel(y, metrics.dpr)}px`,
      width: `${snapToPhysicalPixel(size, metrics.dpr)}px`,
      zIndex: prop.depth,
    };
  }
  return {
    left: `${(prop.x / 640) * 100}%`,
    top: `${(prop.y / 360) * 100}%`,
    width: `${(prop.size / 640) * 100}%`,
    zIndex: prop.depth,
    "--mobile-x": `${(prop.mobileX / 390) * 100}%`,
    "--mobile-y": `${(prop.mobileY / 844) * 100}%`,
    "--mobile-size": `${(prop.mobileSize / 390) * 100}vw`,
  } as CSSProperties;
}

function giftPositionStyle(index: number, metrics: SceneMetrics | null): CSSProperties {
  const slot = GIFT_SLOTS[index % GIFT_SLOTS.length]!;
  if (metrics) {
    const x = metrics.portrait
      ? (slot.mobileX / 390) * metrics.frameWidth
      : slot.x * metrics.scale;
    const y = metrics.portrait
      ? (slot.mobileY / 844) * metrics.frameHeight
      : slot.y * metrics.scale;
    const size = metrics.portrait
      ? Math.min((slot.mobileSize / 390) * metrics.frameWidth, metrics.frameHeight * 0.08)
      : slot.size * metrics.scale;
    return {
      left: `${snapToPhysicalPixel(x, metrics.dpr)}px`,
      top: `${snapToPhysicalPixel(y, metrics.dpr)}px`,
      width: `${snapToPhysicalPixel(size, metrics.dpr)}px`,
    };
  }
  return {
    left: `${(slot.x / 640) * 100}%`,
    top: `${(slot.y / 360) * 100}%`,
    width: `${(slot.size / 640) * 100}%`,
    "--mobile-x": `${(slot.mobileX / 390) * 100}%`,
    "--mobile-y": `${(slot.mobileY / 844) * 100}%`,
    "--mobile-size": `${(slot.mobileSize / 390) * 100}vw`,
  } as CSSProperties;
}

export function TreeScene({
  appearance,
  editing = false,
  fitContainer = false,
  manifest,
  treeStyleId,
  ornaments,
  gifts = [],
  isGuestView,
  drawerOpen = false,
  snowEnabled = true,
  sky = "Dusk",
  flurry = false,
  lightsEnabled = true,
  selectedOrnamentId,
  arrivingOrnamentId,
  highlightedOrnamentId,
  emptyPrompt,
  revealLabel,
  revealableWishCount = 0,
  inviteCopied = false,
  inviteBusy = false,
  onCopyInviteLink,
  onSelectOrnament,
  onSelectGift,
  onOpenWishes,
  onPropInteract,
}: TreeSceneProps): React.ReactElement {
  const messages = getMessages();
  const layout = findLayoutForTree(manifest, treeStyleId);
  const look = useSceneLook(appearance);
  const customTree = sprite(look.tree);
  const customTopper = sprite(look.topper);
  const pet = sprite(look.pet);
  const [named, setNamed] = useState(false);
  const [catAwake, setCatAwake] = useState(false);
  const [topperSpark, setTopperSpark] = useState(0);
  const [metrics, setMetrics] = useState<SceneMetrics | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const update = () => setMetrics(measureScene(fitContainer, stageRef.current));
    update();
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    const observer = fitContainer && typeof ResizeObserver !== "undefined" && stageRef.current
      ? new ResizeObserver(update)
      : null;
    if (observer && stageRef.current) observer.observe(stageRef.current);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [fitContainer]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || fitContainer) return;
    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const pointerQuery = window.matchMedia?.("(pointer: fine)");
    if (motionQuery?.matches || !pointerQuery?.matches) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    const handleMove = (event: PointerEvent) => {
      if (motionQuery?.matches) return;
      targetX = ((event.clientX / Math.max(1, window.innerWidth)) - 0.5) * 2;
      targetY = ((event.clientY / Math.max(1, window.innerHeight)) - 0.5) * 2;
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        stage.style.setProperty("--px", targetX.toFixed(3));
        stage.style.setProperty("--py", targetY.toFixed(3));
      });
    };
    const handleLeave = () => {
      stage.style.setProperty("--px", "0");
      stage.style.setProperty("--py", "0");
    };
    window.addEventListener("pointermove", handleMove, { passive: true });
    document.addEventListener("pointerleave", handleLeave);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handleMove);
      document.removeEventListener("pointerleave", handleLeave);
    };
  }, [fitContainer]);

  const background = findAsset(manifest, "environment.winterDusk");
  const lit = lightsEnabled && look.lights !== "off";
  const legacy = lit && look.lights === "original" && !customTree;
  const palette = look.lights === "original" ? "candlelight" : look.lights;
  const treeAsset = findAsset(
    manifest,
    legacy ? "tree.spruce-lit" : "tree.spruce"
  ) ?? resolveAsset(manifest, "tree", treeStyleId);
  const topper = findAsset(manifest, "topper.star");

  const treeAnchors = useMemo(
    () => (layout?.anchors ?? []).slice(0, ORNAMENTS_PER_TREE),
    [layout?.anchors]
  );

  const treeGroups = useMemo(
    () => groupOrnamentsIntoTrees(ornaments, ORNAMENTS_PER_TREE),
    [ornaments]
  );

  const assignedTrees = useMemo(
    () => treeGroups.map((group) => assignOrnaments(group, treeAnchors, manifest)),
    [manifest, treeAnchors, treeGroups]
  );

  const placed = assignedTrees[0]?.placed ?? [];
  const overflow = useMemo(
    () => assignedTrees.flatMap((group) => group.overflow),
    [assignedTrees]
  );
  const treeCount = assignedTrees.length;
  const hasGrove = treeCount > 1;
  const isPortraitScene = Boolean(metrics?.portrait);
  const [activeTreeIndex, setActiveTreeIndex] = useState(0);
  const [groveTransitionsReady, setGroveTransitionsReady] = useState(false);
  const swipeStartXRef = useRef<number | null>(null);

  useEffect(() => {
    if (!metrics) return;
    const frame = window.requestAnimationFrame(() => setGroveTransitionsReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, [metrics]);

  const focusTree = useCallback(
    (index: number) => {
      const wrapped = ((index % treeCount) + treeCount) % treeCount;
      setActiveTreeIndex(wrapped);
    },
    [treeCount]
  );

  useEffect(() => {
    if (activeTreeIndex >= treeCount) {
      setActiveTreeIndex(Math.max(0, treeCount - 1));
    }
  }, [activeTreeIndex, treeCount]);

  const lastAutoPanTargetRef = useRef<string | null>(null);

  // Auto-focus once when a new ornament arrives or is highlighted, without fighting manual switching.
  useEffect(() => {
    const targetId = arrivingOrnamentId ?? highlightedOrnamentId ?? null;
    if (!targetId || !hasGrove) {
      lastAutoPanTargetRef.current = null;
      return;
    }
    if (lastAutoPanTargetRef.current === targetId) return;
    const foundIndex = treeGroups.findIndex((group) => group.some((item) => item.id === targetId));
    if (foundIndex >= 0) {
      lastAutoPanTargetRef.current = targetId;
      focusTree(foundIndex);
    }
  }, [arrivingOrnamentId, focusTree, hasGrove, highlightedOrnamentId, treeGroups]);

  const handleStagePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!hasGrove) return;
      if ((event.target as HTMLElement).closest("button")) return;
      swipeStartXRef.current = event.clientX;
    },
    [hasGrove]
  );

  const handleStagePointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!hasGrove || swipeStartXRef.current === null) return;
      const dx = event.clientX - swipeStartXRef.current;
      swipeStartXRef.current = null;
      if (Math.abs(dx) >= 48) {
        focusTree(activeTreeIndex + (dx < 0 ? 1 : -1));
      }
    },
    [activeTreeIndex, focusTree, hasGrove]
  );

  const giftAssets = useMemo(() => {
    const used = new Set<string>();
    return [...gifts]
      .sort((a, b) => a.id.localeCompare(b.id))
      .flatMap((item) => {
        let asset = resolveAsset(manifest, "gift", item.styleId);
        if (item.isOpen && findAsset(manifest, "gift.cranberry-open")) {
          asset = findAsset(manifest, "gift.cranberry-open");
        }
        if (asset && used.has(asset.id)) {
          const alternates = manifest.assets.filter((candidate) => candidate.kind === "gift" && !candidate.id.endsWith("-open"));
          asset = alternates.find((candidate) => !used.has(candidate.id)) ?? asset;
        }
        if (!asset) return [];
        used.add(asset.id);
        return [{ item, asset }];
      });
  }, [gifts, manifest]);

  const visibleGifts = isGuestView ? [] : giftAssets;
  const propImage = (prop: ScenePropPlacement, assetId = prop.assetId) => {
    const asset = findAsset(manifest, assetId);
    if (!asset) return null;
    return (
      <ArtAssetImage
        asset={asset}
        basePath={manifest.basePath}
        alt={resolveArtLabel(asset.labelKey, messages)}
        decorative
        className="nook-world-prop__image"
      />
    );
  };

  const ground = metrics
    ? isPortraitScene
      ? metrics.treeTop + metrics.treeSize * 0.97
      : metrics.treeTop + metrics.treeSize * 0.97
    : 0;
  const unit = metrics ? Math.min(metrics.frameWidth / 390, metrics.frameHeight / 400) : 1;
  const compactBottomClearance = Boolean(metrics && metrics.frameWidth <= 360);
  function position(prop: ScenePropPlacement) {
    const base = propPositionStyle(prop, metrics);
    if (!metrics || !isPortraitScene) return base;
    const { frameWidth: w, dpr } = metrics;
    if (prop.id === "moon") {
      const moonSize = snapToPhysicalPixel(Math.min(72, Math.max(46, 56 * unit)), dpr);
      const treeTopY = ground - metrics.treeSize * 0.97;
      const safeMoonTop = fitContainer
        ? 14
        : w >= 600
          ? 124
          : metrics.frameHeight < 680
            ? 146
            : 204;
      const moonTop = fitContainer
        ? Math.max(safeMoonTop, treeTopY + moonSize * 0.08)
        : Math.max(safeMoonTop, Math.min(treeTopY - moonSize * 0.15, treeTopY + moonSize * 0.15));
      return {
        ...base,
        width: moonSize,
        left: snapToPhysicalPixel(w * 0.08, dpr),
        top: snapToPhysicalPixel(moonTop, dpr),
      };
    }
    const hollyBottom = fitContainer ? 54 : compactBottomClearance ? 52 : PORTRAIT_PROP_LAYOUT["holly-left"]!.bottomOffset;
    if (prop.id === "cardinal") {
      const fence = PORTRAIT_PROP_LAYOUT["fence-right"]!;
      const fenceSize = snapToPhysicalPixel(fence.size * unit, dpr);
      const fenceLeft = fence.x * w - fenceSize / 2;
      const fenceTop = ground + fence.bottomOffset * unit - fenceSize * (1 - fence.bottomPad);
      const cardinalSize = snapToPhysicalPixel(fenceSize * (24 / 68), dpr);
      return {
        ...base,
        width: cardinalSize,
        left: snapToPhysicalPixel(fenceLeft + fenceSize * 0.78 - cardinalSize / 2, dpr),
        top: snapToPhysicalPixel(fenceTop + fenceSize * 0.16 - cardinalSize * (1 - 0.025), dpr),
      };
    }
    const spec = PORTRAIT_PROP_LAYOUT[prop.id];
    if (!spec) return base;
    const bottomOffset = prop.id === "holly-left" || prop.id === "holly-right" ? hollyBottom : spec.bottomOffset;
    const bottomPad = prop.id === "cat" && catAwake ? DEFAULT_BOTTOM_PAD.catSitting : spec.bottomPad;
    const pxSize = snapToPhysicalPixel(spec.size * unit, dpr);
    return {
      ...base,
      width: pxSize,
      left: snapToPhysicalPixel(spec.x * w - pxSize / 2, dpr),
      top: snapToPhysicalPixel(ground + bottomOffset * unit - pxSize * (1 - bottomPad), dpr),
      ...(spec.zIndex !== undefined ? { zIndex: spec.zIndex } : {}),
    };
  }
  const worldStyle: CSSProperties = metrics
    ? {
      left: `${metrics.frameLeft}px`,
      top: `${metrics.frameTop}px`,
      width: `${metrics.frameWidth}px`,
      height: `${metrics.frameHeight}px`,
      transform: "none",
    }
    : {};
  const backdropStyle: CSSProperties = metrics
    ? {
      left: `${metrics.backdropLeft}px`,
      top: `${metrics.backdropTop}px`,
      width: `${metrics.backdropWidth}px`,
      height: `${metrics.backdropHeight}px`,
    }
    : {};
  const treeStyle: CSSProperties = metrics
    ? {
      left: `${metrics.treeLeft}px`,
      top: `${snapToPhysicalPixel(ground - metrics.treeSize * 0.97, metrics.dpr)}px`,
      width: `${metrics.treeSize}px`,
    }
    : {};

  const moonProp = DEFAULT_SCENE_PROPS.find((prop) => prop.id === "moon");
  const groundProps = DEFAULT_SCENE_PROPS.filter((prop) => prop.id !== "moon");

  const renderTreeUnit = (
    treeIndex: number,
    treeData: { placed: PlacedOrnament[]; overflow: OverflowOrnament[] },
    groupCount: number
  ) => {
    const isActive = !hasGrove || treeIndex === activeTreeIndex;
    const placement = getGroveSlotPlacement(treeIndex, activeTreeIndex, treeCount, isPortraitScene);
    const unitSize = metrics
      ? snapToPhysicalPixel(metrics.treeSize * placement.scale, metrics.dpr)
      : 256;
    const unitDensity =
      groupCount <= 5 ? "sparse" : groupCount >= 12 ? "dense" : "normal";
    const unitStyle: CSSProperties = metrics
      ? {
        left: `${snapToPhysicalPixel(metrics.frameWidth * placement.centerRatio - unitSize / 2, metrics.dpr)}px`,
        top: `${snapToPhysicalPixel(ground - unitSize * 0.97 + metrics.frameHeight * placement.yOffsetRatio, metrics.dpr)}px`,
        width: `${unitSize}px`,
        zIndex: placement.zIndex,
      }
      : treeStyle;

    return (
      <div
        key={`grove-tree-${treeIndex}`}
        className={`nook-scene-tree-anchor${!isActive ? " nook-scene-tree-anchor--back" : ""}${hasGrove && isActive ? " is-active-tree" : ""}${groveTransitionsReady ? " is-animatable" : ""}`}
        style={unitStyle}
        data-tree-index={treeIndex}
        data-tree-active={isActive ? "true" : "false"}
      >
        {lit && isActive && <span className="nook-tree-aura" aria-hidden="true" />}
        {lit && isActive && <span className="nook-tree-light-pool" aria-hidden="true" />}
        <span className="nook-tree-contact-shadow" aria-hidden="true" />
        {customTree ? <img className="nook-scene-tree-img" src={thumbnail(look.tree)} alt="" /> : treeAsset ? (
          <ArtAssetImage
            asset={treeAsset}
            basePath={manifest.basePath}
            alt={resolveArtLabel(treeAsset.labelKey, messages)}
            className="nook-scene-tree-img"
            decorative
          />
        ) : null}

        {lit && !legacy && <img className="nook-scene-tree-img" src={thumbnail(palette)} alt="" />}
        {lit && isActive && (
          <span className="nook-tree-twinkles" aria-hidden="true">
            {TREE_LIGHT_TWINKLES.map((light, idx) => (
              <span
                key={idx}
                className="nook-tree-twinkle"
                style={{
                  left: light.left,
                  top: light.top,
                  width: `${light.size}px`,
                  height: `${light.size}px`,
                  background: light.color,
                  boxShadow: `0 0 ${light.size * 2}px ${light.color}`,
                  animationDelay: light.delay,
                  animationDuration: light.dur,
                }}
              />
            ))}
          </span>
        )}
        {topper && look.topper !== "none" ? (
          <button
            type="button"
            className="nook-scene-topper"
            tabIndex={isActive ? 0 : -1}
            style={hasGrove && !customTopper
              ? {
                left: `${(0.505 - 0.137 / 2) * 100}%`,
                top: `${(0.025 - 0.137 / 2) * 100}%`,
                width: `${0.137 * 100}%`,
              }
              : metrics && customTopper ? anchored(customTopper,
                unitSize / 2, unitSize * 10 / 256, unitSize / 256, metrics.dpr)
                : metrics ? {
                  left: `${snapToPhysicalPixel(unitSize * 0.505 - unitSize * 0.137 / 2, metrics.dpr)}px`,
                  top: `${snapToPhysicalPixel(unitSize * 0.025 - unitSize * 0.137 / 2, metrics.dpr)}px`,
                  width: `${snapToPhysicalPixel(unitSize * 0.137, metrics.dpr)}px`,
                } : undefined}
            aria-label={customTopper?.label ?? messages.art.topperStar}
            aria-hidden={!isActive || undefined}
            onClick={() => {
              onPropInteract?.("topper");
              setTopperSpark((value) => value + 1);
            }}
          >
            {customTopper ? <img src={thumbnail(look.topper)} alt="" /> : propImage({ id: "topper", assetId: "topper.star", x: 0, y: 0, size: 0, mobileX: 0, mobileY: 0, mobileSize: 0, depth: 0 })}
            <span className="nook-topper-halo" aria-hidden="true" />
            <span className="nook-topper-glint" aria-hidden="true" />
            {topperSpark > 0 && <span key={topperSpark} className="nook-topper-pixel-spark" aria-hidden="true" />}
          </button>
        ) : null}

        <div className="nook-scene-layer-items" data-density={unitDensity} aria-hidden={!isActive || undefined}>
          {isActive && !editing && treeData.placed.length === 0 && (treeAnchors.slice(0, 5)).map((anchor, index) => (
            <span
              key={anchor.id}
              className="nook-empty-hook-dot"
              aria-hidden="true"
              style={{
                left: `${anchor.u * 100}%`,
                top: `${anchor.v * 100}%`,
                animationDelay: `${index * -0.65}s`,
              }}
            />
          ))}
          {treeData.placed.map(({ item, anchor, asset }) => {
            const isSelected = selectedOrnamentId === item.id;
            const isHighlighted = highlightedOrnamentId === item.id;
            const badgeLabel = isGuestView ? "" : labelForBadge(item.badge);
            const title = item.badge === "sealed" && revealLabel
              ? `${messages.wish.sealedBadge} ${revealLabel}`
              : badgeLabel;
            return (
              <button
                key={item.id}
                type="button"
                className={`nook-scene-ornament${isHighlighted ? " is-highlighted" : ""}`}
                data-arriving={item.id === arrivingOrnamentId || undefined}
                data-state={isGuestView ? "guest" : item.badge ?? "sealed"}
                tabIndex={isActive ? 0 : -1}
                style={hasGrove ? (() => {
                  const sparse = unitDensity === "sparse";
                  const logicalSpriteSize = sparse ? 36 : unitDensity === "dense" ? 26 : 30;
                  const targetPct = (46 / 256) * 100;
                  const spritePct = (logicalSpriteSize / 46) * 100;
                  return {
                    left: `${anchor.u * 100 - targetPct / 2}%`,
                    top: `${anchor.v * 100 - targetPct * asset.pivot[1]}%`,
                    width: `${targetPct}%`,
                    height: `${targetPct}%`,
                    "--sprite-size": `${spritePct}%`,
                    "--sprite-left": `${(100 - spritePct) / 2}%`,
                    "--sprite-top": `${asset.pivot[1] * (100 - spritePct)}%`,
                  } as CSSProperties;
                })() : metrics ? (() => {
                  const treeScale = unitSize / 256;
                  const sparse = unitDensity === "sparse";
                  const logicalSpriteSize = sparse ? 36 : unitDensity === "dense" ? 26 : 30;
                  const spriteSize = snapToPhysicalPixel(logicalSpriteSize * treeScale, metrics.dpr);
                  const targetSize = Math.max(44, snapToPhysicalPixel(46 * treeScale, metrics.dpr));
                  const anchorX = snapToPhysicalPixel(anchor.u * unitSize, metrics.dpr);
                  const anchorY = snapToPhysicalPixel(anchor.v * unitSize, metrics.dpr);
                  return {
                    left: `${snapToPhysicalPixel(anchorX - targetSize / 2, metrics.dpr)}px`,
                    top: `${snapToPhysicalPixel(anchorY - targetSize * asset.pivot[1], metrics.dpr)}px`,
                    width: `${targetSize}px`,
                    height: `${targetSize}px`,
                    "--sprite-size": `${spriteSize}px`,
                    "--sprite-left": `${snapToPhysicalPixel((targetSize - spriteSize) / 2, metrics.dpr)}px`,
                    "--sprite-top": `${snapToPhysicalPixel(targetSize * asset.pivot[1] - spriteSize * asset.pivot[1], metrics.dpr)}px`,
                  } as CSSProperties;
                })() : { left: `${anchor.u * 100}%`, top: `${anchor.v * 100}%` }}
                aria-label={`${item.label}, ${resolveArtLabel(asset.labelKey, messages)}${title ? `, ${title}` : ""}`}
                aria-pressed={isSelected}
                onClick={() => (isActive ? onSelectOrnament(item.id) : focusTree(treeIndex))}
              >
                {title && isActive && (
                  <span className="nook-scene-hint" aria-hidden="true">
                    <PixelIcon name={item.badge === "sealed" ? "locked" : "sparkle"} />
                    <span>{item.label}</span>
                    <span className="nook-scene-hint__sub">{title}</span>
                  </span>
                )}
                {item.id === arrivingOrnamentId && (
                  <span className="wish-sparks" aria-hidden="true">
                    <PixelIcon name="sparkle" /><PixelIcon name="sparkle" /><PixelIcon name="sparkle" />
                  </span>
                )}
                {!isGuestView && isActive && item.badge === "revealable" && (
                  <>
                    <span className="nook-ornament-ready-halo" aria-hidden="true" />
                    <span className="nook-ready-sparks" aria-hidden="true">
                      <span className="nook-ready-spark nook-ready-spark--1" />
                      <span className="nook-ready-spark nook-ready-spark--2" />
                      <span className="nook-ready-spark nook-ready-spark--3" />
                    </span>
                  </>
                )}
                <span className="nook-ornament-sprite">
                  {asset.id === "ornament.cocoa" && isActive && (
                    <span className="nook-cocoa-steam" aria-hidden="true">
                      <span className="nook-cocoa-puff nook-cocoa-puff--1" />
                      <span className="nook-cocoa-puff nook-cocoa-puff--2" />
                    </span>
                  )}
                  <ArtAssetImage
                    asset={asset}
                    basePath={manifest.basePath}
                    alt={resolveArtLabel(asset.labelKey, messages)}
                    decorative
                    className="nook-scene-ornament-img"
                  />
                </span>
                {!isGuestView && isActive && item.badge === "revealable" && (
                  <span className="nook-ornament-discovery-mark" aria-hidden="true"><PixelIcon name="sparkle" /></span>
                )}
              </button>
            );
          })}
        </div>

        {/* Click anywhere on a background tree to smoothly swap it to center stage */}
        {!isActive && (
          <button
            type="button"
            className="nook-grove-focus-hit"
            aria-label={`View Tree ${treeIndex + 1}, ${groupCount} ${groupCount === 1 ? "wish" : "wishes"}`}
            onClick={() => focusTree(treeIndex)}
          />
        )}

        {hasGrove && (
          <span className="nook-grove-tree-tag" aria-hidden="true">
            Tree {treeIndex + 1} · {groupCount}/{ORNAMENTS_PER_TREE}
          </span>
        )}
      </div>
    );
  };

  const clearingContents = (
    <>
      {metrics && !fitContainer && (
        isPortraitScene ? (
          <>
            {/* Portrait snow clearing overlay with S-curved footpath & bunny paw prints */}
            <img
              src={`${SCENERY_BASE}/winter-dusk-ground-overlay.png`}
              alt=""
              aria-hidden="true"
              className="nook-portrait-ground-overlay"
              style={{
                left: 0,
                top: snapToPhysicalPixel(ground - 56 * unit, metrics.dpr),
                width: metrics.frameWidth,
                height: Math.max(
                  snapToPhysicalPixel(metrics.frameWidth * (323 / 360), metrics.dpr),
                  metrics.frameHeight - (ground - 56 * unit)
                ),
              }}
            />

            {/* Back arc fences framing the clearing */}
            <img
              src={`${SCENERY_BASE}/fence-back-left.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop nook-yard-prop--fence"
              style={{
                left: snapToPhysicalPixel(metrics.frameWidth * 0.02, metrics.dpr),
                top: snapToPhysicalPixel(ground + 24 * unit - 68 * unit, metrics.dpr),
                width: snapToPhysicalPixel(82 * unit, metrics.dpr),
                zIndex: 6,
              }}
            />
            <img
              src={`${SCENERY_BASE}/fence-back-right.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop nook-yard-prop--fence"
              style={{
                left: snapToPhysicalPixel(metrics.frameWidth - 82 * unit - metrics.frameWidth * 0.02, metrics.dpr),
                top: snapToPhysicalPixel(ground + 24 * unit - 68 * unit, metrics.dpr),
                width: snapToPhysicalPixel(82 * unit, metrics.dpr),
                zIndex: 6,
              }}
            />

            {/* Round wooden deck anchoring the tree trunk and presents */}
            <div
              className="nook-tree-deck"
              aria-hidden="true"
              style={{
                left: snapToPhysicalPixel(metrics.frameWidth * 0.5 - 102 * unit, metrics.dpr),
                top: snapToPhysicalPixel(ground + 28 * unit - 112 * unit, metrics.dpr),
                width: snapToPhysicalPixel(204 * unit, metrics.dpr),
                zIndex: 16,
              }}
            >
              <span className="nook-deck-contact-shadow" />
              <img
                src={`${SCENERY_BASE}/tree-deck.png`}
                alt=""
                className="nook-world-prop__image"
              />
              {DECK_SPARKLES.map((s, idx) => (
                <span
                  key={idx}
                  className="nook-deck-sparkle"
                  style={{
                    left: s.left,
                    top: s.top,
                    animationDelay: s.delay,
                    animationDuration: s.dur,
                  }}
                />
              ))}
            </div>

            {/* Foreground corner fences framing the mailbox & pet corner */}
            <img
              src={`${SCENERY_BASE}/fence-front-left.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop nook-yard-prop--fence"
              style={{
                left: snapToPhysicalPixel(-6 * unit, metrics.dpr),
                top: snapToPhysicalPixel(ground + 104 * unit - 78 * unit, metrics.dpr),
                width: snapToPhysicalPixel(94 * unit, metrics.dpr),
                zIndex: 31,
              }}
            />
            <img
              src={`${SCENERY_BASE}/fence-front-right.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop nook-yard-prop--fence"
              style={{
                left: snapToPhysicalPixel(metrics.frameWidth - 88 * unit, metrics.dpr),
                top: snapToPhysicalPixel(ground + 104 * unit - 78 * unit, metrics.dpr),
                width: snapToPhysicalPixel(94 * unit, metrics.dpr),
                zIndex: 31,
              }}
            />

            {/* Tiny wooden MAIL signpost tucked beside the mailbox */}
            <img
              src={`${CUSTOM_DECOR_BASE}/mail-sign.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop"
              style={{
                left: snapToPhysicalPixel(metrics.frameWidth * 0.245, metrics.dpr),
                top: snapToPhysicalPixel(ground + 79 * unit - 40 * unit, metrics.dpr),
                width: snapToPhysicalPixel(32 * unit, metrics.dpr),
                zIndex: 33,
              }}
            />

            {/* Cozy hollow-log shelter behind the companion on the lower-right */}
            {look.pet !== "none" && (
              <img
                src={`${CUSTOM_DECOR_BASE}/log-shelter.png`}
                alt=""
                aria-hidden="true"
                className="nook-yard-prop"
                style={{
                  left: snapToPhysicalPixel(metrics.frameWidth * 0.75, metrics.dpr),
                  top: snapToPhysicalPixel(ground + 68 * unit - 52 * unit, metrics.dpr),
                  width: snapToPhysicalPixel(68 * unit, metrics.dpr),
                  zIndex: 32,
                }}
              />
            )}
          </>
        ) : (
          <>
            {/* Desktop matching yard architecture: full-width seamless ground overlay, fences, deck, mail sign & log shelter */}
            <img
              src={`${SCENERY_BASE}/winter-dusk-ground-overlay.png`}
              alt=""
              aria-hidden="true"
              className="nook-desktop-ground-overlay"
              style={{
                left: snapToPhysicalPixel(-metrics.frameLeft, metrics.dpr),
                top: snapToPhysicalPixel(248 * metrics.scale, metrics.dpr),
                width: metrics.viewportWidth,
                height: Math.max(
                  snapToPhysicalPixel(112 * metrics.scale, metrics.dpr),
                  metrics.viewportHeight - metrics.frameTop - 248 * metrics.scale
                ),
              }}
            />
            <img
              src={`${SCENERY_BASE}/fence-back-left.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop nook-yard-prop--fence"
              style={{
                left: snapToPhysicalPixel(56 * metrics.scale, metrics.dpr),
                top: snapToPhysicalPixel(214 * metrics.scale, metrics.dpr),
                width: snapToPhysicalPixel(74 * metrics.scale, metrics.dpr),
                zIndex: 6,
              }}
            />
            <img
              src={`${SCENERY_BASE}/fence-back-right.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop nook-yard-prop--fence"
              style={{
                left: snapToPhysicalPixel(492 * metrics.scale, metrics.dpr),
                top: snapToPhysicalPixel(214 * metrics.scale, metrics.dpr),
                width: snapToPhysicalPixel(74 * metrics.scale, metrics.dpr),
                zIndex: 6,
              }}
            />
            <div
              className="nook-tree-deck"
              aria-hidden="true"
              style={{
                left: snapToPhysicalPixel((320 - 108) * metrics.scale, metrics.dpr),
                top: snapToPhysicalPixel(248 * metrics.scale, metrics.dpr),
                width: snapToPhysicalPixel(216 * metrics.scale, metrics.dpr),
                zIndex: 16,
              }}
            >
              <span className="nook-deck-contact-shadow" />
              <img
                src={`${SCENERY_BASE}/tree-deck.png`}
                alt=""
                className="nook-world-prop__image"
              />
              {DECK_SPARKLES.map((s, idx) => (
                <span
                  key={idx}
                  className="nook-deck-sparkle"
                  style={{
                    left: s.left,
                    top: s.top,
                    animationDelay: s.delay,
                    animationDuration: s.dur,
                  }}
                />
              ))}
            </div>
            <img
              src={`${SCENERY_BASE}/fence-front-left.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop nook-yard-prop--fence"
              style={{
                left: snapToPhysicalPixel(10 * metrics.scale, metrics.dpr),
                top: snapToPhysicalPixel(280 * metrics.scale, metrics.dpr),
                width: snapToPhysicalPixel(84 * metrics.scale, metrics.dpr),
                zIndex: 30,
              }}
            />
            <img
              src={`${SCENERY_BASE}/fence-front-right.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop nook-yard-prop--fence"
              style={{
                left: snapToPhysicalPixel(548 * metrics.scale, metrics.dpr),
                top: snapToPhysicalPixel(280 * metrics.scale, metrics.dpr),
                width: snapToPhysicalPixel(84 * metrics.scale, metrics.dpr),
                zIndex: 30,
              }}
            />
            <img
              src={`${CUSTOM_DECOR_BASE}/mail-sign.png`}
              alt=""
              aria-hidden="true"
              className="nook-yard-prop"
              style={{
                left: snapToPhysicalPixel(140 * metrics.scale, metrics.dpr),
                top: snapToPhysicalPixel(292 * metrics.scale, metrics.dpr),
                width: snapToPhysicalPixel(26 * metrics.scale, metrics.dpr),
                zIndex: 33,
              }}
            />
            {look.pet !== "none" && (
              <img
                src={`${CUSTOM_DECOR_BASE}/log-shelter.png`}
                alt=""
                aria-hidden="true"
                className="nook-yard-prop"
                style={{
                  left: snapToPhysicalPixel((visibleGifts.length >= 3 ? 484 : 472) * metrics.scale, metrics.dpr),
                  top: snapToPhysicalPixel(286 * metrics.scale, metrics.dpr),
                  width: snapToPhysicalPixel(70 * metrics.scale, metrics.dpr),
                  zIndex: 32,
                }}
              />
            )}
          </>
        )
      )}

      {metrics && slots.map((slot, index) => {
        const id = look.decor[slot];
        const asset = id && sprite(id);
        if (!asset) return null;
        const portraitSlot = PORTRAIT_DECOR_SLOTS[index]!;
        const [dx, dy, maxSize, desktopZ] = DESKTOP_DECOR_ANCHORS[index]!;
        const scale = metrics.portrait
          ? unit * portraitSlot.scale
          : metrics.scale * Math.min(1, maxSize / asset.sceneSize);
        const style = metrics.portrait
          ? {
              ...anchored(
                asset,
                portraitSlot.x * metrics.frameWidth,
                ground + portraitSlot.bottomOffset * unit,
                scale,
                metrics.dpr
              ),
              zIndex: portraitSlot.zIndex,
            }
          : {
              ...anchored(asset, dx * metrics.scale, dy * metrics.scale, scale, metrics.dpr),
              zIndex: desktopZ,
            };
        return <img key={slot} data-slot={slot} className="custom-decor" alt="" src={thumbnail(id)} style={style} />;
      })}
      {groundProps.map((prop) => {
        if (!fitContainer && (prop.id === "fence-left" || prop.id === "fence-right" || prop.id === "cardinal" || prop.id === "holly-left" || prop.id === "holly-right")) {
          return null;
        }
        if (look.decor.leftInner && prop.id === "fence-left") return null;
        if (look.decor.rightInner && ["fence-right", "cardinal"].includes(prop.id)) return null;
        if (look.decor.leftOuter && prop.id === "holly-left") return null;
        if (look.decor.rightOuter && prop.id === "holly-right") return null;
        if (prop.id === "cat") {
          if (look.pet === "none") return null;
          const petStyle = pet && metrics ? {
            ...anchored(pet,
              metrics.portrait
                ? metrics.frameWidth * PORTRAIT_PROP_LAYOUT.cat!.x
                : (visibleGifts.length >= 3 ? 472 : 454) * metrics.scale,
              metrics.portrait
                ? ground + PORTRAIT_PROP_LAYOUT.cat!.bottomOffset * unit
                : 336 * metrics.scale,
              metrics.portrait ? unit * 0.96 : metrics.scale * 0.94, metrics.dpr),
            zIndex: 34,
          } : {};
          const catAssetId = catAwake ? "prop.catSitting" : "prop.catSleeping";
          const catAsset = findAsset(manifest, catAssetId);
          if (!catAsset) return null;
          const desktopCatStyle: CSSProperties | undefined = !isPortraitScene && metrics && prop.id === "cat"
          ? {
              left: snapToPhysicalPixel((visibleGifts.length >= 3 ? 448 : 426) * metrics.scale, metrics.dpr),
              top: snapToPhysicalPixel(286 * metrics.scale, metrics.dpr),
              width: snapToPhysicalPixel(56 * metrics.scale, metrics.dpr),
              zIndex: 34,
            }
          : undefined;
        return (
            <button
              key={prop.id}
              type="button"
              className="nook-world-prop nook-world-prop--cat"
              style={{ ...position(prop), ...desktopCatStyle, ...petStyle }}
              aria-label={look.petName || (pet && "species" in pet ? pet.species : catAwake ? messages.art.awakeCat : messages.art.sleepingCat)}
              aria-pressed={pet ? undefined : catAwake}
              onFocus={() => setNamed(true)}
              onBlur={() => setNamed(false)}
              onClick={() => {
                onPropInteract?.("cat");
                setNamed(true);
                setCatAwake(awake => !awake);
              }}
            >
              <span className="nook-world-prop__contact-shadow" aria-hidden="true" />
              {pet ? <img key={look.pet + catAwake} className="nook-world-prop__image custom-pet" src={thumbnail(look.pet)} alt="" /> : propImage(prop, catAssetId)}
              {!pet && !catAwake && (
                <span className="nook-cat-zs" aria-hidden="true">
                  <span className="nook-cat-z nook-cat-z--1">z</span>
                  <span className="nook-cat-z nook-cat-z--2">z</span>
                </span>
              )}
              {named && look.petName ? (
                <span className="pet-name">{look.petName}</span>
              ) : (
                <span className="nook-scene-hint" aria-hidden="true">
                  <span>{catAwake ? "Awake" : "Sleeping"}</span>
                  <span className="nook-scene-hint__sub">Tap to {catAwake ? "let sleep" : "pet"}</span>
                </span>
              )}
            </button>
          );
        }

        const asset = findAsset(manifest, prop.assetId);
        if (!asset) return null;
        const content = propImage(prop);
        const propStyle = position(prop);
        if (prop.action === "wishes" && !isGuestView && onOpenWishes) {
          const hasReadyWish = revealableWishCount > 0;
          const readyLabel =
            revealableWishCount === 1
              ? "1 wish ready to open"
              : `${revealableWishCount} wishes ready to open`;
          return (
            <button
              key={prop.id}
              type="button"
              className={`nook-world-prop nook-world-prop--mailbox${hasReadyWish ? " has-new-wish" : ""}`}
              style={propStyle}
              aria-label={hasReadyWish ? `${messages.tree.listHeading} — ${readyLabel}` : messages.tree.listHeading}
              onClick={() => {
                onPropInteract?.("mailbox");
                onOpenWishes();
              }}
            >
              <span className="nook-world-prop__contact-shadow" aria-hidden="true" />
              {content}
              {hasReadyWish && (
                <span className="nook-mailbox-badge" aria-hidden="true">
                  <PixelIcon name="sparkle" />
                </span>
              )}
              <span className="nook-scene-hint" aria-hidden="true">
                <PixelIcon name="wish-sealed" />
                <span>{messages.tree.listHeading}</span>
                {hasReadyWish && <span className="nook-scene-hint__sub">{readyLabel}</span>}
              </span>
            </button>
          );
        }

        return (
          <div
            key={prop.id}
            className={`nook-world-prop nook-world-prop--${prop.id}${prop.flipX ? " is-flipped" : ""}`}
            style={propStyle}
            aria-hidden="true"
          >
            {prop.id === "lantern" && (
              <>
                <span className="nook-lantern-snow-pool" />
                <span className="nook-lantern-pixel-glow" />
              </>
            )}
            {prop.id !== "cardinal" && (
              <span className="nook-world-prop__contact-shadow" />
            )}
            {content}
          </div>
        );
      })}

      {assignedTrees.map((treeData, treeIndex) =>
        renderTreeUnit(treeIndex, treeData, treeGroups[treeIndex]?.length ?? 0)
      )}

      {!isGuestView && visibleGifts.length <= 2 && DECOR_PARCELS.map((parcel) => {
        const asset = findAsset(manifest, parcel.assetId);
        if (!asset) return null;
        const style: CSSProperties = isPortraitScene && metrics
          ? {
            width: Math.round(parcel.mobileSize * unit),
            left: Math.round(metrics.frameWidth * parcel.mobileX - (parcel.mobileSize * unit) / 2),
            top: Math.round(ground + parcel.mobileYOffset * unit - parcel.mobileSize * unit * (1 - parcel.bottomPad)),
            zIndex: parcel.depth,
          }
          : metrics
            ? {
              left: `${snapToPhysicalPixel(parcel.x * metrics.scale, metrics.dpr)}px`,
              top: `${snapToPhysicalPixel(parcel.y * metrics.scale, metrics.dpr)}px`,
              width: `${snapToPhysicalPixel(parcel.size * metrics.scale, metrics.dpr)}px`,
              zIndex: parcel.depth,
            }
            : {
              left: `${(parcel.x / 640) * 100}%`,
              top: `${(parcel.y / 360) * 100}%`,
              width: `${(parcel.size / 640) * 100}%`,
              zIndex: parcel.depth,
            };
        return (
          <div key={parcel.id} className="nook-decor-gift" style={style} aria-hidden="true">
            <span className="nook-world-prop__contact-shadow" />
            <ArtAssetImage
              asset={asset}
              basePath={manifest.basePath}
              alt={resolveArtLabel(asset.labelKey, messages)}
              decorative
              className="nook-scene-gift-img"
            />
          </div>
        );
      })}

      {visibleGifts.slice(0, GIFT_SLOTS.length).map(({ item, asset }, index) => (
        <button
          key={item.id}
          type="button"
          className="nook-scene-gift"
          style={isPortraitScene && metrics ? {
            width: Math.round(PORTRAIT_GIFT_SIZE * unit),
            left: Math.round(metrics.frameWidth * PORTRAIT_GIFT_X[index]! - (PORTRAIT_GIFT_SIZE * unit) / 2),
            top: Math.round(ground + PORTRAIT_GIFT_BOTTOM_OFFSET * unit - PORTRAIT_GIFT_SIZE * unit * (1 - DEFAULT_BOTTOM_PAD.gift)),
          } : giftPositionStyle(index, metrics)}
          aria-label={`${item.name}, ${resolveArtLabel(asset.labelKey, messages)}${item.statusLabel ? `, ${item.statusLabel}` : ""}`}
          onClick={() => {
            onPropInteract?.("gift");
            onSelectGift?.(item.id);
          }}
        >
          <span className="nook-world-prop__contact-shadow" aria-hidden="true" />
          <ArtAssetImage
            asset={asset}
            basePath={manifest.basePath}
            alt={resolveArtLabel(asset.labelKey, messages)}
            decorative
            className="nook-scene-gift-img"
          />
          <span className="nook-scene-hint" aria-hidden="true">
            <span>{item.name}</span>
            {item.statusLabel && <span className="nook-scene-hint__sub">{item.statusLabel}</span>}
          </span>
          {item.needsReview && <span className="nook-scene-gift-review" aria-hidden="true" />}
        </button>
      ))}
    </>
  );

  return (
    <div className={`nook-scene-wrapper${fitContainer ? " nook-scene-wrapper--container" : ""}`}>
      <div
        ref={stageRef}
        className={`nook-scene-stage${drawerOpen ? " nook-scene-stage--drawer-open" : ""}${fitContainer ? " nook-scene-stage--container" : ""}`}
        data-sky={sky}
        role="region"
        aria-label={messages.art.environmentTwilight}
      >
        {background ? (
          <ArtAssetImage
            asset={background}
            basePath={manifest.basePath}
            alt={resolveArtLabel(background.labelKey, messages)}
            className="nook-scene-backdrop"
            decorative
            style={backdropStyle}
          />
        ) : null}
        <Snowfall enabled={snowEnabled} flurry={flurry} />
        <div className="nook-sky-twinkles" aria-hidden="true">
          {TWINKLE_STARS.map((star, idx) => (
            <span
              key={idx}
              className="nook-sky-twinkle"
              style={{
                left: star.left,
                top: star.top,
                width: `${star.size}px`,
                height: `${star.size}px`,
                animationDelay: star.delay,
                animationDuration: star.dur,
              }}
            />
          ))}
          <span className="nook-shooting-star" />
        </div>
        <div className="nook-scene-vignette" aria-hidden="true" />
        <div className="nook-snow-drifts" aria-hidden="true" />

        <div
          className="nook-scene-world"
          aria-hidden="false"
          style={worldStyle}
          onPointerDown={handleStagePointerDown}
          onPointerUp={handleStagePointerUp}
        >
          {moonProp && findAsset(manifest, moonProp.assetId) && (
            <div
              className="nook-world-prop nook-world-prop--moon"
              style={position(moonProp)}
              aria-hidden="true"
            >
              <span className="nook-moon-halo" />
              {propImage(moonProp)}
            </div>
          )}

          {clearingContents}

          {!editing && !drawerOpen && !isGuestView && placed.length === 0 && emptyPrompt && (
            <div className="nook-scene-invite" role="region" aria-label="Invite friends">
              <p className="nook-scene-invite__text">{emptyPrompt}</p>
              {onCopyInviteLink && (
                <button
                  type="button"
                  className="nook-scene-invite__btn"
                  disabled={inviteBusy}
                  onClick={onCopyInviteLink}
                >
                  <PixelIcon name={inviteCopied ? "check" : "copy"} />
                  <span>
                    {inviteBusy
                      ? messages.app.loading
                      : inviteCopied
                        ? "Link copied!"
                        : "Copy invite link"}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {(overflow.length > 0 || visibleGifts.length > GIFT_SLOTS.length) && (
        <section className="nook-scene-overflow" aria-label={messages.tree.listHeading}>
          {overflow.length > 0 && (
            <div>
              <h2 className="nook-scene-overflow-title">{messages.tree.listHeading} ({overflow.length})</h2>
              <ul className="nook-scene-overflow-list">
                {overflow.map(({ item, asset }) => (
                  <li key={item.id}>
                    <button type="button" className="nook-scene-overflow-btn" onClick={() => onSelectOrnament(item.id)}>
                      <ArtAssetImage asset={asset} basePath={manifest.basePath} alt={resolveArtLabel(asset.labelKey, messages)} decorative className="nook-scene-overflow-thumb" />
                      <span>{item.label}</span><span>{labelForBadge(item.badge)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {visibleGifts.length > GIFT_SLOTS.length && (
            <div>
              <h2 className="nook-scene-overflow-title">{messages.tree.giftsHeading}</h2>
              <ul className="nook-scene-overflow-list">
                {visibleGifts.slice(GIFT_SLOTS.length).map(({ item, asset }) => (
                  <li key={item.id}>
                    <button type="button" className="nook-scene-overflow-btn" onClick={() => onSelectGift?.(item.id)}>
                      <ArtAssetImage asset={asset} basePath={manifest.basePath} alt={resolveArtLabel(asset.labelKey, messages)} decorative className="nook-scene-overflow-thumb" />
                      <span>{item.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
