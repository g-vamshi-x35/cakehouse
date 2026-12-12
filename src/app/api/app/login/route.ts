import { NextResponse } from "next/server";
import { clientIpFrom } from "@/lib/security/rateLimit";
import { isValidPhone, isYmd, normalizePhone } from "@/lib/security/validate";
import { phoneBirthdayToken, WRONG_PHONE_OR_DOB } from "@/lib/auth/phoneLogin";

/**
 * App login without a password: mobile number + date of birth (customers only).
 * Returns a one-time token; the app exchanges it with Supabase for a session.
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

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const phone = normalizePhone(String(body.phone ?? ""));
  const dob = String(body.dob ?? "");
  if (!isValidPhone(phone) || !isYmd(dob)) {
    return NextResponse.json({ error: WRONG_PHONE_OR_DOB }, { status: 400, headers: CORS });
  }
  const result = await phoneBirthdayToken(phone, dob, clientIpFrom(request.headers));
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status, headers: CORS });
  return NextResponse.json({ tokenHash: result.tokenHash }, { headers: CORS });
}
