import { SUPABASE_URL } from "@/lib/supabase/config";

/** Trim, drop control characters (keeps newlines/tabs) and cap the length. */
export function cleanText(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

/** Indian mobile/landline: 10 digits, optional +91 / 0 prefix, spaces or dashes allowed. */
export function isValidPhone(phone: string): boolean {
  const compact = phone.replace(/[\s()-]/g, "");
  if (!/^\+?\d+$/.test(compact)) return false;
  const digits = compact.replace(/^\+/, "");
  // 10 digits, or 10 digits after a 91 country code or a leading 0.
  return /^\d{10}$/.test(digits) || /^91\d{10}$/.test(digits) || /^0\d{10}$/.test(digits);
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$/.test(email);
}

/** Only photos uploaded to our own storage bucket are accepted. */
export function isOwnUploadUrl(url: string): boolean {
  const prefix = `${SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/public/uploads/`;
  return url.startsWith(prefix) && !url.includes("..") && /^[\w\-./%]+$/.test(url.slice(prefix.length));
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
