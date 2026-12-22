/**
 * Account-only invalidations.
 * - LocalFeed keeps a single opaque cursor per user for loopback dev/tests/smoke.
 * - SupabaseRealtimeBroadcaster posts an opaque nonce to each recipient's private
 *   topic `nook:<uid>` via Supabase Realtime HTTP Broadcast API.
 */
import { randomUUID } from "node:crypto";
import type { Writes } from "./storage.js";
import { Problem, requireCondition } from "./validation.js";

interface Waiter {
  resolve: (cursor: string) => void;
  timer: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
  onAbort?: () => void;
}

class Channel {
  cursor = randomUUID().replaceAll("-", "");
  readonly waiters = new Set<Waiter>();
  active = 0;
}

export class LocalFeed {
  private readonly channels = new Map<string, Channel>();
  private totalActive = 0;
  private readonly maxPerChannel = 4;
  private readonly maxTotal = 64;

  wait(uid: string, cursor: string, timeoutMs = 20_000, signal?: AbortSignal): Promise<{ cursor: string }> {
    requireCondition(typeof cursor === "string" && cursor.length <= 64);
    let channel = this.channels.get(uid);
    if (!channel) {
      channel = new Channel();
      this.channels.set(uid, channel);
    }
    if (cursor !== channel.cursor) {
      return Promise.resolve({ cursor: channel.cursor });
    }
    if (channel.active >= this.maxPerChannel) {
      throw new Problem(429, "RATE_LIMITED", 10);
    }
    if (this.totalActive >= this.maxTotal) {
      throw new Problem(429, "RATE_LIMITED", 10);
    }
    if (signal?.aborted) {
      return Promise.resolve({ cursor: channel.cursor });
    }

    channel.active += 1;
    this.totalActive += 1;
    const ch = channel;

    return new Promise((resolve) => {
      let settled = false;
      const cleanup = () => {
        if (settled) return;
        settled = true;
        clearTimeout(waiter.timer);
        if (waiter.signal && waiter.onAbort) {
          waiter.signal.removeEventListener("abort", waiter.onAbort);
        }
        ch.waiters.delete(waiter);
        ch.active -= 1;
        this.totalActive -= 1;
      };
      const waiter: Waiter = {
        resolve: (nextCursor: string) => {
          cleanup();
          resolve({ cursor: nextCursor });
        },
        timer: setTimeout(() => {
          cleanup();
          resolve({ cursor: ch.cursor });
        }, timeoutMs),
        signal,
      };
      if (signal) {
        waiter.onAbort = () => {
          cleanup();
          resolve({ cursor: ch.cursor });
        };
        signal.addEventListener("abort", waiter.onAbort, { once: true });
      }
      ch.waiters.add(waiter);
    });
  }

  publish(writes: Writes): void {
    for (const uid of recipients(writes)) {
      const channel = this.channels.get(uid);
      if (!channel) continue;
      channel.cursor = randomUUID().replaceAll("-", "");
      const currentCursor = channel.cursor;
      for (const waiter of [...channel.waiters]) {
        waiter.resolve(currentCursor);
      }
    }
  }
}

export function recipients(writes: Writes): Set<string> {
  const audience = new Set<string>();
  for (const { key, data } of writes.values()) {
    const [pk, sk] = key;
    if (pk.startsWith("USER#") && (sk.startsWith("MEMBER#") || sk.startsWith("SEASON#"))) {
      audience.add(pk.slice("USER#".length));
    }
    if (data) {
      if (pk.startsWith("TREE#") && sk === "META" && typeof data.owner === "string") {
        audience.add(data.owner);
      }
      if (pk.startsWith("EX#") && sk === "STATE" && data.members && typeof data.members === "object") {
        for (const uid of Object.keys(data.members as Record<string, unknown>)) {
          audience.add(uid);
        }
      }
      if (Array.isArray(data.notify)) {
        for (const uid of data.notify) {
          if (typeof uid === "string") {
            audience.add(uid);
          }
        }
      }
    }
  }
  return audience;
}

export interface BroadcastOptions {
  supabaseUrl: string;
  serviceRoleKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Sends ONLY an opaque nonce to each affected recipient's private topic `nook:<uid>`.
 * Never sends wish text, sender labels, member identities, or exchange details.
 */
export class SupabaseRealtimeBroadcaster {
  private readonly endpoint: string;
  private readonly serviceRoleKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: BroadcastOptions) {
    this.endpoint = `${options.supabaseUrl.replace(/\/+$/, "")}/realtime/v1/api/broadcast`;
    this.serviceRoleKey = options.serviceRoleKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 2500;
  }

  async publish(writes: Writes): Promise<void> {
    const targets = [...recipients(writes)].sort();
    if (targets.length === 0) return;
    const nonce = randomUUID().replaceAll("-", "");
    const messages = targets.map((uid) => ({
      topic: `nook:${uid}`,
      event: "change",
      payload: { nonce },
      private: true,
    }));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      await this.fetchImpl(this.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: this.serviceRoleKey,
          Authorization: `Bearer ${this.serviceRoleKey}`,
        },
        body: JSON.stringify({ messages }),
        signal: controller.signal,
      });
    } catch {
      // Realtime hints are best-effort; committed state is already durable and clients poll every 30s.
    } finally {
      clearTimeout(timer);
    }
  }
}
