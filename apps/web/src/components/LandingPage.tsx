"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { DEFAULT_SCENE_MANIFEST, type SceneManifest } from "@/art/manifest";
import { useAuth } from "@/auth/AuthContext";
import { PixelDivider, PixelIcon } from "@/components/PixelUI";
import { TreeScene } from "@/components/TreeScene";
import { getMessages } from "@/i18n/messages";
import "./LandingPage.css";

const SHOWCASE_SPRITES = [
  { label: "Penguin", src: "/art/nook/runtime/ornaments/penguin.png" },
  { label: "Hot Cocoa", src: "/art/nook/runtime/ornaments/cocoa.png" },
  { label: "Heart", src: "/art/nook/runtime/ornaments/heart.png" },
  { label: "Gingerbread", src: "/art/nook/runtime/ornaments/gingerbread.png" },
  { label: "Snowman", src: "/art/Nook-Customization/runtime/decor/snowman.png" },
  { label: "Fox Pup", src: "/art/Nook-Customization/runtime/pets/fox.png" },
] as const;

export interface LandingPageProps {
  manifest?: SceneManifest;
  snowEnabled?: boolean;
  sky?: string;
  flurry?: boolean;
}

export function LandingPage({
  manifest = DEFAULT_SCENE_MANIFEST,
  snowEnabled = true,
  sky = "Dusk",
  flurry = false,
}: LandingPageProps) {
  const { isFixtureMode, devAccounts, signIn } = useAuth();
  const messages = getMessages();
  const [selectedDevAccount, setSelectedDevAccount] = useState<string>(
    devAccounts[0]?.userId ?? ""
  );

  const handleQuickDevSignIn = (event: FormEvent) => {
    event.preventDefault();
    void signIn(selectedDevAccount || devAccounts[0]?.userId);
  };

  return (
    <div className="nook-landing">
      <header className="nook-landing-nav">
        <Link href="/" className="nook-landing-nav__brand">
          <span>{messages.app.name}</span>
          <PixelIcon name="sparkle" className="nook-hud__brand-sparkle" />
        </Link>
        <nav className="nook-landing-nav__actions" aria-label="Account navigation">
          <Link href="/auth" className="nook-landing-nav__link">
            {messages.auth.signInAction}
          </Link>
          <Link
            href="/auth?mode=signup"
            className="nook-btn nook-btn-danger"
            style={{
              minHeight: 44,
              display: "inline-flex",
              alignItems: "center",
              padding: "0 14px",
              whiteSpace: "nowrap",
            }}
          >
            Get started
          </Link>
        </nav>
      </header>

      <section
        className="nook-landing-hero"
        data-sky={sky}
        aria-labelledby="landing-hero-title"
      >
        <div className="nook-landing-hero__sky-tint" aria-hidden="true" />
        <div className="nook-landing-hero__content">
          <span className="nook-landing-eyebrow">
            <PixelIcon name="star" />
            <span>Winter 2026 Season</span>
          </span>
          <h1 id="landing-hero-title" className="nook-landing-hero__title">
            A cozy winter home for wishes &amp; Secret Santa
          </h1>
          <p className="nook-landing-hero__subtitle">
            Grow your own lit tree, invite friends to hang sealed notes, and run private gift exchanges in one calm space.
          </p>
          <div className="nook-landing-hero__ctas">
            <Link
              href="/auth?mode=signup"
              className="nook-btn nook-btn-primary nook-landing-btn-lg"
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <PixelIcon name="tree" />
              <span>Create your tree</span>
            </Link>
            <Link
              href="/auth"
              className="nook-btn nook-landing-btn-lg"
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <PixelIcon name="profile" />
              <span>{messages.auth.signInAction}</span>
            </Link>
          </div>
        </div>

        <div className="nook-landing-hero__scene" aria-hidden="true" inert>
          <TreeScene
            fitContainer={true}
            manifest={manifest}
            treeStyleId="spruce"
            ornaments={[
              { id: "preview-1", styleId: "penguin", placementKey: "slot_01", label: "Penguin", badge: "sealed" },
              { id: "preview-2", styleId: "cocoa", placementKey: "slot_02", label: "Cocoa", badge: "sealed" },
              { id: "preview-3", styleId: "heart", placementKey: "slot_03", label: "Heart", badge: "revealable" },
            ]}
            gifts={[]}
            isGuestView={true}
            snowEnabled={snowEnabled}
            sky={sky}
            flurry={flurry}
            lightsEnabled={true}
            emptyPrompt={null}
            onSelectOrnament={() => {}}
          />
          <a href="#how-it-works" className="nook-landing-scroll-hint">
            <span>See how it works</span>
            <span aria-hidden="true">↓</span>
          </a>
        </div>
      </section>

      <div className="nook-landing-body">
        <section
          id="how-it-works"
          className="nook-landing-section"
          aria-labelledby="how-heading"
        >
          <div className="nook-landing-section__head">
            <p className="nook-landing-kicker">Three simple steps</p>
            <h2 id="how-heading" className="nook-landing-heading">
              How Nook works
            </h2>
            <p className="nook-landing-lead">
              No cluttered feeds or loud notifications — just one warm winter clearing shared with the people you care about.
            </p>
          </div>

          <div className="nook-landing-steps">
            <article className="nook-landing-glass-card">
              <div className="nook-landing-step__top">
                <PixelIcon name="tree" size={32} />
                <span className="nook-landing-step__num">01</span>
              </div>
              <h3 className="nook-landing-card__title">Grow your tree</h3>
              <p className="nook-landing-card__body">
                Pick a snowy spruce, lights, topper, companion pet, and yard props to make the clearing yours.
              </p>
            </article>

            <article className="nook-landing-glass-card">
              <div className="nook-landing-step__top">
                <PixelIcon name="share" size={32} />
                <span className="nook-landing-step__num">02</span>
              </div>
              <h3 className="nook-landing-card__title">Share your link</h3>
              <p className="nook-landing-card__body">
                Friends visit without creating an account, choose an ornament, and tuck a hidden wish onto your branches.
              </p>
            </article>

            <article className="nook-landing-glass-card">
              <div className="nook-landing-step__top">
                <PixelIcon name="wish-open" size={32} />
                <span className="nook-landing-step__num">03</span>
              </div>
              <h3 className="nook-landing-card__title">Unwrap on reveal day</h3>
              <p className="nook-landing-card__body">
                Every note stays sealed as a keepsake envelope until Jan 1, then opens on warm stationery with sparkles.
              </p>
            </article>
          </div>
        </section>

        <PixelDivider />

        <section className="nook-landing-section" aria-labelledby="features-heading">
          <div className="nook-landing-section__head">
            <p className="nook-landing-kicker">Built for warmth &amp; privacy</p>
            <h2 id="features-heading" className="nook-landing-heading">
              Two traditions, one calm place
            </h2>
          </div>

          <div className="nook-landing-features">
            <article className="nook-landing-feature-card">
              <div className="nook-landing-feature-card__header">
                <PixelIcon name="wish-sealed" size={32} />
                <h3 className="nook-landing-card__title">Sealed Holiday Wishes</h3>
              </div>
              <p className="nook-landing-card__body">
                Collect thoughtful year-end notes without spoilers. Shake sealed envelopes while you wait, then read them as handwritten-style letters.
              </p>
              <ul className="nook-landing-feature-list">
                <li>Guests hang wishes with zero signup friction</li>
                <li>Named or anonymous notes with custom ornaments</li>
                <li>Rotate or disable your share link anytime</li>
              </ul>
            </article>

            <article className="nook-landing-feature-card">
              <div className="nook-landing-feature-card__header">
                <PixelIcon name="gift" size={32} />
                <h3 className="nook-landing-card__title">Private Secret Santa</h3>
              </div>
              <p className="nook-landing-card__body">
                Host exchanges for roommates, family, or teams right beside your tree — always hidden from visitors on your public link.
              </p>
              <ul className="nook-landing-feature-list">
                <li>Budgets, wishlists, allergies &amp; restricted pairings</li>
                <li>Click-to-reveal match envelope to avoid shoulder-surfing</li>
                <li>Track gift commitment and reveal status effortlessly</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="nook-landing-section" aria-labelledby="gallery-heading">
          <div className="nook-landing-section__head">
            <p className="nook-landing-kicker">Handcrafted pixel keepsakes</p>
            <h2 id="gallery-heading" className="nook-landing-heading">
              Make every branch personal
            </h2>
          </div>

          <div className="nook-landing-gallery">
            {SHOWCASE_SPRITES.map((item) => (
              <div key={item.label} className="nook-landing-sprite-tile">
                <img src={item.src} alt={item.label} width={48} height={48} />
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="nook-landing-cta-panel" aria-labelledby="closing-cta-title">
          <PixelIcon name="sparkle" size={32} />
          <h2 id="closing-cta-title" className="nook-landing-heading">
            Ready to light your tree?
          </h2>
          <p className="nook-landing-lead">
            Create your winter clearing in under a minute and invite your favorite people before reveal day.
          </p>
          <div className="nook-landing-hero__ctas">
            <Link
              href="/auth?mode=signup"
              className="nook-btn nook-btn-primary nook-landing-btn-lg"
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <span>Create your tree</span>
            </Link>
            <Link
              href="/auth"
              className="nook-btn nook-landing-btn-lg"
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <span>{messages.auth.signInAction}</span>
            </Link>
          </div>
        </section>

        {isFixtureMode && devAccounts.length > 0 && (
          <section className="nook-landing-dev-strip" aria-label="Local preview sign-in">
            <div className="nook-landing-dev-strip__meta">
              <p className="nook-landing-dev-strip__title">Local preview access</p>
              <p className="nook-landing-dev-strip__hint">
                Jump straight into a seeded winter tree and Secret Santa exchange.
              </p>
            </div>
            <form className="nook-landing-dev-strip__form" onSubmit={handleQuickDevSignIn}>
              <label className="nook-label">
                <span>{messages.auth.devAccountLabel}</span>
                <select
                  className="nook-select"
                  value={selectedDevAccount}
                  onChange={(e) => setSelectedDevAccount(e.target.value)}
                >
                  {devAccounts.map((acc) => (
                    <option key={acc.userId} value={acc.userId}>
                      {acc.displayName}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="nook-btn nook-btn-primary">
                {messages.auth.signInAction}
              </button>
            </form>
          </section>
        )}
      </div>

      <footer className="nook-landing-footer">
        <span>{messages.app.name} · Winter 2026</span>
        <div className="nook-landing-footer__links">
          <Link href="/auth">{messages.auth.signInAction}</Link>
          <Link href="/auth?mode=signup">Create account</Link>
          {process.env.NODE_ENV !== "production" && isFixtureMode && (
            <Link href="/visit#token=tok_tree_aarav">Preview sample tree</Link>
          )}
        </div>
      </footer>
    </div>
  );
}
