"use client";
import { useEffect, useRef, useState } from "react";
import { PixelButton, PixelIconButton, PixelIcon } from "@/components/PixelUI";
import type { Card } from "./templates";
import { render, warmKeepsakeBackground, type Insert } from "./render";
import { archive } from "./zip";
import "./keepsake.css";

function download(file: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

type Props = {card: Card; media?: Insert[]; voice?: boolean};
export function Keepsake({ card, media, voice }: Props) {
  const [open, setOpen] = useState(false);
  const viewer = useRef<HTMLDialogElement>(null);
  const letter = card.kind === "letter";
  const title = letter ? "Letter keepsake" : "Secret Santa ticket";
  return (
    <section className="keepsake">
      <button
        type="button"
        className={letter ? "pixel-button is-midnight keepsake-save" : "keepsake-launch"}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          viewer.current?.showModal();
        }}>
        <PixelIcon name={letter ? "wish-open" : "gift"} />
        {letter ? "Save as keepsake" : "Create ticket"}
      </button>
      <dialog className="keepsake-viewer" ref={viewer} aria-label={title}
        onClose={() => setOpen(false)}>
        <header>
          <h2>{title}</h2>
          <PixelIconButton icon="close" aria-label="Close preview" onClick={() => viewer.current?.close()} />
        </header>
        {open && <KeepsakeEditor card={card} media={media} voice={voice} />}
      </dialog>
    </section>
  );
}

export function KeepsakeEditor({ card, media = [], voice, inviteUrl, copyAction }: Props & { inviteUrl?: string; copyAction?: React.ReactNode }) {
  const [story, setStory] = useState(false);
  const letter = card.kind === "letter";
  const [pending, setPending] = useState<"Save" | "Share" | "Save all">();
  const [result, setResult] = useState<{
    key: string;
    files: File[];
    urls: string[];
  }>();
  const [failure, setFailure] = useState("");
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState("");
  const [attempt, retry] = useState(0);
  const touch = useRef<number | null>(null);
  const cacheRef = useRef(new Map<string, { files: File[]; urls: string[] }>());
  const key = JSON.stringify({
    story,
    card,
    inserts: media.map((item) => ({ kind: item.kind, len: item.url.length, head: item.url.slice(0, 64), tail: item.url.slice(-24) })),
  });
  const latestRef = useRef({ card, media, story });
  latestRef.current = { card, media, story };
  useEffect(() => {
    warmKeepsakeBackground(card.kind);
  }, [card.kind]);
  useEffect(() => {
    const cached = cacheRef.current.get(key);
    if (cached) {
      setPage(0);
      setNotice("");
      setFailure("");
      setResult({ key, files: cached.files, urls: cached.urls });
      return;
    }
    const controller = new AbortController();
    const { card: reqCard, media: reqMedia, story: reqStory } = latestRef.current;
    render(reqCard, controller.signal, { story: reqStory, inserts: reqMedia })
      .then((files) => {
        if (controller.signal.aborted) return;
        const urls = files.map((file) => URL.createObjectURL(file));
        cacheRef.current.set(key, { files, urls });
        setPage(0);
        setNotice("");
        setFailure("");
        setResult({ key, files, urls });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure(key);
      });
    return () => {
      controller.abort();
    };
  }, [key, attempt]);
  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      for (const entry of cache.values()) {
        entry.urls.forEach((url) => URL.revokeObjectURL(url));
      }
      cache.clear();
    };
  }, []);
  const ready = result?.key === key ? result : undefined;
  const file = ready?.files[page];
  const linkOnly = inviteUrl && file && typeof navigator.canShare === "function" &&
    !navigator.canShare({ files: [file] });
  function exportPage(action: "Save" | "Share" | "Save all") {
    if (!file) return;
    if (card.kind === "ticket" && !pending) {
      setPending(action);
      return;
    }
    setPending(undefined);
    if (action === "Save") download(file);
    else if (action === "Share") void share();
    else void all();
  }
  async function share() {
    if (!file) return;
    setNotice("");
    const image = { files: [file] };
    const invitation = { ...image, url: inviteUrl };
    try {
      if (linkOnly && inviteUrl) {
        await navigator.share({ url: inviteUrl });
        return;
      }
      if (navigator.share && (!navigator.canShare || navigator.canShare(image))) {
        if (inviteUrl && (!navigator.canShare || navigator.canShare(invitation))) {
          await navigator.share(invitation);
        } else {
          await navigator.share(image);
          if (inviteUrl) setNotice("Only the image was shared. Copy the link separately.");
        }
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
    }
    download(file);
    setNotice(inviteUrl ? "Card downloaded. Copy the link to send with it." : "Sharing unavailable. PNG downloaded instead.");
  }
  async function all() {
    if (!ready) return;
    try {
      download(await archive(ready.files));
    } catch {
      setNotice("Couldn’t create ZIP. Download each page separately.");
    }
  }
  return (
    <div className={letter ? "keepsake-editor letter-preview" : "keepsake-editor"}>
      {failure === key ? (
        <button
          type="button"
          onClick={() => {
            setFailure("");
            retry(attempt + 1);
          }}
        >
          Couldn’t load artwork. Retry
        </button>
      ) : ready && file ? (
        <>
          {letter ? (
            <section className="letter-sheet" aria-label="Full letter" tabIndex={0}>
              <img src={ready.urls[0]} alt="Keepsake preview" />
            </section>
          ) : (
            <img
              alt={"Keepsake preview, page " + (page + 1)}
              src={ready.urls[page]}
              onTouchStart={(e) => {
                touch.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const delta =
                  (touch.current ?? 0) - (e.changedTouches[0]?.clientX ?? 0);
                if (!pending && touch.current !== null && Math.abs(delta) > 40)
                  setPage(
                    Math.min(
                      ready.files.length - 1,
                      Math.max(0, page + Math.sign(delta)),
                    ),
                  );
                touch.current = null;
              }}
            />
          )}
          {!pending && ready.files.length > 1 && (
            <div>
              <button
                type="button"
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span aria-live="polite">
                {page + 1} / {ready.files.length}
              </span>
              <button
                type="button"
                disabled={page === ready.files.length - 1}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
          {!pending && !letter && card.kind !== "invitation" && (
            <div role="group" aria-label="Card format">
              <button type="button" aria-pressed={!story} onClick={() => setStory(false)}>Original</button>
              <button type="button" aria-pressed={story} onClick={() => setStory(true)}>Story</button>
            </div>
          )}
          {pending ? (
            <section className="export-review">
              <p role="status">Anyone with the ticket can see the exchange name and deadline.</p>
              <PixelButton onClick={() => setPending(undefined)}>Cancel</PixelButton>
              <PixelButton variant="honey" onClick={() => exportPage(pending)}>{pending} now</PixelButton>
            </section>
          ) : !inviteUrl && (
            <div className="keepsake-actions">
              <PixelButton variant="honey" onClick={() => exportPage("Save")}>
                {ready.files.length > 1 ? "Save page" : letter ? "Save image" : "Save PNG"}
              </PixelButton>
              {ready.files.length > 1 && <PixelButton onClick={() => exportPage("Save all")}>Save all (ZIP)</PixelButton>}
              {typeof navigator.share === "function" && (
                <PixelButton icon="share" onClick={() => exportPage("Share")}>Share image</PixelButton>
              )}
            </div>
          )}
          {letter && voice && <small>Voice notes stay private in Nook.</small>}
          {notice && <span role="status">{notice}</span>}
        </>
      ) : (
        <span role="status">Preparing preview…</span>
      )}
      {inviteUrl && (
        <div className="invitation-actions">
          {file && typeof navigator.share === "function" && (
            <PixelButton className="invitation-wide" icon="share" variant="honey" onClick={share}>
              {linkOnly ? "Share link" : "Share card"}
            </PixelButton>
          )}
          <PixelButton disabled={!file} onClick={() => file && download(file)}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
              <path d="M8 1h2v8h2V7h2v2h-2v2h-2v2H8v-2H6V9H4V7h2v2h2zM2 12h2v3h10v-3h2v5H2z"/>
            </svg>
            Save card
          </PixelButton>
          {copyAction}
          {ready && ready.files.length > 1 && <PixelButton className="invitation-wide" onClick={all}>Save all (ZIP)</PixelButton>}
        </div>
      )}
    </div>
  );
}
