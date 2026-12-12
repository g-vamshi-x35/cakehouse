import { NextResponse } from "next/server";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { clientIpFrom, hit } from "@/lib/security/rateLimit";
import { isValidPhone, isYmd, normalizePhone } from "@/lib/security/validate";

/**
 * App login without a password: mobile number + date of birth.
 *
 * Only customer accounts can sign in this way (never staff or the owner).
 * On a match we hand back a one-time sign-in token; the app exchanges it with
 * Supabase (verifyOtp) for a normal session. No email is ever sent.
 *
 * A birthday is a weak secret, so guesses are tightly limited per number and
 * per network.
 */
// The app calls this from its own origin (no cookies are involved).
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: CORS });
}

const WRONG = "Mobile number and date of birth don't match. Please check and try again.";

export async function POST(request: Request) {
  if (!isAdminClientConfigured()) {
    return reply({ error: "Login is not available right now. Please try again later." }, 503);
  }
  const body = await request.json().catch(() => ({}));
  const phone = normalizePhone(String(body.phone ?? ""));
  const dob = String(body.dob ?? "");
  if (!isValidPhone(phone) || !isYmd(dob)) return reply({ error: WRONG }, 400);

  const ip = clientIpFrom(request.headers);
  if (!hit(`app-login-ip:${ip}`, 20, 60 * 60_000) || !hit(`app-login-phone:${phone}`, 5, 60 * 60_000)) {
    return reply({ error: "Too many tries. Please wait an hour, or message us on WhatsApp for help." }, 429);
  }

  const admin = createAdminClient();
  const { data: profiles } = await admin
    .from("profiles")
    .select("id")
    .eq("role", "customer")
    .eq("phone", phone)
    .eq("birthday", dob)
    .limit(2);
  // No match, or two customer accounts share this number and birthday (we
  // can't tell which one is theirs) — don't guess.
  if (!profiles || profiles.length !== 1) return reply({ error: WRONG }, 401);

  const { data: user } = await admin.auth.admin.getUserById(profiles[0].id);
  const email = user?.user?.email;
  if (!email) return reply({ error: WRONG }, 401);

  const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !link?.properties?.hashed_token) {
    console.error("app login: generateLink failed", error);
    return reply({ error: "Could not log you in. Please try again." }, 500);
  }
  return reply({ tokenHash: link.properties.hashed_token });
}
