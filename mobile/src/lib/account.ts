import { getRandomBytes } from 'expo-crypto';
import { supabase } from './supabase';

// Customers sign up with name, mobile number and birthday — no password.
// Supabase logins are email based (SMS needs a paid provider), so each number
// gets a private app-only login address with a random secret that never
// leaves the phone. It is never shown to customers and no email is sent.
// To log in again (after logging out, or on a new phone) the customer enters
// their mobile number + date of birth, checked by the website's server.
const LOGIN_DOMAIN = 'app.cakehousekmp.in';

/** The website (its server checks phone + birthday logins and runs payments). */
export const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL || 'https://cakehousekmp.in';

/** A long random secret for the account; the customer never sees or types it. */
export function randomSecret(): string {
  return Array.from(getRandomBytes(24), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Sign in with mobile number + date of birth. Returns an error message, or null on success. */
export async function loginWithPhoneAndBirthday(phone10: string, dob: string): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(`${SITE_URL}/api/app/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: phone10, dob }),
    });
  } catch {
    return 'No internet connection. Please check and try again.';
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.tokenHash) return data.error || 'Could not log you in. Please try again.';
  const { error } = await supabase.auth.verifyOtp({ token_hash: data.tokenHash, type: 'email' });
  return error ? 'Could not log you in. Please try again.' : null;
}

/** 10-digit Indian mobile number, or null if it isn't one. */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** While typing: keep digits only, at most 10. */
export function onlyPhoneDigits(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 10);
}

/** While typing: letters (any language), spaces and dots only — no numbers or symbols. */
export function onlyNameChars(input: string): string {
  return input.replace(/[^\p{L}\p{M} .]/gu, '').replace(/\s{2,}/g, ' ').replace(/^[\s.]+/, '').slice(0, 60);
}

/** A person's name: letters, spaces and dots, 2–60 characters. */
export function isValidName(input: string): boolean {
  const n = input.trim();
  return n.length >= 2 && n.length <= 60 && /^[\p{L}\p{M}][\p{L}\p{M} .]*$/u.test(n);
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
