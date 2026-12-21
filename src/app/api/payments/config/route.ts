import { NextResponse } from "next/server";
import { isRazorpayConfigured } from "@/lib/payments/razorpay";
import { isPhonePeConfigured } from "@/lib/payments/phonepe";
import { isAdminClientConfigured } from "@/lib/supabase/admin";

// Lets the website and app ask which online payment is switched on.
export const dynamic = "force-dynamic";

export function GET() {
  const admin = isAdminClientConfigured();
  return NextResponse.json(
    { phonepe: isPhonePeConfigured() && admin, razorpay: isRazorpayConfigured() && admin },
    { headers: { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" } }
  );
}
