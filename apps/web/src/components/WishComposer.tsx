"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey } from "@/api/client";
import { ArtAssetImage } from "@/art/fallbacks";
import type { SceneManifest } from "@/art/manifest";
import type { SubmitWishReceipt, SubmitWishRequest } from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import { PixelButton, PixelIcon, PixelIconButton } from "./PixelUI";
import {
  resolveWishMediaPolicy,
  safeRevokeObjectUrl,
  type DraftWishAttachment,
} from "./wishMedia/validation";
import {
  WishMediaComposerSection,
  WishMediaPreviewList,
} from "./wishMedia/WishMediaComposerSection";
import "./WishComposer.css";

export interface WishComposerProps {
  treeToken: string;
  treeOwnerName: string;
  revealAt: string;
  opensNow?: boolean;
  manifest: SceneManifest;
  supportedOrnamentIds: string[];
  maxWishLength: number;
  maxGuestNameLength: number;
  onSuccess: (receipt: SubmitWishReceipt, chime: boolean) => void;
  onCancel: () => void;
}

const names: Record<string, string> = {
  penguin: "Penguin", cocoa: "Cocoa", heart: "Heart", gingerbread: "Gingerbread",
  mushroom: "Mushroom", bauble: "Bauble", fox: "Fox", snowman: "Snowman",
  mitten: "Mitten", "sleepy-moon": "Moon", "candy-cane": "Candy Cane", bell: "Bell",
};
const icons = ["wish-sealed", "write", "tree"] as const;
type Step = 0 | 1 | 2;

function openingDate(iso: string) {
  const date = new Date(iso);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })
    : iso;
}

function isCachedUploadFresh(cached: { mediaId: string; expiresAtMs: number } | undefined): cached is { mediaId: string; expiresAtMs: number } {
  return Boolean(
    cached &&
    Number.isFinite(cached.expiresAtMs) &&
    Date.now() + 5_000 < cached.expiresAtMs
  );
}

export function WishComposer({
  treeToken, treeOwnerName, revealAt, opensNow, manifest, supportedOrnamentIds,
  maxWishLength, maxGuestNameLength, onSuccess, onCancel,
}: WishComposerProps) {
  const { client, bootstrap } = useApi();
  const { wish, wishMedia, errors } = getMessages();
  const mediaPolicy = useMemo(() => resolveWishMediaPolicy(bootstrap), [bootstrap]);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<Step>(0);
  const [selected, setSelected] = useState("");
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [sound, setSound] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendingStatus, setSendingStatus] = useState("");
  const [error, setError] = useState("");
  const [retrySeconds, setRetrySeconds] = useState(0);
  const rateLimitedRef = useRef(false);
  const [attachments, setAttachments] = useState<DraftWishAttachment[]>([]);
  const attachmentsRef = useRef<DraftWishAttachment[]>([]);
  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);
  const uploadKeys = useRef(new Map<string, { grantKey: string; completeKey: string }>());
  const approvedIdsRef = useRef(new Map<string, { mediaId: string; expiresAtMs: number }>());
  const pending = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    const keys = uploadKeys.current;
    const approved = approvedIdsRef.current;
    return () => {
      for (const item of attachmentsRef.current) {
        safeRevokeObjectUrl(item.previewUrl);
      }
      keys.clear();
      approved.clear();
    };
  }, []);

  useEffect(() => {
    if (retrySeconds <= 0) return;
    const id = window.setTimeout(() => {
      const next = retrySeconds - 1;
      setRetrySeconds(next);
      if (next === 0 && rateLimitedRef.current) {
        rateLimitedRef.current = false;
        setError(
          attachmentsRef.current.length > 0
            ? `${errors.RATE_LIMITED} ${wishMedia.textStillWorksHint}`
            : errors.RATE_LIMITED
        );
      }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [errors.RATE_LIMITED, retrySeconds, wishMedia.textStillWorksHint]);

  const options = manifest.assets.flatMap(asset => {
    if (asset.kind !== "ornament") return [];
    const slug = asset.id.replace(/^ornament\./, "");
    const styleId = supportedOrnamentIds.find(id => id === slug || id === asset.id);
    return styleId ? [{ asset, styleId, label: names[slug] ?? slug }] : [];
  });
  const choice = options.find(item => item.styleId === selected);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const viewport = window.visualViewport;
    const update = () => {
      if (!viewport) return;
      modal.style.setProperty("--available", Math.floor(viewport.height) + "px");
      modal.style.top = Math.round(viewport.offsetTop) + "px";
      modal.style.bottom = Math.round(window.innerHeight - viewport.height - viewport.offsetTop) + "px";
      modal.classList.toggle("compact", viewport.height < 510);
      if (document.activeElement?.matches("input, textarea") && modal.contains(document.activeElement)) {
        document.activeElement?.scrollIntoView({ block: "nearest" });
      }
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modal.showModal();
    update();
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      document.body.style.overflow = overflow;
      modal.close();
    };
  }, []);

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step, discard]);

  function close() {
    if (pending.current) return;
    if (discard) setDiscard(false);
    else if (text || name || attachments.length > 0) setDiscard(true);
    else onCancel();
  }

  function addAttachment(item: DraftWishAttachment) {
    setError("");
    setAttachments((prev) => [...prev, item]);
  }

  function removeAttachment(localId: string) {
    setError("");
    setAttachments((prev) => {
      const removed = prev.find((item) => item.localId === localId);
      if (removed) safeRevokeObjectUrl(removed.previewUrl);
      return prev.filter((item) => item.localId !== localId);
    });
    uploadKeys.current.delete(localId);
    approvedIdsRef.current.delete(localId);
  }

  function go(next: Step) {
    setError("");
    rateLimitedRef.current = false;
    setStep(next);
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const group = event.currentTarget.parentElement!;
    const columns = getComputedStyle(group).gridTemplateColumns.split(" ").length;
    const moves: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns,
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const target = (index + move + options.length) % options.length;
    setSelected(options[target]!.styleId);
    group.querySelectorAll("button")[target]?.focus();
  }

  function preview() {
    const field = !text.trim() ? "wish-text" : !anonymous && !name.trim() ? "wish-name" : null;
    if (field) {
      setError(field === "wish-text" ? "Write a wish before previewing." : "Add your name or send anonymously.");
      document.getElementById(field)?.focus();
      return;
    }
    go(2);
  }

  async function ensureUploaded(item: DraftWishAttachment): Promise<string> {
    const cached = approvedIdsRef.current.get(item.localId);
    if (isCachedUploadFresh(cached)) {
      return cached.mediaId;
    }
    if (cached) {
      approvedIdsRef.current.delete(item.localId);
      uploadKeys.current.delete(item.localId);
      setAttachments((prev) =>
        prev.map((entry) =>
          entry.localId === item.localId ? { ...entry, approvedMediaId: undefined } : entry
        )
      );
    }

    let keys = uploadKeys.current.get(item.localId);
    if (!keys) {
      keys = { grantKey: createIdempotencyKey(), completeKey: createIdempotencyKey() };
      uploadKeys.current.set(item.localId, keys);
    }

    const grant = await client.createWishUploadGrant({
      treeToken,
      kind: item.kind,
      mediaType: item.mediaType,
      sizeBytes: item.sizeBytes,
      ...(item.durationMs !== undefined ? { durationMs: item.durationMs } : {}),
      idempotencyKey: keys.grantKey,
    });
    await client.uploadWishMediaBlob(grant, item.blob);
    let status = await client.completeWishUpload({
      treeToken,
      mediaId: grant.mediaId,
      idempotencyKey: keys.completeKey,
    });

    for (let i = 0; i < 5 && status.state === "pending"; i += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      status = await client.getWishUploadStatus({ treeToken, mediaId: grant.mediaId });
    }

    if (status.state !== "approved") {
      // Clear cached keys so retrying after replacement creates a fresh grant.
      uploadKeys.current.delete(item.localId);
      throw new ApiError(422, "INVALID_INPUT", "client_media_rejected", false);
    }

    const expiresAtMs = Date.parse(grant.expiresAt);
    approvedIdsRef.current.set(item.localId, { mediaId: status.mediaId, expiresAtMs });
    setAttachments((prev) =>
      prev.map((entry) =>
        entry.localId === item.localId ? { ...entry, approvedMediaId: status.mediaId } : entry
      )
    );
    return status.mediaId;
  }

  async function send() {
    if (!choice || pending.current || retrySeconds > 0) return;
    pending.current = true;
    setSending(true);
    setError("");
    rateLimitedRef.current = false;
    try {
      const approvedIds: string[] = [];
      if (attachments.length > 0) {
        setSendingStatus(wishMedia.uploadingStatus);
        for (const item of attachments) {
          const mediaId = await ensureUploaded(item);
          approvedIds.push(mediaId);
        }
      }
      setSendingStatus(wish.hanging);
      const payload: SubmitWishRequest = {
        treeToken,
        styleId: choice.styleId,
        text: text.trim(),
        senderMode: anonymous ? "anonymous" : "named",
        ...(!anonymous && { senderLabel: name.trim() }),
        ...(approvedIds.length > 0 ? { attachments: approvedIds } : {}),
      };
      const signature = JSON.stringify(payload);
      if (attempt.current?.signature !== signature) {
        attempt.current = { signature, key: createIdempotencyKey() };
      }
      const receipt = await client.submitWish({ ...payload, idempotencyKey: attempt.current.key });
      onSuccess(receipt, sound);
    } catch (err) {
      if (err instanceof ApiError && err.code === "KEY_REUSED") attempt.current = null;
      if (err instanceof ApiError && err.code === "INVALID_INPUT" && attachments.length > 0) {
        approvedIdsRef.current.clear();
        uploadKeys.current.clear();
        attempt.current = null;
        setAttachments((prev) =>
          prev.map((entry) => ({ ...entry, approvedMediaId: undefined }))
        );
      }
      const isRateLimited =
        err instanceof ApiError &&
        err.code === "RATE_LIMITED" &&
        err.retryAfterSeconds !== undefined &&
        Number.isFinite(err.retryAfterSeconds) &&
        err.retryAfterSeconds > 0;
      let baseError: string;
      if (isRateLimited) {
        const seconds = Math.max(1, Math.ceil(err.retryAfterSeconds!));
        rateLimitedRef.current = true;
        setRetrySeconds(seconds);
        baseError = formatMessage(wish.rateLimitCountdown, { seconds });
      } else {
        rateLimitedRef.current = false;
        setRetrySeconds(0);
        baseError = err instanceof ApiError ? errors[err.code] : errors.TEMPORARILY_UNAVAILABLE;
      }
      setError(
        attachments.length > 0 ? `${baseError} ${wishMedia.textStillWorksHint}` : baseError
      );
      pending.current = false;
      setSending(false);
      setSendingStatus("");
    }
  }

  const title = discard ? "Discard your wish?" : [
    wish.pickOrnament, `A little note for ${treeOwnerName}`, "Ready to hang?",
  ][step];
  const ornament = choice && <ArtAssetImage asset={choice.asset} basePath={manifest.basePath}
    alt={choice.label} className="wish-feature" />;

  return (
    <dialog ref={dialog} className="wish-modal" data-paper={step === 1 && !discard}
      aria-labelledby="wish-title" aria-describedby="wish-progress"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) close();
      }}>
      <div className="wish-top">
        <PixelIconButton icon={sound ? "sound" : "mute"} aria-label="Chime on send"
          aria-pressed={sound} onClick={() => setSound(!sound)} disabled={sending} />
        <span className="sr-only" id="wish-progress">Step {step + 1} of 3</span>
        <div className="wish-track" aria-hidden="true">
          {icons.map((icon, i) => <span key={icon} data-status={i < step ? "done" : i === step ? "active" : "next"}>
            <PixelIcon name={i < step ? "check" : icon} />
          </span>)}
        </div>
        <PixelIconButton icon="close" aria-label="Close" disabled={sending} onClick={close} />
      </div>

      <div key={discard ? "discard" : step} className="wish-body">
        <h2 id="wish-title" ref={heading} tabIndex={-1}>{title}</h2>
        {discard ? <p>Your note will be lost if you leave now.</p> : step === 0 ? (
          <>
            <p>Choose something to hang on {treeOwnerName}’s tree.</p>
            <div role="radiogroup" aria-labelledby="wish-title" className="wish-grid">
              {options.map(({ asset, label, styleId }, index) => (
                <button key={asset.id} type="button" role="radio" aria-checked={selected === styleId}
                  tabIndex={selected === styleId || (!choice && index === 0) ? 0 : -1}
                  onClick={() => setSelected(styleId)} onKeyDown={event => navigate(event, index)}>
                  <ArtAssetImage asset={asset} basePath={manifest.basePath} alt="" decorative className="wish-sprite" />
                  {label}
                  {selected === styleId && <PixelIcon name="check" />}
                </button>
              ))}
            </div>
            <div className="wish-selection" aria-live="polite">{choice?.label}</div>
          </>
        ) : step === 1 ? (
          <form id="wish-note" onSubmit={event => { event.preventDefault(); preview(); }}>
            {ornament}
            <div className="wish-caption">
              <label htmlFor="wish-text">{wish.wishTextLabel}</label>
              <output htmlFor="wish-text" id="wish-count">{text.length}/{maxWishLength}</output>
            </div>
            <textarea id="wish-text" rows={5} maxLength={maxWishLength} aria-describedby="wish-count"
              placeholder={wish.wishTextPlaceholder} value={text} aria-invalid={!!error && !text.trim()}
              onChange={event => { setText(event.target.value); setError(""); }} />
            <button className="wish-switch" type="button" role="switch" aria-checked={anonymous}
              onClick={() => { setAnonymous(!anonymous); setError(""); }}>
              <span aria-hidden="true" />{wish.anonymousToggle}
            </button>
            {!anonymous && <>
              <label htmlFor="wish-name">{wish.senderNameLabel}</label>
              <input id="wish-name" autoComplete="off" maxLength={maxGuestNameLength} value={name}
                aria-invalid={!!error && !!text.trim() && !name.trim()}
                onChange={event => { setName(event.target.value); setError(""); }} />
            </>}
            <WishMediaComposerSection
              policy={mediaPolicy}
              attachments={attachments}
              disabled={sending}
              onAdd={addAttachment}
              onRemove={removeAttachment}
            />
          </form>
        ) : (
          <>
            <div className="wish-keepsake">{ornament}<PixelIcon name="wish-sealed" size={32} /></div>
            <article className="wish-letter">
              <strong>To {treeOwnerName}</strong>
              <p>{text.trim()}</p>
              <WishMediaPreviewList attachments={attachments} />
              <strong>From {anonymous ? wish.anonymousSender : name.trim()}</strong>
            </article>
            <p className="wish-date">
              {opensNow ? (
                <><PixelIcon name="unlocked" /> {treeOwnerName} can read this as soon as you send it.</>
              ) : (
                <><PixelIcon name="locked" /> Opens <time dateTime={revealAt}>{openingDate(revealAt)}</time></>
              )}
            </p>
            <p>Only {treeOwnerName} can read your wish once it opens.</p>
          </>
        )}
      </div>

      {!discard && error && <p className="wish-error" role="alert">{error}</p>}
      <footer>
        {discard ? <>
          <PixelButton onClick={() => setDiscard(false)}>Keep writing</PixelButton>
          <PixelButton variant="cranberry" onClick={onCancel}>Discard</PixelButton>
        </> : step === 0 ? (
          <PixelButton disabled={!choice} variant="honey" onClick={() => go(1)}>
            Write your wish <PixelIcon name="forward" />
          </PixelButton>
        ) : step === 1 ? <>
          <PixelButton icon="back" onClick={() => go(0)}>Back</PixelButton>
          <PixelButton type="submit" form="wish-note" variant="honey">
            {wish.previewAction} <PixelIcon name="forward" />
          </PixelButton>
        </> : <>
          <PixelButton icon="back" onClick={() => go(1)} disabled={sending}>{wish.backToEdit}</PixelButton>
          <PixelButton variant="honey" onClick={send} disabled={sending || retrySeconds > 0}>
            {sending
              ? sendingStatus || wish.hanging
              : retrySeconds > 0
                ? formatMessage(wish.retryInSeconds, { seconds: retrySeconds })
                : error
                  ? "Retry"
                  : wish.confirmHang}
          </PixelButton>
        </>}
      </footer>
    </dialog>
  );
}
