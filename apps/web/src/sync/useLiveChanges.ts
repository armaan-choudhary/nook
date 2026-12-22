"use client";

import { useEffect } from "react";
import { ApiError, type NookApiClient } from "@/api/client";
import { getSupabaseClient } from "@/auth/supabase";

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

export interface LiveSyncTarget {
  local: boolean;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

export function useLiveChanges(
  client: NookApiClient | null,
  token: string | null,
  enabled: boolean,
  target: LiveSyncTarget
) {
  const { local, supabaseUrl = "", supabaseAnonKey = "" } = target;
  useEffect(() => {
    if (!enabled || !token || !client) return;
    if (!local && (!supabaseUrl || !supabaseAnonKey)) return;

    const hints = coalesceHints(() => window.dispatchEvent(new Event("nook:change")));

    if (local) {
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
          const next = await client.waitForChanges(cursor, signal);
          if (signal.aborted) return;
          if (!next.cursor) throw new Error("Missing change cursor");
          if (cursor !== next.cursor) hints.accept(next.cursor);
          delay = 500 + Math.random() * 500;
          cursor = next.cursor;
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
    }

    // Hosted Supabase Realtime private broadcast channel: nook:<sha256(sub)>.
    const supabase = getSupabaseClient(supabaseUrl, supabaseAnonKey);
    if (!supabase) return;

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const disconnect = () => {
      hints.cancel();
      if (channel) {
        const active = channel;
        channel = null;
        void supabase.removeChannel(active);
      }
    };

    const connectRealtime = async () => {
      if (cancelled || channel || document.hidden || !navigator.onLine) return;
      try {
        const profile = await client.getMe();
        if (cancelled || !profile.userId) return;
        await supabase.realtime.setAuth(token);
        if (cancelled) return;
        const topic = `nook:${profile.userId}`;
        const nextChannel = supabase
          .channel(topic, { config: { private: true } })
          .on("broadcast", { event: "change" }, ({ payload }) => {
            const nonce = (payload as { nonce?: unknown } | null)?.nonce;
            if (typeof nonce === "string" && nonce.length > 0) {
              hints.accept(nonce);
            }
          });
        channel = nextChannel;
        nextChannel.subscribe((status) => {
          if (status === "SUBSCRIBED") {
            hints.accept(`sub_${Date.now()}`);
          }
        });
      } catch {
        // Fallback polling (30s) continues automatically if Realtime is unavailable.
      }
    };

    const resume = () => {
      if (document.hidden || !navigator.onLine) {
        disconnect();
      } else {
        void connectRealtime();
      }
    };

    void connectRealtime();
    window.addEventListener("online", resume);
    window.addEventListener("offline", disconnect);
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancelled = true;
      disconnect();
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", disconnect);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [client, token, enabled, local, supabaseUrl, supabaseAnonKey]);
}
