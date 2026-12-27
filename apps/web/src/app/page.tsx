"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  playCatChime,
  playGentleChime,
  playGiftRustle,
  playMailboxChime,
  playStarTwinkle,
} from "@/components/playGentleChime";
import { useRouter } from "next/navigation";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useSceneManifest } from "@/art/useSceneManifest";
import { KeepsakeEditor } from "@/keepsakes/Keepsake";
import { Customize } from "@/components/Customize";
import { LandingPage } from "@/components/LandingPage";
import { original, parseAppearance, type Appearance } from "@/art/appearance";
import { PixelIcon, PixelToggle } from "@/components/PixelUI";
import { OrnamentInspector } from "@/components/OrnamentInspector";
import { ProfileBar } from "@/components/ProfileBar";
import { SecretSantaDrawer } from "@/components/SecretSantaDrawer";
import { ShareTreeModal } from "@/components/ShareTreeModal";
import { WeatherPanel, WinterPanel, useWinter } from "@/components/Winter";
import {
  TreeScene,
  type SceneGiftItem,
  type SceneOrnamentItem,
} from "@/components/TreeScene";
import { WishesDrawer } from "@/components/WishesDrawer";
import type {
  ExchangeSummary,
  MeProfile,
  OwnerOrnament,
  TreeSummary,
} from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import { useServerClock } from "@/sync/useServerClock";
import { usePollingRefresh } from "@/sync/usePollingRefresh";

function formatShortSeasonDate(iso: string | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function RevealCountdown({ serverNow, revealAt }: { serverNow: string; revealAt: string }) {
  const { formatCountdown } = useServerClock(serverNow);
  const countdown = formatCountdown(revealAt);
  return countdown.isReached ? formatShortSeasonDate(revealAt) : `${countdown.text} to reveal`;
}

function getExchangeStatusLabel(ex: ExchangeSummary): string {
  if (ex.phase === "paused") return "Paused";
  if (ex.needsReview) return "Action needed";
  switch (ex.phase) {
    case "open":
      return "Recruiting";
    case "drawn":
      return "Matched";
    case "revealed":
      return "Revealed";
    case "ended":
    default:
      return "Ended";
  }
}

export default function HomePage() {
  const { sessionVersion, userId } = useAuth();
  const { bootstrap } = useApi();
  return <HomeScene key={JSON.stringify([sessionVersion, userId, bootstrap?.season.id])} />;
}

function HomeScene() {
  const router = useRouter();
  const {
    userId,
    isAuthenticated,
    authLoading,
  } = useAuth();
  const { client, bootstrap, bootstrapLoading, bootstrapError, refreshBootstrap } =
    useApi();
  const messages = getMessages();

  const [profile, setProfile] = useState<MeProfile | null>(null);
  const [tree, setTree] = useState<TreeSummary | null>(null);
  const [canCreateTree, setCanCreateTree] = useState(false);
  const [ornaments, setOrnaments] = useState<OwnerOrnament[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [creatingTree, setCreatingTree] = useState(false);

  const [exchanges, setExchanges] = useState<ExchangeSummary[]>([]);
  const [exchangesLoading, setExchangesLoading] = useState(false);
  const [exchangesError, setExchangesError] = useState<string | null>(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [latestShareUrl, setLatestShareUrl] = useState<string | null>(null);
  const [shareJustCopied, setShareJustCopied] = useState(false);
  const [inviteCopying, setInviteCopying] = useState(false);
  const shareCopyTimerRef = useRef<number | null>(null);

  const [wishesDrawerOpen, setWishesDrawerOpen] = useState(false);
  const [secretSantaDrawerOpen, setSecretSantaDrawerOpen] = useState(false);
  const [selectedExchangeId, setSelectedExchangeId] = useState<string | null>(null);
  const [hoveredOrnamentId, setHoveredOrnamentId] = useState<string | null>(null);

  const winter = useWinter();
  const snowEnabled = winter.snow !== "Off";
  const [lightsEnabled, setLightsEnabled] = useState(true);
  const [history, setHistory] = useState<Appearance[]>([]);
  const draft = history.at(-1);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const closeEditor = () => {
    setHistory([]);
    setSaveError(false);
    requestAnimationFrame(() => document.getElementById("customize-tree")?.focus());
  };
  const [soundEnabled, setSoundEnabled] = useState(false);

  const manifest = useSceneManifest(bootstrap);
  const [selectedOrnament, setSelectedOrnament] = useState<OwnerOrnament | null>(null);

  const seasonId = bootstrap?.season.id ?? null;

  const treeRequest = useRef(0);
  const loadTree = useCallback(async () => {
    if (!isAuthenticated || !seasonId) return;
    const request = ++treeRequest.current;
    setTreeLoading(true);
    setTreeError(null);
    try {
      const res = await client.getMeTree(seasonId);
      if (request !== treeRequest.current) return;
      setTree(res.tree);
      setCanCreateTree(res.canCreateTree);
      setOrnaments(res.ornaments);
      setSelectedOrnament(previous => previous
        ? res.ornaments.find(item => item.id === previous.id) ?? null
        : null);
    } catch (err) {
      if (request !== treeRequest.current) return;
      if (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404)) {
        setTree(null);
        setOrnaments([]);
        setSelectedOrnament(null);
        setLatestShareUrl(null);
      }
      if (err instanceof ApiError) {
        setTreeError(messages.errors[err.code]);
      } else {
        setTreeError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
      return err instanceof ApiError ? err.retryAfterSeconds ?? 0 : 0;
    } finally {
      if (request === treeRequest.current) setTreeLoading(false);
    }
  }, [client, isAuthenticated, messages, seasonId]);

  const exchangesRequest = useRef(0);
  const loadExchanges = useCallback(async () => {
    if (!isAuthenticated || !seasonId) return;
    const request = ++exchangesRequest.current;
    setExchangesLoading(true);
    setExchangesError(null);
    try {
      const res = await client.getMeExchanges(seasonId);
      if (request !== exchangesRequest.current) return;
      setExchanges(res.exchanges);
      setSelectedExchangeId(id => res.exchanges.some(item => item.id === id) ? id : null);
    } catch (err) {
      if (request !== exchangesRequest.current) return;
      setExchanges([]);
      setSelectedExchangeId(null);
      if (err instanceof ApiError) {
        setExchangesError(messages.errors[err.code]);
      } else {
        setExchangesError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
      return err instanceof ApiError ? err.retryAfterSeconds ?? 0 : 0;
    } finally {
      if (request === exchangesRequest.current) setExchangesLoading(false);
    }
  }, [client, isAuthenticated, messages, seasonId]);

  useEffect(() => {
    if (!seasonId) return;
    void loadTree();
    void loadExchanges();
  }, [isAuthenticated, loadExchanges, loadTree, seasonId, userId]);

  const refreshAll = useCallback(async () => {
    const results = await Promise.all([loadTree(), loadExchanges()]);
    const retries = results.filter((wait): wait is number => typeof wait === "number");
    if (retries.length) return Math.max(...retries);
  }, [loadExchanges, loadTree]);

  usePollingRefresh(refreshAll, {
    intervalSeconds: bootstrap?.limits.refreshSeconds ?? 20,
    enabled: isAuthenticated && Boolean(seasonId),
  });

  const saveAppearance = async () => {
    if (!tree || !draft || saving) return;
    setSaving(true);
    try {
      const updated = await client.patchTree(tree.id, {
        styleId: tree.styleId, expectedVersion: tree.version, appearance: draft,
      });
      setTree(current => current?.id === updated.id ? updated : current);
      setLightsEnabled(true);
      closeEditor();
    } catch (err) {
      if (err instanceof ApiError && err.code === "VERSION_CONFLICT") await loadTree();
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTree = async () => {
    if (!bootstrap) return;
    setCreatingTree(true);
    setTreeError(null);
    try {
      const created = await client.createTree({
        seasonId: bootstrap.season.id,
        styleId: bootstrap.supportedTreeStyles[0] ?? "spruce",
        idempotencyKey: createIdempotencyKey(),
      });
      setTree(created);
      setCanCreateTree(false);
      setOrnaments([]);
    } catch (err) {
      if (err instanceof ApiError) {
        setTreeError(messages.errors[err.code]);
      } else {
        setTreeError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setCreatingTree(false);
    }
  };

  const ornamentCountLabel =
    ornaments.length === 0
      ? messages.tree.ornamentCountZero
      : ornaments.length === 1
        ? messages.tree.ornamentCountOne
        : formatMessage(messages.tree.ornamentCount, { count: ornaments.length });

  const ownerName = profile?.displayName ?? tree?.displayName ?? "";
  const seasonRevealDate = formatShortSeasonDate(bootstrap?.season.wishRevealAt);

  const sceneOrnaments: SceneOrnamentItem[] = ornaments.map((o) => ({
    id: o.id,
    styleId: o.styleId,
    placementKey: o.placementKey,
    label: o.isAnonymous
      ? messages.wish.anonymousSender
      : o.senderLabel ?? messages.wish.anonymousSender,
    badge: o.state,
  }));

  const selected = exchanges.find(item => item.id === selectedExchangeId);
  const sceneGifts: SceneGiftItem[] = exchanges.map((ex) => ({
    id: ex.id,
    styleId: ex.giftStyleId,
    name: ex.name,
    statusLabel: getExchangeStatusLabel(ex),
    needsReview: ex.needsReview,
    isOpen: ex.phase === "revealed",
  }));

  const handleSelectOrnamentById = (id: string) => {
    if (saving) return;
    if (draft) { setHistory([]); setSaveError(false); }
    setWishesDrawerOpen(false);
    setHoveredOrnamentId(null);
    const target = ornaments.find((o) => o.id === id) ?? null;
    if (target?.state === "revealable" && soundEnabled) {
      playGentleChime();
    }
    setSelectedOrnament(target);
  };

  const handleSelectGiftById = (id: string) => {
    if (saving) return;
    if (draft) { setHistory([]); setSaveError(false); }
    setWishesDrawerOpen(false);
    setSelectedExchangeId(id);
    setSecretSantaDrawerOpen(true);
  };

  const handleShareClick = () => {
    setWishesDrawerOpen(false);
    setSecretSantaDrawerOpen(false);
    setShareOpen(true);
  };

  useEffect(() => {
    return () => {
      if (shareCopyTimerRef.current !== null) {
        window.clearTimeout(shareCopyTimerRef.current);
      }
    };
  }, []);

  const handleShareCopied = () => {
    setShareJustCopied(true);
    if (shareCopyTimerRef.current !== null) {
      window.clearTimeout(shareCopyTimerRef.current);
    }
    shareCopyTimerRef.current = window.setTimeout(() => {
      setShareJustCopied(false);
      shareCopyTimerRef.current = null;
    }, 2600);
  };

  const handleQuickCopyInviteLink = useCallback(async () => {
    if (!tree || inviteCopying) return;
    setInviteCopying(true);
    try {
      let url = latestShareUrl;
      if (!url) {
        const res = await client.issueTreeLink(tree.id, {
          expectedVersion: tree.version,
          idempotencyKey: createIdempotencyKey(),
        });
        url = res.shareUrl;
        setLatestShareUrl(res.shareUrl);
        setTree((prev) =>
          prev
            ? {
                ...prev,
                shareActive: true,
                shareExpiresAt: res.expiresAt,
                version: res.version,
              }
            : prev
        );
      }
      const absoluteUrl =
        url.startsWith("/") && typeof window !== "undefined"
          ? `${window.location.origin}${url}`
          : url;
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        setShareOpen(true);
        return;
      }
      await navigator.clipboard.writeText(absoluteUrl);
      handleShareCopied();
    } catch {
      // Fall back to ShareTreeModal so the user can manually select/copy or retry.
      setShareOpen(true);
    } finally {
      setInviteCopying(false);
    }
  }, [client, inviteCopying, latestShareUrl, tree]);

  const revealableWishCount = ornaments.filter((o) => o.state === "revealable").length;
  const readyOrnament = ornaments.find((o) => o.state === "revealable") ?? null;
  const anyWishRevealable = Boolean(readyOrnament);
  const anyExchangeNeedsReview = exchanges.some(
    (ex) => ex.needsReview || ex.phase === "paused"
  );
  const anyDrawerOpen = wishesDrawerOpen || secretSantaDrawerOpen;

  const readySenderLabel = readyOrnament
    ? readyOrnament.isAnonymous || !readyOrnament.senderLabel
      ? "A wish"
      : `${readyOrnament.senderLabel}’s wish`
    : null;

  const treeIdentitySlot = tree ? (
    <div className="nook-hud__identity nook-owner">
      <h1 className="nook-hud__tree-title">
        {formatMessage(messages.tree.ownerHeading, { name: ownerName })}
      </h1>
      <p className="nook-hud__tree-meta">
        <span>{ornamentCountLabel}</span>
        {exchanges.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {exchanges.length === 1
                ? "1 exchange"
                : `${exchanges.length} exchanges`}
            </span>
          </>
        )}
        <span className="nook-hud__countdown-badge">
          <PixelIcon name="star" />
          {bootstrap && <RevealCountdown serverNow={bootstrap.serverNow} revealAt={bootstrap.season.wishRevealAt} />}
        </span>
      </p>
    </div>
  ) : null;

  const seasonYear = bootstrap?.season.labelKey.match(/\d{4}/)?.[0] ?? bootstrap?.season.acceptingWishesUntil.slice(0, 4) ?? "";
  const portraitScene = {
    manifest, style: tree?.styleId ?? "", appearance: tree?.appearance, lights: lightsEnabled,
    ornaments: sceneOrnaments.map(o => ({ ...o, label: "" })),
  };

  const hudActionsSlot = tree ? (
    <>
      <button
        type="button"
        id="customize-tree"
        className="nook-hud-pill"
        aria-label="Customise"
        onClick={() => {
          setWishesDrawerOpen(false);
          setSecretSantaDrawerOpen(false);
          setHistory([parseAppearance(tree.appearance) ?? original]);
        }}
      >
        <PixelIcon name="edit" />
        <span className="nook-hud-pill__label-hide-mobile"><span className="desktop-label">Customise</span><span className="mobile-label">Edit</span></span>
      </button>

      <button
        type="button"
        className={`nook-hud-pill ${wishesDrawerOpen ? "nook-hud-pill--active" : ""}`}
        aria-label={`Wishes (${ornaments.length})`}
        onClick={() => {
          setSecretSantaDrawerOpen(false);
          setWishesDrawerOpen((prev) => !prev);
        }}
      >
        <PixelIcon name="wish-sealed" />
        <span className="nook-hud-pill__label-hide-mobile">Wishes</span>
        <span className="nook-hud-pill__count">{ornaments.length}</span>
        {anyWishRevealable && (
          <span
            className="nook-hud-pill__dot nook-hud-pill__dot--gold"
            aria-hidden="true"
          />
        )}
      </button>

      <button
        type="button"
        className={`nook-hud-pill ${secretSantaDrawerOpen ? "nook-hud-pill--active" : ""
          }`}
        aria-label={`${messages.tree.giftsHeading} (${exchanges.length})`}
        onClick={() => {
          setWishesDrawerOpen(false);
          setSelectedExchangeId(null);
          setSecretSantaDrawerOpen((prev) => !prev);
        }}
      >
        <PixelIcon name="gift" />
        <span className="nook-hud-pill__label-hide-mobile">
          {messages.tree.giftsHeading}
        </span>
        <span className="nook-hud-pill__count">{exchanges.length}</span>
        {anyExchangeNeedsReview && (
          <span
            className="nook-hud-pill__dot nook-hud-pill__dot--crimson"
            aria-hidden="true"
          />
        )}
      </button>

      <button
        type="button"
        className="nook-hud-cta"
        aria-label={shareJustCopied ? messages.share.copied : messages.tree.shareTreeAction}
        onClick={handleShareClick}
      >
        {shareJustCopied ? <PixelIcon name="check" /> : <PixelIcon name="share" />}
        <span className="nook-hud-pill__label-hide-mobile">
          <span className="desktop-label">{shareJustCopied ? messages.share.copied : messages.tree.shareTreeAction}</span>
          <span className="mobile-label">{shareJustCopied ? "Copied" : "Share"}</span>
        </span>
      </button>
    </>
  ) : null;

  const ambientControls = (
    <div className="nook-ambient-controls" aria-label="Scene ambiance">
      <PixelToggle
        icon="snow"
        className="nook-ambient-btn"
        aria-label="Toggle snowfall"
        aria-pressed={snowEnabled}
        onClick={() => winter.changeSnow(snowEnabled ? "Off" : "Light")}
      >
        Snow
      </PixelToggle>
      <WeatherPanel winter={winter} />
      <PixelToggle
        icon="lights"
        className="nook-ambient-btn"
        aria-label="Toggle tree lights"
        aria-pressed={tree?.appearance?.lights !== "off" && lightsEnabled}
        disabled={tree?.appearance?.lights === "off"}
        onClick={() => setLightsEnabled((v) => !v)}
      >
        Lights
      </PixelToggle>
      <PixelToggle
        icon={soundEnabled ? "sound" : "mute"}
        className="nook-ambient-btn"
        aria-label={soundEnabled ? "Mute chime" : "Enable chime"}
        aria-pressed={soundEnabled}
        onClick={() => {
          const next = !soundEnabled;
          setSoundEnabled(next);
          if (next) playGentleChime();
        }}
      >
        Chime
      </PixelToggle>
      <WinterPanel />
    </div>
  );

  return (
    <div style={{ position: "relative", minHeight: "100dvh" }}>
      <a
        href="#accessible-tree-list"
        className="sr-only"
        onClick={(e) => {
          if (tree) {
            e.preventDefault();
            if (saving) return;
            if (draft) { setHistory([]); setSaveError(false); }
            setSecretSantaDrawerOpen(false);
            setWishesDrawerOpen(true);
            window.requestAnimationFrame(() => {
              document.getElementById("accessible-tree-list")?.focus();
            });
          }
        }}
      >
        {messages.app.skipToSceneList}
      </a>

      {isAuthenticated && (
        <ProfileBar
          onProfileChange={setProfile}
          leftSlot={treeIdentitySlot}
          extraActions={hudActionsSlot}
        />
      )}

      <main>
        {bootstrapError && (
          <div
            style={{
              position: "fixed",
              top: "5rem",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 45,
              width: "min(92vw, 30rem)",
            }}
          >
            <section className="nook-card nook-alert-error" role="alert">
              <p style={{ marginTop: 0 }}>{bootstrapError}</p>
              <button
                type="button"
                className="nook-btn"
                onClick={() => void refreshBootstrap()}
              >
                {messages.app.retry}
              </button>
            </section>
          </div>
        )}

        {authLoading && !isAuthenticated ? (
          <div
            style={{
              minHeight: "100dvh",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "var(--space-4)",
              background: "linear-gradient(180deg, #1b123c 0%, #241958 56%, #2c297a 100%)",
            }}
          >
            <section className="nook-card" role="status">
              <p style={{ margin: 0, color: "var(--text-secondary)" }}>
                {messages.app.loading}
              </p>
            </section>
          </div>
        ) : !isAuthenticated ? (
          <LandingPage
            manifest={manifest}
            snowEnabled={snowEnabled}
            sky={winter.phase}
            flurry={winter.flurry}
          />
        ) : (
          <>
            {(bootstrapLoading || treeLoading) && !tree && (
              <div
                style={{
                  minHeight: "100dvh",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "var(--space-4)",
                }}
              >
                <section className="nook-card" role="status">
                  <p style={{ margin: 0, color: "var(--text-secondary)" }}>
                    {messages.app.loading}
                  </p>
                </section>
              </div>
            )}

            {treeError && !tree && (
              <div
                style={{
                  minHeight: "100dvh",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "var(--space-4)",
                }}
              >
                <section className="nook-card nook-alert-error" role="alert">
                  <p style={{ marginTop: 0 }}>{treeError}</p>
                  <button
                    type="button"
                    className="nook-btn"
                    onClick={() => void loadTree()}
                  >
                    {messages.app.retry}
                  </button>
                </section>
              </div>
            )}

            {!treeLoading && canCreateTree && !tree && (
              <div
                style={{
                  position: "relative",
                  minHeight: "100dvh",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "var(--space-4)",
                  overflow: "hidden",
                }}
              >
                <div className="nook-welcome-backdrop" aria-hidden="true" inert>
                  <TreeScene
                    manifest={manifest}
                    treeStyleId={bootstrap?.supportedTreeStyles[0] ?? "spruce"}
                    ornaments={[]}
                    gifts={[]}
                    isGuestView={true}
                    snowEnabled={snowEnabled}
                    sky={winter.phase}
                    flurry={winter.flurry}
                    lightsEnabled={true}
                    emptyPrompt={null}
                    onSelectOrnament={() => { }}
                  />
                </div>
                <div className="nook-welcome-scrim" aria-hidden="true" />
                <section
                  className="nook-card nook-welcome-card"
                  aria-labelledby="create-tree-heading"
                  style={{
                    position: "relative",
                    zIndex: 25,
                    width: "min(100%, 26.5rem)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                  }}
                >
                  <h1
                    id="create-tree-heading"
                    style={{
                      fontFamily: "var(--font-display)",
                      margin: 0,
                      fontSize: "28px",
                    }}
                  >
                    {messages.app.name}
                  </h1>
                  <p style={{ color: "var(--text-secondary)", margin: 0 }}>
                    {messages.app.tagline}
                  </p>
                  <div>
                    <button
                      type="button"
                      className="nook-btn nook-btn-primary"
                      onClick={() => void handleCreateTree()}
                      disabled={creatingTree || !bootstrap}
                    >
                      {creatingTree
                        ? messages.app.saving
                        : messages.tree.createTreeAction}
                    </button>
                  </div>
                </section>
              </div>
            )}

            {tree && (
              <>
                <Customize open={!!draft} draft={draft ?? parseAppearance(tree.appearance) ?? original} saving={saving} error={saveError} ambientControls={ambientControls}
                  portrait={<KeepsakeEditor card={{
                    kind: "portrait", name: tree.displayName, season: seasonYear,
                    tree: { ...portraitScene, appearance: draft ?? tree.appearance },
                  }} />}
                  change={next => { setSaveError(false); setHistory(prev => [...prev, next]); }}
                  undo={history.length > 1 ? () => { setSaveError(false); setHistory(prev => prev.slice(0, -1)); } : undefined}
                  close={closeEditor} save={saveAppearance} />
                <TreeScene
                  editing={!!draft}
                  appearance={draft ?? tree.appearance}
                  manifest={manifest}
                  treeStyleId={tree.styleId}
                  ornaments={sceneOrnaments}
                  gifts={sceneGifts}
                  isGuestView={false}
                  drawerOpen={anyDrawerOpen || !!draft}
                  snowEnabled={snowEnabled}
                  sky={winter.phase}
                  flurry={winter.flurry}
                  lightsEnabled={lightsEnabled}
                  selectedOrnamentId={selectedOrnament?.id ?? null}
                  highlightedOrnamentId={hoveredOrnamentId}
                  emptyPrompt={messages.tree.emptyOwnerHint}
                  revealLabel={seasonRevealDate}
                  revealableWishCount={revealableWishCount}
                  inviteCopied={shareJustCopied}
                  inviteBusy={inviteCopying}
                  onCopyInviteLink={() => void handleQuickCopyInviteLink()}
                  onSelectOrnament={handleSelectOrnamentById}
                  onSelectGift={handleSelectGiftById}
                  onOpenWishes={() => {
                    if (saving) return;
                    if (draft) { setHistory([]); setSaveError(false); }
                    setSecretSantaDrawerOpen(false);
                    setWishesDrawerOpen(true);
                  }}
                  onPropInteract={(kind) => {
                    if (!soundEnabled) return;
                    if (kind === "mailbox") playMailboxChime();
                    else if (kind === "topper") playStarTwinkle();
                    else if (kind === "cat") playCatChime();
                    else if (kind === "gift") playGiftRustle();
                    else playGentleChime();
                  }}
                />

                {!draft && readyOrnament &&
                  readySenderLabel &&
                  !anyDrawerOpen &&
                  !selectedOrnament &&
                  !shareOpen && (
                    <button
                      type="button"
                      className="nook-unwrap-toast"
                      aria-label={`${readySenderLabel} is ready to unwrap`}
                      onClick={() => handleSelectOrnamentById(readyOrnament.id)}
                    >
                      <PixelIcon name="sparkle" />
                      <span className="desktop-label">{readySenderLabel} is ready to unwrap</span>
                      <span className="mobile-label">Unwrap wish</span>
                      <PixelIcon name="forward" />
                    </button>
                  )}
              </>
            )}

            {tree && (
              <WishesDrawer
                open={wishesDrawerOpen}
                ornaments={ornaments}
                manifest={manifest}
                seasonRevealAt={bootstrap?.season.wishRevealAt}
                onClose={() => {
                  setHoveredOrnamentId(null);
                  setWishesDrawerOpen(false);
                }}
                onSelectOrnament={handleSelectOrnamentById}
                onHoverOrnament={setHoveredOrnamentId}
                onShareTree={() => {
                  setWishesDrawerOpen(false);
                  setShareOpen(true);
                }}
              />
            )}

            {tree && (
              <SecretSantaDrawer
                key={JSON.stringify([selected?.id, selected?.phase, secretSantaDrawerOpen])}
                open={secretSantaDrawerOpen}
                exchanges={exchanges}
                loading={exchangesLoading}
                error={exchangesError}
                selectedExchangeId={selected?.id ?? null}
                seasonId={seasonId}
                supportedCurrencies={bootstrap?.supportedCurrencies ?? ["USD"]}
                defaultTimeZone={bootstrap?.season.timeZone ?? "UTC"}
                serverNowIso={bootstrap?.serverNow ?? null}
                onSelectExchange={setSelectedExchangeId}
                onRetryList={() => void loadExchanges()}
                onExchangesChanged={() => void loadExchanges()}
                onExchangeCreated={(created) => {
                  setSecretSantaDrawerOpen(false);
                  router.push(`/exchanges/${encodeURIComponent(created.id)}`);
                }}
                onClose={() => {
                  setSecretSantaDrawerOpen(false);
                  setSelectedExchangeId(null);
                }}
              />
            )}

            {tree && selectedOrnament && (
              <OrnamentInspector
                key={selectedOrnament.id}
                recipient={ownerName}
                treeId={tree.id}
                treeVersion={tree.version}
                ornament={selectedOrnament}
                manifest={manifest}
                serverNowIso={bootstrap?.serverNow ?? null}
                onClose={() => setSelectedOrnament(null)}
                onUpdated={() => {
                  void loadTree();
                }}
              />
            )}

            {tree && shareOpen && (
              <ShareTreeModal
                season={seasonYear}
                scene={portraitScene}
                open={shareOpen}
                tree={tree}
                initialShareUrl={latestShareUrl}
                onClose={() => setShareOpen(false)}
                onCopied={handleShareCopied}
                onRefreshTree={() => void loadTree()}
                onTreeUpdated={(update) => {
                  setTree((prev) =>
                    prev
                      ? {
                        ...prev,
                        shareActive: update.shareActive,
                        shareExpiresAt: update.shareExpiresAt,
                        version: update.version,
                      }
                      : prev
                  );
                  if (update.shareUrl !== undefined) {
                    setLatestShareUrl(update.shareUrl);
                  }
                }}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
