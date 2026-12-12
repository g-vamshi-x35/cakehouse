import "server-only";
import { randomBytes } from "node:crypto";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { hit } from "@/lib/security/rateLimit";

/**
 * Customers (website and app) log in with mobile number + date of birth — no
 * password. Every customer account made this way uses a private login address
 * built from the number, so the same account works on the website and the app.
 * It is never shown to customers and no email is sent to it.
 */
export const PHONE_LOGIN_DOMAIN = "app.cakehousekmp.in";
export const phoneLoginEmail = (phone10: string) => `91${phone10}@${PHONE_LOGIN_DOMAIN}`;

/** A long random secret for the account; the customer never sees or types it. */
export const randomAccountSecret = () => randomBytes(24).toString("hex");

export const WRONG_PHONE_OR_DOB = "Mobile number and date of birth don't match. Please check and try again.";
export const TOO_MANY_TRIES = "Too many tries. Please wait an hour, or message us on WhatsApp for help.";

/**
 * Checks mobile number + date of birth against CUSTOMER accounts only (never
 * staff or the owner). On a match returns a one-time sign-in token that the
 * caller exchanges with Supabase (verifyOtp, type "email") for a session.
 *
 * A birthday is a weak secret, so guesses are limited per number and per network.
 */
export async function phoneBirthdayToken(
  phone10: string,
  dob: string,
  ip: string
): Promise<{ tokenHash: string } | { error: string; status: number }> {
  if (!isAdminClientConfigured()) {
    return { error: "Login is not available right now. Please try again later.", status: 503 };
  }
  if (!hit(`phone-login-ip:${ip}`, 20, 60 * 60_000) || !hit(`phone-login:${phone10}`, 5, 60 * 60_000)) {
    return { error: TOO_MANY_TRIES, status: 429 };
  }

  const admin = createAdminClient();
  const { data: profiles } = await admin
    .from("profiles")
    .select("id")
    .eq("role", "customer")
    .eq("phone", phone10)
    .eq("birthday", dob)
    .limit(5);
  if (!profiles?.length) return { error: WRONG_PHONE_OR_DOB, status: 401 };

  // Normally one account. If an older email account shares the number and
  // birthday, prefer the phone account; otherwise we can't tell — don't guess.
  const emails = await Promise.all(
    profiles.map(async (p) => (await admin.auth.admin.getUserById(p.id)).data.user?.email ?? null)
  );
  let email: string | null = null;
  if (emails.length === 1) email = emails[0];
  else email = emails.find((e) => e === phoneLoginEmail(phone10)) ?? null;
  if (!email) return { error: WRONG_PHONE_OR_DOB, status: 401 };

  const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !link?.properties?.hashed_token) {
    console.error("phone login: generateLink failed", error);
    return { error: "Could not log you in. Please try again.", status: 500 };
  }
  return { tokenHash: link.properties.hashed_token };
}
