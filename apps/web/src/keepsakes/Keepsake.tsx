"use client";
import { useEffect, useRef, useState } from "react";
import { PixelButton } from "@/components/PixelUI";
import { printable } from "./privacy";
import type { Card } from "./templates";
import { render, type Insert } from "./render";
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
  const title = {
    invitation: "Tree invitation",
    portrait: "Tree portrait",
    letter: "Opened letter",
    ticket: "Secret Santa ticket",
  }[card.kind];
  return (
    <section className="keepsake">
      <button
        type="button"
        className="nook-btn"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Close" : "Create"} · {title}
      </button>
      {open && <KeepsakeEditor card={card} media={media} voice={voice} />}
    </section>
  );
}

export function KeepsakeEditor({ card, media = [], voice, inviteUrl, copyAction }: Props & { inviteUrl?: string; copyAction?: React.ReactNode }) {
  const [story, setStory] = useState(false);
  const [included, setIncluded] = useState<string[]>([]);
  const inserts = media.filter(item => included.includes(item.url));
  const letter = card.kind === "letter" ? card : null;
  const [excerpt, setExcerpt] = useState("");
  const [sender, setSender] = useState(false);
  const [recipient, setRecipient] = useState(false);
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
  const key = JSON.stringify({story, inserts, card: letter
      ? {
          ...letter,
          text: excerpt || letter.text,
          from: sender ? letter.from : undefined,
          to: recipient ? letter.to : undefined,
        }
      : card});
  useEffect(() => {
    const controller = new AbortController();
    const urls: string[] = [];
    const timer = setTimeout(() => {
      const request = JSON.parse(key);
      render(request.card, controller.signal, request)
        .then((files) => {
          if (controller.signal.aborted) return;
          for (const file of files) urls.push(URL.createObjectURL(file));
          setPage(0);
          setNotice("");
          setFailure("");
          setResult({ key, files, urls });
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailure(key);
        });
    }, 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, attempt]);
  useEffect(
    () => () => result?.urls.forEach((url) => URL.revokeObjectURL(url)),
    [result],
  );
  const ready = result?.key === key ? result : undefined;
  const file = ready?.files[page];
  const linkOnly = inviteUrl && file && typeof navigator.canShare === "function" &&
    !navigator.canShare({ files: [file] });
  function confirmExport() {
    return card.kind === "ticket"
      ? window.confirm(
          "Export this exchange name and join deadline? Anyone with the image can read them.",
        )
      : !letter ||
          window.confirm(
            "Export private content? Anyone with the file can see the selected text, names and attachments. Photos and drawings may reveal identities.",
          );
  }
  async function share() {
    if (!file || !confirmExport()) return;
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
    if (!ready || !confirmExport()) return;
    try {
      download(await archive(ready.files));
    } catch {
      setNotice("Couldn’t create ZIP. Download each page separately.");
    }
  }
  return (
    <div className="keepsake-editor">
      {letter && !letter.text.trim() && !inserts.length ? (
        <span>Choose an attachment to preview.</span>
      ) : failure === key ? (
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
          <img
            alt={"Keepsake preview, page " + (page + 1)}
            src={ready.urls[page]}
            onTouchStart={(e) => {
              touch.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              const delta =
                (touch.current ?? 0) - (e.changedTouches[0]?.clientX ?? 0);
              if (touch.current !== null && Math.abs(delta) > 40)
                setPage(
                  Math.min(
                    ready.files.length - 1,
                    Math.max(0, page + Math.sign(delta)),
                  ),
                );
              touch.current = null;
            }}
          />
          {ready.files.length > 1 && (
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
          {card.kind !== "invitation" && (
            <div role="group" aria-label="Card format">
              <button type="button" aria-pressed={!story} onClick={() => setStory(false)}>Original</button>
              <button type="button" aria-pressed={story} onClick={() => setStory(true)}>Story</button>
            </div>
          )}
          {!inviteUrl && (
            <div>
              <button type="button" onClick={() => {
                if (confirmExport()) download(file);
              }}>Save PNG</button>
              {ready.files.length > 1 && <button type="button" onClick={all}>Save all (ZIP)</button>}
              <button type="button" onClick={share}>Share image</button>
            </div>
          )}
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
      {letter && (
        <details open={!letter.text.trim() || undefined}>
          <summary>Personalise</summary>
          {voice && <span>Voice notes stay private in Nook.</span>}
          {media.map(({kind, url}, index) => (
            <label key={url}>
              <input type="checkbox" checked={included.includes(url)} onChange={e =>
                setIncluded(e.target.checked ? [...included, url] : included.filter(value => value !== url))
              } /> Include {kind === "image" ? "photo" : "doodle"} {index + 1} as a separate page
            </label>
          ))}
          {letter && letter.text.trim() && (
            <>
              <label>
                Select part of the wish for an excerpt
                <textarea
                  readOnly
                  rows={3}
                  value={printable(letter.text)}
                  onSelect={(event) => {
                    const el = event.currentTarget;
                    const value = el.value.slice(
                      el.selectionStart,
                      el.selectionEnd,
                    );
                    if (value.trim()) setExcerpt(value);
                  }}
                />
              </label>
              {excerpt && (
                <button type="button" onClick={() => setExcerpt("")}>
                  Use full wish
                </button>
              )}
              {letter.to && (
                <label>
                  <input
                    type="checkbox"
                    checked={recipient}
                    onChange={(e) => setRecipient(e.target.checked)}
                  />{" "}
                  Show recipient
                </label>
              )}
              {letter.from && (
                <label>
                  <input
                    type="checkbox"
                    checked={sender}
                    onChange={(e) => setSender(e.target.checked)}
                  />{" "}
                  Show sender
                </label>
              )}
            </>
          )}
        </details>
      )}
    </div>
  );
}
