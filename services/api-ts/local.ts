/**
 * Loopback-only Node HTTP server using SQLite and .nook-local/accounts.json.
 * Never log paths, query strings, tokens, or request bodies.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bodyLimit, configure, type ApiHandler } from "./app.js";
import { SQLiteStore } from "./storage.js";

export function createLoopbackServer(
  handler: ApiHandler,
  options?: { cleanup?: SQLiteStore }
): Server {
  const cleanup = options?.cleanup;
  const interval = cleanup
    ? setInterval(() => {
        void cleanup.expireMedia(Math.floor(Date.now() / 1000)).catch(() => {});
      }, 60_000)
    : null;
  interval?.unref();

  const srv = createServer(async (req, res) => {
    const method = (req.method ?? "GET").toUpperCase();
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const limit = bodyLimit(method, url.pathname);

    const abortController = new AbortController();
    req.on("close", () => abortController.abort());

    const chunks: Buffer[] = [];
    let total = 0;
    try {
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > limit) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end();
          return;
        }
        chunks.push(buf);
      }
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }

    const data = Buffer.concat(chunks);
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        headers[key.toLowerCase()] = value;
      } else if (Array.isArray(value)) {
        headers[key.toLowerCase()] = value.join(", ");
      }
    }
    const query: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      query[key] = value;
    });

    const result = await handler({
      method,
      path: url.pathname,
      headers,
      query,
      body: url.pathname.startsWith("/v1/staging/") ? data : data.toString("utf8"),
      sourceIp: req.socket.remoteAddress ?? "127.0.0.1",
      signal: abortController.signal,
    });

    const payload = Buffer.isBuffer(result.body)
      ? result.body
      : Buffer.from(result.body, "utf8");

    if (res.writableEnded || res.destroyed) return;
    res.writeHead(result.statusCode, {
      ...result.headers,
      "content-length": String(payload.length),
    });
    res.end(payload);
  });

  srv.on("close", () => {
    if (interval) clearInterval(interval);
  });

  return srv;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  if (process.env.STAGE !== "local") {
    console.error("Set STAGE=local for the loopback server");
    process.exit(1);
  }
  const root = ".nook-local";
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const configPath = join(root, "accounts.json");
  if (!existsSync(configPath)) {
    const initial: Record<string, string> = {
      owner: randomBytes(32).toString("hex"),
      friend: randomBytes(32).toString("hex"),
      secret: randomBytes(32).toString("hex"),
    };
    writeFileSync(configPath, JSON.stringify(initial), { mode: 0o600 });
  }
  const credentials = JSON.parse(readFileSync(configPath, "utf8")) as Record<string, string>;
  let updated = false;
  for (const name of ["guest3", "guest4", "guest5", "guest6"]) {
    if (!credentials[name]) {
      credentials[name] = randomBytes(32).toString("hex");
      updated = true;
    }
  }
  if (updated) {
    const tmp = `${configPath}.tmp`;
    writeFileSync(tmp, JSON.stringify(credentials), { mode: 0o600 });
    renameSync(tmp, configPath);
  }
  const secretHex = credentials.secret!;
  delete credentials.secret;
  const identities: Record<string, string> = {};
  for (const [name, tok] of Object.entries(credentials)) {
    identities[tok] = name;
  }

  const database = new SQLiteStore(join(root, "data.sqlite"));
  const handler = configure(process.env, {
    store: database,
    secret: Buffer.from(secretHex, "hex"),
    identities,
  });

  const srv = createLoopbackServer(handler, { cleanup: database });
  srv.listen(8000, "127.0.0.1", () => {
    console.log("Nook API at http://127.0.0.1:8000/v1");
  });
}
