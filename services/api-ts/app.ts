/**
 * Shared public API handler for Netlify Functions v2 and local loopback server.
 */
import { randomUUID } from "node:crypto";
import policyJson from "./policy.json" with { type: "json" };
import { createSupabaseTokenVerifier, type TokenVerifier } from "./auth.js";
import { LocalFeed, SupabaseRealtimeBroadcaster } from "./live.js";
import { MEDIA_LIMITS, Media, SupabaseMediaStorage, type MediaBlobStorage } from "./media.js";
import { Conflict, SQLiteStore, type RecordData, type Store } from "./storage.js";
import { wishRevealAt } from "./wishes.js";
import { Trees, sha256Hex } from "./trees.js";
import { Problem, fields, isPlainObject, isStrictInt, parseInstant, requireCondition } from "./validation.js";

export interface ApiRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  query: Record<string, string>;
  body: string | Buffer;
  sourceIp?: string;
  signal?: AbortSignal;
}

export interface ApiResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string | Buffer;
}

export type ApiHandler = (req: ApiRequest) => Promise<ApiResponse>;

export function bodyLimit(method: string, path: string): number {
  if (method === "PUT" && /^\/v1\/staging\/[0-9a-f]{64}$/.test(path)) {
    return 3 << 20;
  }
  // At 20 members the rules editor can send 190 pairs of 32-character IDs.
  if (method === "PUT" && /^\/v1\/exchanges\/[0-9a-f]{32}\/rules$/.test(path)) {
    return 32 * 1024;
  }
  return 16 * 1024;
}

export function validatePolicy(policy: RecordData): void {
  const topKeys = Object.keys(policy).sort().join(",");
  const expectedTop = [
    "artRevision",
    "limits",
    "manifestUrl",
    "policyVersion",
    "season",
    "supportedCurrencies",
    "supportedLocales",
    "supportedOrnamentIds",
    "supportedTreeStyles",
  ].join(",");
  if (topKeys !== expectedTop) {
    throw new Error("Invalid public policy fields");
  }
  const season = policy.season as RecordData;
  const seasonKeys = Object.keys(season).sort().join(",");
  if (seasonKeys !== "acceptingWishesUntil,id,labelKey,timeZone,wishRevealAt") {
    throw new Error("Invalid public policy season fields");
  }
  const limits = policy.limits as RecordData;
  const limitKeys = Object.keys(limits).sort().join(",");
  if (
    limitKeys !==
    "maxExchangeMembers,maxGuestNameLength,maxOrnamentsPerTree,maxWishLength,minExchangeMembers,refreshSeconds"
  ) {
    throw new Error("Invalid public policy limits fields");
  }
  // Validate IANA timezone
  new Intl.DateTimeFormat("en-US", { timeZone: season.timeZone as string });
  const cutoff = parseInstant(season.acceptingWishesUntil);
  const reveal = parseInstant(season.wishRevealAt);
  if (cutoff.getTime() > reveal.getTime()) {
    throw new Error("Invalid season window");
  }
  for (const val of Object.values(limits)) {
    if (!isStrictInt(val) || val <= 0) {
      throw new Error("Invalid policy limits");
    }
  }
  const minEx = limits.minExchangeMembers as number;
  const maxEx = limits.maxExchangeMembers as number;
  if (!(4 <= minEx && minEx <= maxEx && maxEx <= 20)) {
    throw new Error("Invalid policy limits");
  }
  for (const key of [
    "supportedLocales",
    "supportedCurrencies",
    "supportedTreeStyles",
    "supportedOrnamentIds",
  ]) {
    const values = policy[key];
    if (
      !Array.isArray(values) ||
      values.length === 0 ||
      new Set(values).size !== values.length ||
      !values.every((v) => typeof v === "string" && v.trim().length > 0)
    ) {
      throw new Error("Invalid catalogue");
    }
  }
}

export interface ConfigureOptions {
  clock?: () => Date;
  store?: Store;
  secret?: Buffer;
  identities?: Readonly<Record<string, string>>;
  mediaStorage?: MediaBlobStorage;
  verifyToken?: TokenVerifier;
  broadcast?: (writes: Parameters<SupabaseRealtimeBroadcaster["publish"]>[0]) => Promise<void>;
  localFeed?: LocalFeed;
}

const FORBIDDEN_HOSTED_PREFIXES = [
  "DEV_",
  "FIXTURE_",
  "NEXT_PUBLIC_FIXTURE",
  "SEED_",
];

export function configure(
  env: Readonly<Record<string, string | undefined>>,
  options: ConfigureOptions = {}
): ApiHandler {
  const stage = env.STAGE;
  if (stage !== "local" && stage !== "dev" && stage !== "demo" && stage !== "prod") {
    throw new Error("Unknown STAGE");
  }
  const local = stage === "local";
  if (local && env.NETLIFY === "true" && env.NETLIFY_LOCAL !== "true") {
    throw new Error("Local stage cannot run in hosted runtime");
  }
  if (!local) {
    if (options.clock || options.identities !== undefined) {
      throw new Error("Development settings forbidden");
    }
    for (const key of Object.keys(env)) {
      if (FORBIDDEN_HOSTED_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        throw new Error("Development settings forbidden");
      }
    }
  }

  const origin = env.WEB_ORIGIN ?? "";
  const originPattern = local
    ? /^http:\/\/(?:localhost|127\.0\.0\.1):[0-9]{1,5}$/
    : /^https:\/\/[a-zA-Z0-9.-]+$/;
  if (!originPattern.test(origin)) {
    throw new Error("Invalid WEB_ORIGIN");
  }

  const policy = structuredClone(policyJson) as RecordData;
  validatePolicy(policy);
  if (!local) {
    policy.manifestUrl = `${origin}/art/manifest.json`;
  }

  const clock = options.clock ?? (() => new Date());
  const store = options.store;
  const secret = options.secret ?? Buffer.alloc(0);

  if (store && secret.length < 32) {
    throw new Error("Missing invitation secret");
  }

  const supabaseUrl = env.SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const cleanBucket = env.CLEAN_BUCKET?.trim() || "nook-clean";

  if (!local) {
    if (!store || !supabaseUrl) {
      throw new Error("Missing hosted settings");
    }
    if (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(supabaseUrl)) {
      throw new Error("Invalid SUPABASE_URL");
    }
    if (!options.verifyToken && !serviceRoleKey) {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
    }
  }

  const trees = store ? new Trees(store, secret, policy, origin) : null;

  const mediaEnabled =
    trees !== null &&
    (local
      ? store instanceof SQLiteStore
      : env.MEDIA_ENABLED !== "false" && Boolean(options.mediaStorage || (supabaseUrl && serviceRoleKey)));

  let media: Media | null = null;
  if (mediaEnabled && trees) {
    const storageAdapter = local
      ? null
      : (options.mediaStorage ??
        new SupabaseMediaStorage({
          supabaseUrl,
          serviceRoleKey,
          bucket: cleanBucket,
        }));
    media = new Media(store!, trees.digest, storageAdapter);
    trees.wishes.media = media;
    (policy.limits as RecordData).wishMedia = MEDIA_LIMITS;
  }

  const threadsEnabled =
    trees !== null && (local ? true : env.THREADS !== "false");

  let feed: LocalFeed | null = options.localFeed ?? null;
  let liveSyncEnabled = false;
  if (local && store instanceof SQLiteStore) {
    if (!feed) feed = new LocalFeed();
    const activeFeed = feed;
    store.onCommit = (writes) => activeFeed.publish(writes);
    liveSyncEnabled = true;
  } else if (!local && store && env.LIVE_SYNC !== "false") {
    if (options.broadcast) {
      const broadcastFn = options.broadcast;
      store.onCommit = (writes) => broadcastFn(writes);
      liveSyncEnabled = true;
    } else if (supabaseUrl && serviceRoleKey) {
      const broadcaster = new SupabaseRealtimeBroadcaster({
        supabaseUrl,
        serviceRoleKey,
      });
      store.onCommit = (writes) => broadcaster.publish(writes);
      liveSyncEnabled = true;
    }
  }

  const verifier: TokenVerifier | null = local
    ? null
    : (options.verifyToken ??
      createSupabaseTokenVerifier({
        supabaseUrl,
        serviceRoleKey,
      }));

  async function principal(req: ApiRequest): Promise<string | null> {
    const auth = req.headers.authorization ?? "";
    if (!auth.startsWith("Bearer ")) {
      return null;
    }
    const bearer = auth.slice(7).trim();
    if (!bearer) return null;
    if (local) {
      return options.identities?.[bearer] ?? null;
    }
    if (!verifier) return null;
    return verifier(bearer);
  }

  return async function handle(req: ApiRequest): Promise<ApiResponse> {
    const method = req.method.toUpperCase();
    const path = req.path;
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "cache-control": "private, no-store",
    };

    if (local && req.headers.origin === origin) {
      headers["access-control-allow-origin"] = origin;
      headers["access-control-expose-headers"] = "Retry-After";
      headers["access-control-allow-methods"] = "GET, POST, PATCH, PUT, DELETE";
      headers["access-control-allow-headers"] =
        "Authorization, Content-Type, Idempotency-Key, If-Match";
      if (method === "OPTIONS") {
        return { statusCode: 204, headers, body: "" };
      }
    }

    let status = 200;
    let body: RecordData;

    if (method === "GET" && path === "/v1/health") {
      body = { status: "ok" };
    } else if (method === "GET" && path === "/v1/bootstrap") {
      const now = clock();
      const season = policy.season as RecordData;
      body = {
        ...policy,
        season: { ...season, wishRevealAt: wishRevealAt(season.id, season.wishRevealAt as string, now) },
        serverNow: now.toISOString(),
        capabilities: {
          photoWishes: media !== null,
          voiceNoteWishes: media !== null,
          doodleWishes: media !== null,
          anonymousThreads: threadsEnabled,
          liveSync: liveSyncEnabled,
        },
      };
    } else {
      try {
        if (!threadsEnabled && (path === "/v1/me/mailbox" || path.includes("/threads/"))) {
          throw new Problem();
        }
        if (!trees) {
          throw new Problem();
        }
        if (feed && method === "GET" && path === "/v1/me/changes") {
          const subject = await principal(req);
          if (!subject) {
            throw new Problem(401, "SIGN_IN_REQUIRED");
          }
          fields(req.query, "cursor");
          requireCondition(typeof req.query.cursor === "string");
          const hint = await feed.wait(sha256Hex(subject), req.query.cursor, 20_000, req.signal);
          return { statusCode: 200, headers, body: JSON.stringify(hint) };
        }

        const stageMatch = path.match(/^\/v1\/staging\/([0-9a-f]{64})$/);
        if (media && stageMatch && method === "PUT") {
          const rawBuf = Buffer.isBuffer(req.body)
            ? req.body
            : Buffer.from(req.body, "utf8");
          if (rawBuf.length > bodyLimit(method, path)) {
            throw new Problem(422, "INVALID_INPUT");
          }
          try {
            await media.put(
              stageMatch[1]!,
              rawBuf,
              req.headers["content-type"] ?? "",
              req.headers["idempotency-key"] ?? "",
              clock
            );
          } catch (err) {
            if (err instanceof Conflict) {
              throw new Problem(409, "VERSION_CONFLICT");
            }
            throw err;
          }
          return { statusCode: 204, headers, body: "" };
        }

        let payload: RecordData = {};
        if (method === "POST" || method === "PATCH" || method === "PUT") {
          const rawStr = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : (req.body ?? "");
          const contentType = (req.headers["content-type"] ?? "")
            .split(";", 1)[0]!
            .trim()
            .toLowerCase();
          requireCondition(
            Buffer.byteLength(rawStr, "utf8") <= bodyLimit(method, path) &&
              contentType === "application/json"
          );
          const parsed: unknown = JSON.parse(rawStr);
          requireCondition(isPlainObject(parsed));
          payload = parsed;
        }

        const needsAuth =
          path !== "/v1/visits" &&
          path !== "/v1/visits/wishes" &&
          path !== "/v1/visits/uploads" &&
          path !== "/v1/visits/uploads/complete" &&
          path !== "/v1/visits/uploads/status" &&
          path !== "/v1/exchange-previews";
        const subject = needsAuth ? await principal(req) : null;

        body = await trees.dispatch(
          method,
          path,
          subject,
          payload,
          req.query,
          req.headers["idempotency-key"] ?? "",
          clock,
          req.sourceIp ?? "unknown",
          req.headers["if-match"] ?? ""
        );

        if (Buffer.isBuffer(body._binary)) {
          headers["content-type"] = String(body._mime ?? "application/octet-stream");
          headers["x-content-type-options"] = "nosniff";
          return { statusCode: 200, headers, body: body._binary };
        }
        if (
          method === "POST" &&
          (path === "/v1/exchanges" || path === "/v1/trees" || path === "/v1/visits/wishes")
        ) {
          status = 201;
        }
        if (method === "DELETE") {
          return { statusCode: 204, headers, body: "" };
        }
      } catch (err) {
        if (err instanceof Problem || err instanceof SyntaxError) {
          const problem =
            err instanceof Problem ? err : new Problem(400, "INVALID_INPUT");
          status = problem.status;
          const errorObj: RecordData = {
            code: problem.code,
            requestId: randomUUID().replaceAll("-", ""),
            retryable: false,
          };
          if (problem.retry) {
            headers["retry-after"] = String(problem.retry);
            errorObj.retryable = true;
            errorObj.retryAfterSeconds = problem.retry;
          }
          body = { error: errorObj };
        } else {
          // Never serialize provider errors, request bodies, or invitation material.
          status = 503;
          body = {
            error: {
              code: "TEMPORARILY_UNAVAILABLE",
              requestId: randomUUID().replaceAll("-", ""),
              retryable: true,
            },
          };
        }
      }
    }

    return { statusCode: status, headers, body: JSON.stringify(body) };
  };
}

/**
 * Adapts an ApiHandler into a standard Web Fetch handler (used by Netlify Functions v2).
 */
export function toFetchHandler(handler: ApiHandler): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    const query: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      query[key] = value;
    });
    const method = request.method.toUpperCase();
    const limit = bodyLimit(method, url.pathname);
    let body: string | Buffer = "";
    if (method === "POST" || method === "PATCH" || method === "PUT") {
      const contentLength = Number(headers["content-length"] ?? "0");
      if (Number.isFinite(contentLength) && contentLength > limit) {
        return new Response(
          JSON.stringify({
            error: {
              code: "INVALID_INPUT",
              requestId: randomUUID().replaceAll("-", ""),
              retryable: false,
            },
          }),
          {
            status: 422,
            headers: {
              "content-type": "application/json",
              "cache-control": "private, no-store",
            },
          }
        );
      }
      const ab = await request.arrayBuffer();
      if (ab.byteLength > limit) {
        return new Response(
          JSON.stringify({
            error: {
              code: "INVALID_INPUT",
              requestId: randomUUID().replaceAll("-", ""),
              retryable: false,
            },
          }),
          {
            status: 422,
            headers: {
              "content-type": "application/json",
              "cache-control": "private, no-store",
            },
          }
        );
      }
      body = url.pathname.startsWith("/v1/staging/")
        ? Buffer.from(ab)
        : Buffer.from(ab).toString("utf8");
    }

    const sourceIp =
      headers["x-nf-client-connection-ip"] ??
      headers["x-forwarded-for"]?.split(",")[0]?.trim() ??
      "unknown";

    const res = await handler({
      method,
      path: url.pathname,
      headers,
      query,
      body,
      sourceIp,
      signal: request.signal,
    });

    const responseBody =
      res.statusCode === 204
        ? null
        : Buffer.isBuffer(res.body)
          ? new Uint8Array(res.body)
          : res.body;

    return new Response(responseBody, {
      status: res.statusCode,
      headers: res.headers,
    });
  };
}
