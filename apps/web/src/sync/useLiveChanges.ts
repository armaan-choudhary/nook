"use client";

import { useEffect } from "react";
import { ApiError, type NookApiClient } from "@/api/client";

// An opaque hint can only request a fresh authorized read. It never carries UI state.
export function coalesceHints(refresh: () => void) {
  const seen = new Set<string>();
  let pending: ReturnType<typeof setTimeout> | undefined;
  return {
    accept(nonce: string) {
      if (!nonce || seen.has(nonce)) return;
      seen.add(nonce);
      if (seen.size > 128) seen.delete(seen.values().next().value!);
      pending ??= setTimeout(() => {
        pending = undefined;
        refresh();
      }, 500 + Math.random() * 750);
    },
    cancel() {
      clearTimeout(pending);
      pending = undefined;
    },
  };
}

function subscribe(endpoint: string, account: string, token: string, signal: AbortSignal, notify: (nonce: string) => void) {
  return new Promise<void>((resolve, reject) => {
    const host = new URL(endpoint).host;
    const authorization = { host, Authorization: token };
    const header = btoa(JSON.stringify(authorization)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    const socket = new WebSocket(`wss://${host.replace(".appsync-api.", ".appsync-realtime-api.")}/graphql`, ["graphql-ws", "header-" + header]);
    const id = crypto.randomUUID();
    let connected = false;
    const stop = () => socket.close();
    let watchdog = setTimeout(stop, 15000);
    signal.addEventListener("abort", stop, { once: true });
    socket.onopen = () => socket.send(JSON.stringify({type:"connection_init"}));
    socket.onmessage = event => {
      if (signal.aborted) return;
      try {
        const frame = JSON.parse(event.data);
        if (frame.type === "connection_ack") {
          socket.send(JSON.stringify({type:"start", id, payload:{
            data: JSON.stringify({query:"subscription Updates($account: ID!) { changed(account:$account) { account nonce } }",variables:{account}}),
            extensions:{authorization},
          }}));
        } else if (frame.type === "start_ack" && frame.id === id) {
          connected = true;
          notify(id);
        } else if (frame.type === "data" && frame.id === id) {
          const hint = frame.payload?.data?.changed;
          if (hint?.account === account && typeof hint.nonce === "string") notify(hint.nonce);
        } else if (frame.type !== "ka") stop();
        if (connected) {
          clearTimeout(watchdog);
          watchdog = setTimeout(stop, 90000);
        }
      } catch { stop(); }
    };
    socket.onclose = () => {
      clearTimeout(watchdog);
      signal.removeEventListener("abort", stop);
      if (connected || signal.aborted) resolve();
      else reject(new Error("Subscription unavailable"));
    };
  });
}

export function useLiveChanges(client: NookApiClient | null, token: string | null, enabled: boolean, local: boolean, endpoint = "") {
  useEffect(() => {
    if (!enabled || !token || !client || (!local && !endpoint)) return;
    const hints = coalesceHints(() => window.dispatchEvent(new Event("nook:change")));
    let current: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cursor = "";
    let failures = 0;
    const connect = async () => {
      if (current || document.hidden || !navigator.onLine) return;
      const controller = new AbortController();
      current = controller;
      const { signal } = controller;
      let delay = 0;
      try {
        if (local) {
          const next = await client.waitForChanges(cursor, signal);
          if (signal.aborted) return;
          if (!next.cursor) throw new Error("Missing change cursor");
          if (cursor !== next.cursor) hints.accept(next.cursor);
          delay = 500 + Math.random() * 500;
          cursor = next.cursor;
        } else {
          const profile = await client.getMe();
          if (signal.aborted) return;
          await subscribe(endpoint, profile.userId, token, signal, hints.accept);
          delay = 1000 + Math.random() * 1000;
        }
        failures = 0;
      } catch (err) {
        if (signal.aborted) return;
        failures = Math.min(failures + 1, 6);
        const retry = err instanceof ApiError ? err.retryAfterSeconds ?? 0 : 0;
        delay = Math.max(retry * 1000, 1000 * 2 ** failures * (0.5 + Math.random()));
      }
      if (!signal.aborted) {
        current = undefined;
        timer = setTimeout(connect, delay);
      }
    };
    const stop = () => {
      clearTimeout(timer);
      current?.abort();
      current = undefined;
      hints.cancel();
    };
    const resume = () => {
      stop();
      void connect();
    };
    void connect();
    window.addEventListener("online", resume);
    window.addEventListener("offline", stop);
    document.addEventListener("visibilitychange", resume);
    return () => {
      stop();
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", stop);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [client, token, enabled, local, endpoint]);
}
