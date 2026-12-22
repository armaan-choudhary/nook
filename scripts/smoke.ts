/**
 * Isolated loopback browser test using the TypeScript API + SQLiteStore.
 * Never touches persistent .nook-local accounts.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { configure } from "../services/api-ts/app.js";
import { createLoopbackServer } from "../services/api-ts/local.js";
import { SQLiteStore } from "../services/api-ts/storage.js";

const folder = mkdtempSync(join(tmpdir(), "nook-smoke-"));
const token = randomBytes(32).toString("hex");
const member = randomBytes(32).toString("hex");
const third = randomBytes(32).toString("hex");
const fourth = randomBytes(32).toString("hex");
const release = join(folder, "release");
const exchangeRelease = join(folder, "exchange");
const minuteFlag = join(folder, "minute");

const store = new SQLiteStore(join(folder, "db.sqlite"));
const handler = configure(
  { STAGE: "local", WEB_ORIGIN: "http://localhost:3100" },
  {
    store,
    identities: {
      [token]: "owner",
      [member]: "member",
      [third]: "third",
      [fourth]: "fourth",
    },
    secret: randomBytes(32),
    clock: () => {
      const day = existsSync(exchangeRelease)
        ? 31
        : existsSync(release)
          ? 25
          : 19;
      const minute = existsSync(minuteFlag) ? 1 : 0;
      return new Date(Date.UTC(2026, 11, day, 0, minute, 0));
    },
  }
);

const server = createLoopbackServer(handler);
await new Promise<void>((resolve) => server.listen(8000, "127.0.0.1", () => resolve()));

try {
  const exitCode = await new Promise<number>((resolve) => {
    const child = spawn("node", ["apps/web/scripts/api-smoke.mjs"], {
      stdio: "inherit",
      env: {
        ...process.env,
        NOOK_SMOKE_TOKEN: token,
        NOOK_SMOKE_MEMBER: member,
        NOOK_SMOKE_THIRD: third,
        NOOK_SMOKE_FOURTH: fourth,
        NOOK_EXCHANGE_RELEASE: exchangeRelease,
        NOOK_SMOKE_MINUTE: minuteFlag,
        NOOK_SMOKE_RELEASE: release,
      },
    });
    child.on("close", (code) => resolve(code ?? 1));
    child.on("error", () => resolve(1));
  });
  if (exitCode !== 0) {
    process.exitCode = exitCode;
  }
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await store.close();
  rmSync(folder, { recursive: true, force: true });
}
