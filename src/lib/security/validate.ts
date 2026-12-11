/** Trim, drop control characters (keeps newlines/tabs) and cap the length. */
export function cleanText(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

/**
 * Indian mobile number: exactly 10 digits starting 6–9. Spaces/dashes and a
 * +91 / 91 / 0 prefix are tolerated (stripped) so pasted numbers still work.
 */
export function normalizePhone(phone: string): string {
  let d = String(phone ?? "").replace(/[\s()-]/g, "");
  if (/^\+?91\d{10}$/.test(d)) d = d.replace(/^\+?91/, "");
  else if (/^0\d{10}$/.test(d)) d = d.slice(1);
  return d;
}

export function isValidPhone(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizePhone(phone));
}

/** A person's name: letters (any language), spaces and dots only, 2–60 characters. */
export function isValidName(name: string): boolean {
  const n = String(name ?? "").trim();
  return n.length >= 2 && n.length <= 60 && /^[\p{L}\p{M}][\p{L}\p{M} .]*$/u.test(n);
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$/.test(email);
}

/** Safe in-app redirect target after login: a local path only (blocks //evil.com and /\evil.com). */
export function safeNextPath(next: unknown, fallback: string): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\r\n\t]/.test(next)) return fallback;
  return next;
}

export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const isHm = (s: string) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s);
