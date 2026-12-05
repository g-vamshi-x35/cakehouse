import "server-only";
import { headers } from "next/headers";

/**
 * Small in-memory, per-IP rate limiter (sliding window).
 *
 * Each server instance keeps its own counters, so this is a first line of
 * defence against bots and accidental double-submits. The database also
 * enforces per-phone/per-email limits (migration 0029), which hold across
 * all instances.
 */
type Bucket = { hits: number[] };
const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, b] of buckets) {
    if (!b.hits.length || now - b.hits[b.hits.length - 1] > 3_600_000) buckets.delete(key);
  }
}

export function clientIpFrom(h: Headers): string {
  const fwd = h.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return h.get("x-real-ip") || "unknown";
}

export async function clientIp(): Promise<string> {
  return clientIpFrom(await headers());
}

/** Returns true when the call is allowed, false when the limit is exceeded. */
export function hit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  sweep(now);
  const b = buckets.get(key) ?? { hits: [] };
  b.hits = b.hits.filter((t) => now - t < windowMs);
  if (b.hits.length >= limit) {
    buckets.set(key, b);
    return false;
  }
  b.hits.push(now);
  buckets.set(key, b);
  return true;
}

export const RATE_LIMITS = {
  login: { limit: 10, windowMs: 10 * 60_000 },
  // Per IP. Mobile carriers put many customers behind one IP, so the
  // public-form limits are generous; the database adds tighter per-phone limits.
  signup: { limit: 15, windowMs: 60 * 60_000 },
  passwordReset: { limit: 5, windowMs: 60 * 60_000 },
  order: { limit: 30, windowMs: 10 * 60_000 },
  customCake: { limit: 15, windowMs: 60 * 60_000 },
  contact: { limit: 15, windowMs: 60 * 60_000 },
  coupon: { limit: 60, windowMs: 10 * 60_000 },
  geocode: { limit: 60, windowMs: 10 * 60_000 },
  payment: { limit: 20, windowMs: 10 * 60_000 },
  review: { limit: 10, windowMs: 60 * 60_000 },
  accountDeletion: { limit: 5, windowMs: 60 * 60_000 },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;

export const RATE_LIMIT_MESSAGE = "Too many attempts. Please wait a few minutes and try again.";

/** Rate-limit a server action by the caller's IP. */
export async function allow(name: RateLimitName, extraKey = ""): Promise<boolean> {
  const { limit, windowMs } = RATE_LIMITS[name];
  return hit(`${name}:${await clientIp()}${extraKey ? `:${extraKey}` : ""}`, limit, windowMs);
}
