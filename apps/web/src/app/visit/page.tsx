"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useApi } from "@/api/ApiProvider";
import { ApiError } from "@/api/client";
import { useSceneManifest } from "@/art/useSceneManifest";
import { AccessibleTreeList } from "@/components/AccessibleTreeList";
import { NightGlassDrawer } from "@/components/NightGlassDrawer";
import { Snowfall } from "@/components/Snowfall";
import { TreeScene, type SceneOrnamentItem } from "@/components/TreeScene";
import { useAuth } from "@/auth/AuthContext";
import { playGentleChime } from "@/components/playGentleChime";
import { PixelButton, PixelIcon } from "@/components/PixelUI";
import { WishComposer } from "@/components/WishComposer";
import type { GuestVisitResponse } from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import { usePollingRefresh } from "@/sync/usePollingRefresh";
import "@/components/ProfileBar.css";

function extractTokenFromHash(): string | null {
  if (typeof window === "undefined") return null;
  const raw = window.location.hash.replace(/^#/, "");
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const token = params.get("token")?.trim();
  return token ? token : null;
}

function formatShortDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export default function VisitPage() {
  const { isAuthenticated } = useAuth();
  const [hung, setHung] = useState<string | null>(null);
  const request = useRef(0);
  const confirmation = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (hung) confirmation.current?.focus({ preventScroll: true });
  }, [hung]);
  const { client, bootstrap } = useApi();
  const messages = getMessages();

  // A second navigation with an identical token must recheck revocation.
  const [invitation, setInvitation] = useState<{ token: string | null } | null>(null);
  const captured = useRef<typeof invitation>(null);
  const token = invitation?.token;
  const tokenChecked = invitation !== null;
  const [visit, setVisit] = useState<GuestVisitResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalidLink, setInvalidLink] = useState(false);
  const [networkFailure, setNetworkFailure] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [accessibleListOpen, setAccessibleListOpen] = useState(false);
  const [selectedOrnamentId, setSelectedOrnamentId] = useState<string | null>(null);
  const manifest = useSceneManifest(bootstrap);

  useEffect(() => {
    const syncToken = () => {
      const next = extractTokenFromHash();
      // Strict Mode can mount the effect again after the fragment was cleared.
      if (next) window.history.replaceState(window.history.state, "", window.location.pathname);
      if (!next && captured.current?.token) return;
      captured.current = { token: next };
      request.current++;
      setComposerOpen(false);
      setHung(null);
      setVisit(null);
      setInvitation(captured.current);
      setNetworkFailure(false);
      setInvalidLink(false);
      setAccessibleListOpen(false);
      setSelectedOrnamentId(null);

    };
    syncToken();
    window.addEventListener("hashchange", syncToken);
    return () => window.removeEventListener("hashchange", syncToken);
  }, []);

  const loadVisit = useCallback(async () => {
    if (!tokenChecked) return;
    if (!token) {
      setVisit(null);
      setInvalidLink(true);
      setLoading(false);
      return;
    }

    const current = ++request.current;
    setErrorMessage(null);
    try {
      const res = await client.visitTree({ token });
      if (current !== request.current) return;
      setNetworkFailure(false);
      setVisit(res);
      setInvalidLink(false);
    } catch (err) {
      if (current !== request.current) return;
      setNetworkFailure(err instanceof TypeError);
      if (err instanceof ApiError && (err.status === 404 || err.code === "RESOURCE_UNAVAILABLE")) {
        setVisit(null);
        setInvalidLink(true);
      } else if (err instanceof ApiError) {
        setErrorMessage(messages.errors[err.code]);
      } else {
        setErrorMessage(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
      return err instanceof ApiError ? err.retryAfterSeconds ?? 0 : 0;
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [client, messages, token, tokenChecked]);

  useEffect(() => {
    if (!tokenChecked) return;
    setLoading(true);
    void loadVisit();
  }, [loadVisit, tokenChecked, invitation]);

  usePollingRefresh(loadVisit, {
    live: false,
    intervalSeconds: bootstrap?.limits.refreshSeconds ?? 20,
    enabled: Boolean(token && (visit || networkFailure) && !invalidLink && !composerOpen),
  });

  const sceneOrnaments: SceneOrnamentItem[] = (visit?.ornaments ?? []).map((o, idx) => ({
    id: o.id,
    styleId: o.styleId,
    placementKey: o.placementKey,
    label: `#${idx + 1}`,
  }));

  const opensNow = !!(visit && bootstrap && Date.parse(bootstrap.serverNow) >= Date.parse(visit.revealAt));
  const shortRevealAt = visit ? formatShortDate(visit.revealAt) : "";
  const ornamentCountLabel =
    sceneOrnaments.length === 0
      ? messages.tree.ornamentCountZero
      : sceneOrnaments.length === 1
        ? messages.tree.ornamentCountOne
        : formatMessage(messages.tree.ornamentCount, { count: sceneOrnaments.length });

  return (
    <div style={{ position: "relative", minHeight: "100dvh" }}>
      <a
        href="#accessible-tree-list"
        className="sr-only"
        onClick={(e) => {
          if (visit) {
            e.preventDefault();
            setAccessibleListOpen(true);
          }
        }}
      >
        {messages.app.skipToSceneList}
      </a>

      {!composerOpen && <header className="nook-hud nook-guest-hud">
        <div className="nook-hud__left">
          <div className="nook-hud__brand">
            <Link href="/" className="nook-hud__wordmark">
              {messages.app.name}
            </Link>
            <PixelIcon name="sparkle" className="nook-hud__brand-sparkle" />
          </div>

          {visit && (
            <div className="nook-hud__identity">
              <h1 className="nook-hud__tree-title">
                {formatMessage(messages.wish.guestHeading, {
                  name: visit.displayName,
                })}
              </h1>
              <p className="nook-hud__tree-meta">
                <span>{ornamentCountLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{opensNow ? "Wishes open now" : `Opens ${shortRevealAt}`}</span>
              </p>
            </div>
          )}
        </div>

        {!invalidLink && (
          <div className="nook-hud__actions">
            <Link href="/" className="nook-hud-pill">
              {messages.wish.goHome}
            </Link>
          </div>
        )}
      </header>}

      <main>
        {loading && !visit && !invalidLink && (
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

        {errorMessage && (
          <div
            style={{
              position: "fixed",
              top: "5.5rem",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 45,
              width: "min(92vw, 30rem)",
            }}
          >
            <section className="nook-card nook-alert-error" role="alert">
              <p style={{ marginTop: 0 }}>{errorMessage}</p>
              <button
                type="button"
                className="nook-btn"
                onClick={() => void loadVisit()}
              >
                {messages.app.retry}
              </button>
            </section>
          </div>
        )}

        {invalidLink && !loading && (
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
            <Snowfall />
            <section
              className="nook-card"
              aria-labelledby="invalid-link-title"
              style={{
                position: "relative",
                zIndex: 25,
                width: "min(100%, 26.5rem)",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
              }}
            >
              <h1
                id="invalid-link-title"
                style={{ fontFamily: "var(--font-display)", margin: 0, fontSize: "24px" }}
              >
                {messages.wish.invalidLinkTitle}
              </h1>
              <p style={{ color: "var(--text-secondary)", margin: 0 }}>
                {messages.wish.invalidLinkBody}
              </p>
              <div>
                <Link href="/" className="nook-btn nook-btn-primary">
                  {messages.wish.goHome}
                </Link>
              </div>
            </section>
          </div>
        )}

        {visit && (
          <>
            <TreeScene
              manifest={manifest}
              treeStyleId={visit.styleId}
              appearance={visit.appearance}
              ornaments={sceneOrnaments}
              gifts={[]}
              isGuestView={true}
              drawerOpen={accessibleListOpen}
              arrivingOrnamentId={hung}
              selectedOrnamentId={selectedOrnamentId}
              onSelectOrnament={(id) => setSelectedOrnamentId(id)}
            />

            {hung ? (
              <section className="wish-success" aria-labelledby="hung-title">
                <h2 id="hung-title" tabIndex={-1} ref={confirmation}>
                  {formatMessage(messages.wish.hungSuccessTitle, { name: visit.displayName })}
                </h2>
                <div>
                  <PixelButton onClick={() => {
                    setHung(null);
                    requestAnimationFrame(() => document.getElementById("hang-wish")?.focus());
                  }}>Back to tree</PixelButton>
                  {visit.canContribute && (
                    <PixelButton
                      variant="cranberry"
                      icon="wish-sealed"
                      onClick={() => {
                        request.current++;
                        setErrorMessage(null);
                        setHung(null);
                        setComposerOpen(true);
                      }}
                    >
                      {messages.wish.hangAnotherWish}
                    </PixelButton>
                  )}
                  {!isAuthenticated && <Link href="/" className="pixel-button is-honey">
                    {messages.wish.createOwnTree}
                  </Link>}
                </div>
              </section>
            ) : visit.canContribute ? (
              <div className="nook-mobile-guest-cta" hidden={composerOpen || accessibleListOpen}>
                <PixelButton variant="cranberry" icon="wish-sealed" id="hang-wish"
                  onClick={() => { request.current++; setErrorMessage(null); setComposerOpen(true); }}>
                  {messages.wish.addWishAction}
                </PixelButton>
              </div>
            ) : (
              <p className="nook-scene-empty-prompt">{messages.wish.guestClosed}</p>
            )}
          </>
        )}

        {visit && (
          <NightGlassDrawer
            open={accessibleListOpen}
            onClose={() => setAccessibleListOpen(false)}
            title={messages.tree.listHeading}
            panelVariant="starlight"
          >
            <AccessibleTreeList
              manifest={manifest}
              ornaments={sceneOrnaments}
              gifts={[]}
              isGuestView={true}
              selectedOrnamentId={selectedOrnamentId ?? undefined}
              onSelectOrnament={(id) => {
                setSelectedOrnamentId(id);
                setAccessibleListOpen(false);
              }}
            />
          </NightGlassDrawer>
        )}

        {visit && token && composerOpen && (
          <WishComposer
            treeToken={token}
            treeOwnerName={visit.displayName}
            revealAt={visit.revealAt}
            opensNow={opensNow}
            manifest={manifest}
            supportedOrnamentIds={bootstrap?.supportedOrnamentIds ??
              manifest.assets.filter(asset => asset.kind === "ornament").map(asset => asset.id)}
            maxWishLength={bootstrap?.limits.maxWishLength ?? 400}
            maxGuestNameLength={bootstrap?.limits.maxGuestNameLength ?? 40}
            onSuccess={({ ornament }, chime) => {
              // Reopening the same link starts a new draft session.
              if (captured.current !== invitation) return;
              setVisit(current => {
                if (!current) return current;
                const ornaments = [...current.ornaments.filter(item => item.id !== ornament.id), ornament];
                const max = bootstrap?.limits.maxOrnamentsPerTree;
                return {
                  ...current,
                  ornaments,
                  canContribute: max !== undefined && ornaments.length >= max ? false : current.canContribute,
                };
              });
              setComposerOpen(false);
              setHung(ornament.id);
              if (chime) playGentleChime();
              void loadVisit();
            }}
            onCancel={() => {
              setComposerOpen(false);
              requestAnimationFrame(() => document.getElementById("hang-wish")?.focus());
            }}
          />
        )}
      </main>
    </div>
  );
}
