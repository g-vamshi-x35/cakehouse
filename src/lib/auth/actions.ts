"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { allow, clientIp, RATE_LIMIT_MESSAGE } from "@/lib/security/rateLimit";
import { phoneBirthdayToken, phoneLoginEmail, randomAccountSecret, WRONG_PHONE_OR_DOB } from "@/lib/auth/phoneLogin";
import { cleanText, isValidEmail, isValidName, isValidPhone, isYmd, normalizePhone, safeNextPath } from "@/lib/security/validate";

// Shown instead of crashing when .env.local doesn't have the Supabase keys.
const NOT_CONFIGURED =
  "Login isn't set up yet: add the Supabase keys to .env.local (see .env.example) and restart the server.";

export type AuthActionState = { error?: string } | null;
export type ForgotPasswordState = { error?: string; success?: boolean } | null;

function readNext(formData: FormData): string {
  return safeNextPath(formData.get("next"), "/account");
}


/** Today minus N years, as YYYY-MM-DD bounds for a sensible date of birth. */
function isSensibleBirthday(ymd: string): boolean {
  if (!isYmd(ymd)) return false;
  const y = Number(ymd.slice(0, 4));
  const now = new Date().getFullYear();
  return y >= now - 110 && y <= now - 3;
}

async function logInWithToken(tokenHash: string): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
  return !error;
}

/**
 * Customer sign-up: name + mobile number + date of birth — no password.
 * The same account works in the app (it uses the same login address).
 */
export async function signUpAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED };
  if (!(await allow("signup"))) return { error: RATE_LIMIT_MESSAGE };
  const fullName = cleanText(formData.get("fullName"), 80);
  const phone = normalizePhone(cleanText(formData.get("phone"), 20));
  const birthday = cleanText(formData.get("birthday"), 10);

  if (!isValidName(fullName)) return { error: "Please enter your name using letters only." };
  if (!isValidPhone(phone)) return { error: "Please enter a valid 10-digit mobile number." };
  if (!isSensibleBirthday(birthday)) return { error: "Please enter your date of birth." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: phoneLoginEmail(phone),
    password: randomAccountSecret(),
    options: { data: { full_name: fullName, phone } },
  });

  if (error) {
    if (/already registered|already exists/i.test(error.message)) {
      // Returning customer: same number + birthday simply logs them in.
      const result = await phoneBirthdayToken(phone, birthday, await clientIp());
      if ("tokenHash" in result && (await logInWithToken(result.tokenHash))) redirect(readNext(formData));
      return { error: "This mobile number already has an account. Please log in with your mobile number and date of birth." };
    }
    return { error: "Could not create your account. Please try again." };
  }

  if (data.user) {
    await supabase.from("profiles").update({ birthday, full_name: fullName, phone }).eq("id", data.user.id);
  }

  redirect("/signup/thanks");
}

/** Customer login: mobile number + date of birth (no password). */
export async function phoneSignInAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED };
  const phone = normalizePhone(cleanText(formData.get("phone"), 20));
  const birthday = cleanText(formData.get("birthday"), 10);
  if (!isValidPhone(phone)) return { error: "Please enter a valid 10-digit mobile number." };
  if (!isYmd(birthday)) return { error: "Please enter your date of birth." };

  const result = await phoneBirthdayToken(phone, birthday, await clientIp());
  if ("error" in result) return { error: result.error };
  if (!(await logInWithToken(result.tokenHash))) return { error: WRONG_PHONE_OR_DOB };

  redirect(readNext(formData));
}

/** Older website accounts made with an email + password. */
export async function signInAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED };
  const email = cleanText(formData.get("email"), 254).toLowerCase();
  const password = String(formData.get("password") || "").slice(0, 128);
  if (!(await allow("login", email))) return { error: RATE_LIMIT_MESSAGE };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };

  redirect(readNext(formData));
}

export async function staffSignInAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED };
  const email = cleanText(formData.get("email"), 254).toLowerCase();
  const password = String(formData.get("password") || "").slice(0, 128);
  if (!(await allow("login", email))) return { error: RATE_LIMIT_MESSAGE };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  if (profile?.role === "owner") redirect("/dashboard/owner");
  if (profile?.role === "employee") redirect("/dashboard/employee");
  if (profile?.role === "delivery") redirect("/dashboard/delivery");

  await supabase.auth.signOut();
  return { error: "This account doesn't have staff access." };
}

export async function requestPasswordResetAction(
  _prevState: ForgotPasswordState,
  formData: FormData
): Promise<ForgotPasswordState> {
  if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED };
  const email = cleanText(formData.get("email"), 254).toLowerCase();
  if (!isValidEmail(email)) return { error: "Please enter your email address." };
  if (!(await allow("passwordReset"))) return { error: RATE_LIMIT_MESSAGE };

  // Only send reset links back to our own site, never to an Origin header
  // an attacker made up.
  const rawOrigin = (await headers()).get("origin") ?? "";
  const origin = /^https?:\/\/((www\.)?cakehousekmp\.in|localhost(:\d+)?|127\.0\.0\.1(:\d+)?)$/.test(rawOrigin)
    ? rawOrigin
    : "https://cakehousekmp.in";
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reset-password`,
  });

  // Always report success regardless of whether the email exists — this is
  // the standard anti-enumeration pattern so a bad actor can't use this form
  // to discover which addresses have accounts. The one exception worth
  // surfacing is rate-limiting, since that's actionable for a real user.
  if (error?.status === 429) return { error: "Too many attempts — please wait a bit and try again." };
  return { success: true };
}

export async function signOutAction() {
  if (!isSupabaseConfigured()) redirect("/");
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
