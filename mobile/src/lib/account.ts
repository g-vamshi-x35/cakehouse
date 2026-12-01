// Customers sign in with their mobile number + password. Supabase logins are
// email based (SMS needs a paid provider), so each number gets a private
// app-only login address. It is never shown to customers and no email is sent.
const LOGIN_DOMAIN = 'app.cakehousekmp.in';

/** 10-digit Indian mobile number, or null if it isn't one. */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

export function phoneLoginEmail(phone10: string) {
  return `91${phone10}@${LOGIN_DOMAIN}`;
}

export function isPhoneLoginEmail(email: string | null | undefined) {
  return !!email && email.endsWith(`@${LOGIN_DOMAIN}`);
}

/** Login field accepts a mobile number (customers) or an email (staff / website accounts). */
export function loginEmailFor(input: string): string | null {
  const v = input.trim();
  if (v.includes('@')) return v.toLowerCase();
  const phone = normalizePhone(v);
  return phone ? phoneLoginEmail(phone) : null;
}

/** "YYYY-MM-DD" from day/month/year fields, or null if not a real, sensible birth date. */
export function birthDate(day: string, month: string, year: string): string | null {
  const d = Number(day), m = Number(month), y = Number(year);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
  const now = new Date();
  if (y < now.getFullYear() - 110 || y > now.getFullYear() - 3) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${y}-${p(m)}-${p(d)}`;
}

export const MIN_PASSWORD = 8;

// "Welcome" is shown only on the very first open; after that a signed-out
// user lands on Login. Stored in the app's private storage.
const WELCOME_KEY = 'cakehouse-welcome-seen';
export function welcomeSeen(): boolean {
  try {
    return globalThis.localStorage?.getItem(WELCOME_KEY) === '1';
  } catch {
    return false;
  }
}
export function markWelcomeSeen() {
  try {
    globalThis.localStorage?.setItem(WELCOME_KEY, '1');
  } catch {}
}
