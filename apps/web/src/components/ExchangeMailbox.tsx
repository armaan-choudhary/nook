"use client";

import { useCallback, useRef, useState } from "react";
import { useApi } from "@/api/ApiProvider";
import { ApiError, createIdempotencyKey, type Mailbox, type Thread, type ThreadCommand, type ThreadRole } from "@/api/client";
import { getMessages } from "@/i18n/messages";
import { usePollingRefresh } from "@/sync/usePollingRefresh";
import "./ExchangeMailbox.css";

const roles = { giving: "My recipient", receiving: "My Secret Santa" };

export function ExchangeMailbox({ id }: { id: string }) {
  const { bootstrap } = useApi();
  const [open, setOpen] = useState(false);
  if (!bootstrap?.capabilities?.anonymousThreads) return null;
  return <section className="nook-mail">
    <button type="button" className="nook-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? "Close mailbox" : "Open mailbox"}
    </button>
    {open && <MailboxPanel id={id} />}
  </section>;
}

function MailboxPanel({ id }: { id: string }) {
  const { client, bootstrap } = useApi();
  const [items, setItems] = useState<Mailbox["events"]>([]);
  const [role, setRole] = useState<ThreadRole | null>(null);
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    try {
      const box = await client.getMailbox();
      if (request !== generation.current) return;
      setItems(box.events.filter(item => item.exchangeId === id));
      setError(false);
    } catch (err) {
      if (request !== generation.current) return;
      setItems([]);
      setError(true);
      return err instanceof ApiError ? err.retryAfterSeconds ?? 0 : 0;
    }
  }, [client, id]);
  usePollingRefresh(load, { initial: true, enabled: !role, intervalSeconds: bootstrap?.limits.refreshSeconds ?? 30 });
  return <>
    <p>Names stay hidden. Avoid sharing details that could identify you. Conversations close at reveal or if your match changes.</p>
    <div className="nook-mail-actions">
      {(["giving", "receiving"] as const).map(side => {
        const count = items.find(item => item.role === side)?.count;
        return <button type="button" key={side} className="nook-btn" aria-pressed={side === role}
          onClick={() => setRole(side === role ? null : side)}>
          {roles[side]}{count ? ` · ${count} received` : ""}
        </button>;
      })}
    </div>
    {error && !role && <p role="alert">Couldn’t refresh message counts.</p>}
    {role && <Conversation key={role} id={id} role={role} />}
  </>;
}

function Conversation({ id, role }: { id: string; role: ThreadRole }) {
  const { client, bootstrap } = useApi();
  const [thread, setThread] = useState<Thread | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const active = useRef(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const load = useCallback(async () => {
    if (active.current) return;
    const request = ++generation.current;
    try {
      const next = await client.getThread(id, role);
      if (request !== generation.current) return;
      setThread(next);
      setError("");
    } catch (err) {
      if (request !== generation.current) return;
      setThread(null);
      setError("This conversation is unavailable.");
      return err instanceof ApiError ? err.retryAfterSeconds ?? 0 : 0;
    }
  }, [client, id, role]);
  usePollingRefresh(load, { initial: true, enabled: true, intervalSeconds: bootstrap?.limits.refreshSeconds ?? 30 });

  async function change(command: ThreadCommand, form?: HTMLFormElement) {
    if (active.current) return;
    active.current = true;
    generation.current++;
    setBusy(true);
    const body = JSON.stringify(command);
    if (attempt.current?.body !== body) attempt.current = { body, key: createIdempotencyKey() };
    try {
      const next = await client.updateThread(id, role, command, attempt.current.key);
      attempt.current = null;
      setThread(next);
      setError("");
      form?.reset();
    } catch (err) {
      if (err instanceof ApiError && [401, 403, 404, 409].includes(err.status)) setThread(null);
      setError(err instanceof ApiError ? getMessages().errors[err.code] : "Couldn’t send. Please retry.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return <>
    {error && <p role="alert">{error}</p>}
    {!thread && <button type="button" className="nook-btn" onClick={() => void load()}>Refresh conversation</button>}
    {thread && <div key={thread.revision} className="nook-mail-thread">
      <div className="nook-mail-actions">
        <strong>{roles[role]}</strong>
        <button type="button" className="nook-btn" disabled={busy} onClick={() => void change({
          revision: thread.revision, action: thread.muted ? "unmute" : "mute",
        })}>{thread.muted ? "Unmute" : "Mute"}</button>
      </div>
      <ol aria-label="Messages" aria-live="polite">
        {thread.messages.map(message => <li key={message.id}>
          <strong>{message.mine ? "You" : roles[role]}</strong>
          <p>{message.text}</p>
          {!message.mine && <button type="button" className="nook-btn" disabled={busy} onClick={() => void change({
            action: "report", revision: thread.revision, messageId: message.id,
          })}>Flag and hide</button>}
        </li>)}
      </ol>
      {thread.muted ? <p>Incoming messages are hidden.</p> : <form onSubmit={event => {
        event.preventDefault();
        const text = String(new FormData(event.currentTarget).get("message") ?? "").trim();
        if (text) void change({action:"send", revision:thread.revision, text}, event.currentTarget);
      }}>
        <label>Anonymous message<textarea name="message" className="nook-input" rows={2} required disabled={busy} maxLength={300} /></label>
        <button className="nook-btn nook-btn-primary" disabled={busy} type="submit">Send message</button>
      </form>}
    </div>}
  </>;
}
