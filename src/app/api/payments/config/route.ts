import { NextResponse } from "next/server";
import { isRazorpayConfigured } from "@/lib/payments/razorpay";
import { isAdminClientConfigured } from "@/lib/supabase/admin";

// Lets the app ask whether online card/UPI payment (Razorpay) is switched on.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    { razorpay: isRazorpayConfigured() && isAdminClientConfigured() },
    { headers: { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" } }
  );
}
