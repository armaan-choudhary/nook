/**
 * Validation helpers and canonical Problem error type.
 */
import type { RecordData } from "./storage.js";

export class Problem extends Error {
  readonly status: number;
  readonly code: string;
  readonly retry: number | null;

  constructor(status = 404, code = "RESOURCE_UNAVAILABLE", retry: number | null = null) {
    super(`${code} (${status})`);
    this.name = "Problem";
    this.status = status;
    this.code = code;
    this.retry = retry;
  }
}

export function requireCondition(ok: unknown): asserts ok {
  if (!ok) {
    throw new Problem(422, "INVALID_INPUT");
  }
}

export function isPlainObject(value: unknown): value is RecordData {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isStrictInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

export function fields(data: RecordData, required: string, optional = ""): void {
  const reqSet = required.trim() ? required.trim().split(/\s+/) : [];
  const optSet = optional.trim() ? optional.trim().split(/\s+/) : [];
  const allowed = new Set([...reqSet, ...optSet]);
  const keys = Object.keys(data);
  for (const key of reqSet) {
    requireCondition(Object.prototype.hasOwnProperty.call(data, key));
  }
  for (const key of keys) {
    requireCondition(allowed.has(key));
  }
}

// Reject Unicode Cc (control), Cf (format), Cs (surrogates), and angle brackets.
const FORBIDDEN_LABEL_RE = /[\p{Cc}\p{Cf}\p{Cs}<>]/u;
// Wish text allows \r, \n, \t; rejects other Cc and Cs.
const FORBIDDEN_WISH_CHAR_RE = /(?![\r\n\t])[\p{Cc}\p{Cs}]/u;

export function label(value: unknown, limit: number, empty = false): string {
  requireCondition(typeof value === "string" && value.length <= limit && (empty || value.trim().length > 0));
  requireCondition(!FORBIDDEN_LABEL_RE.test(value));
  return value.trim();
}

export function wishText(value: unknown, limit: number): string {
  requireCondition(typeof value === "string" && value.trim().length > 0 && value.length <= limit);
  requireCondition(!FORBIDDEN_WISH_CHAR_RE.test(value));
  return value.trim();
}

export function version(body: RecordData, current: RecordData): void {
  requireCondition(isStrictInt(body.expectedVersion));
  if (body.expectedVersion !== current.revision) {
    throw new Problem(409, "VERSION_CONFLICT");
  }
}

export function commandKey(key: unknown): asserts key is string {
  requireCondition(typeof key === "string" && /^[!-~]{1,128}$/.test(key));
}

export function stamp(now: Date): string {
  return now.toISOString();
}

export function parseInstant(value: unknown): Date {
  requireCondition(
    typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value)
  );
  const dt = new Date(value);
  requireCondition(!Number.isNaN(dt.getTime()));
  // Reject overflow dates like 2026-02-31T00:00:00Z.
  const match = value.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/);
  if (!match) {
    throw new Problem(422, "INVALID_INPUT");
  }
  const [, y, m, d, h, min, s] = match;
  if (
    dt.getUTCFullYear() !== Number(y) ||
    dt.getUTCMonth() + 1 !== Number(m) ||
    dt.getUTCDate() !== Number(d) ||
    dt.getUTCHours() !== Number(h) ||
    dt.getUTCMinutes() !== Number(min) ||
    dt.getUTCSeconds() !== Number(s)
  ) {
    throw new Problem(422, "INVALID_INPUT");
  }
  return dt;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

let cachedTimeZones: Set<string> | null = null;
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz) return false;
  if (!cachedTimeZones) {
    const zones = new Set(Intl.supportedValuesOf("timeZone"));
    zones.add("UTC");
    cachedTimeZones = zones;
  }
  if (cachedTimeZones.has(tz)) return true;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
