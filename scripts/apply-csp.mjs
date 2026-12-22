/**
 * Injects strict per-HTML SHA-256 CSP headers into apps/web/out and checks for
 * accidental fixture leakage in the static export bundle.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT_DIR = "apps/web/out";
const STATIC_DIR = join(OUT_DIR, "_next/static");
const FIXTURE_MARKERS = /tok_tree_aarav|u_aarav|setFixtureClockOffsetMs/;

function walk(dir, predicate, results = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walk(full, predicate, results);
    } else if (predicate(full)) {
      results.push(full);
    }
  }
  return results;
}

function buildConnectSrc(env) {
  const sources = ["'self'"];
  const apiOrigin = env.NEXT_PUBLIC_API_ORIGIN?.trim() ?? "";
  if (apiOrigin) {
    const parsed = new URL(apiOrigin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error(`Invalid NEXT_PUBLIC_API_ORIGIN: ${apiOrigin}`);
    }
    sources.push(parsed.origin);
  }
  const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || "").trim();
  if (supabaseUrl) {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error(`Invalid SUPABASE_URL: ${supabaseUrl}`);
    }
    const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";
    sources.push(parsed.origin);
    sources.push(`${wsProtocol}//${parsed.host}`);
  }
  return [...new Set(sources)].join(" ");
}

function injectCsp(html, connectSrc) {
  const scriptMatches = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  const hashes = new Set();
  for (const match of scriptMatches) {
    const body = match[1];
    if (body) {
      const digest = createHash("sha256").update(body, "utf8").digest("base64");
      hashes.add(`'sha256-${digest}'`);
    }
  }
  if (hashes.size === 0 || !html.includes("<head>")) {
    throw new Error("Unexpected Next.js HTML output");
  }
  const csp = [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    `connect-src ${connectSrc}`,
    `script-src 'self' ${[...hashes].sort().join(" ")}`,
  ].join("; ");

  const withoutExisting = html.replace(
    /<meta http-equiv="Content-Security-Policy" content="[^"]*">/g,
    ""
  );
  return withoutExisting.replace(
    "<head>",
    `<head><meta http-equiv="Content-Security-Policy" content="${csp}">`
  );
}

const connectSrc = buildConnectSrc(process.env);
const htmlFiles = walk(OUT_DIR, (file) => file.endsWith(".html"));
for (const file of htmlFiles) {
  const updated = injectCsp(readFileSync(file, "utf8"), connectSrc);
  writeFileSync(file, updated);
}

const jsFiles = walk(STATIC_DIR, (file) => file.endsWith(".js"));
for (const file of jsFiles) {
  if (FIXTURE_MARKERS.test(readFileSync(file, "utf8"))) {
    throw new Error(`Fixture code detected in production bundle: ${file}`);
  }
}

for (const route of ["index", "auth", "visit", "exchange/join", "exchanges/shell"]) {
  for (const suffix of [".html", ".txt"]) {
    const target = join(OUT_DIR, `${route}${suffix}`);
    statSync(target);
  }
}

console.log(`CSP applied to ${htmlFiles.length} HTML files (connect-src: ${connectSrc})`);
