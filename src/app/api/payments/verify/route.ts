import { NextResponse } from "next/server";
import { clientIpFrom, hit, RATE_LIMITS, RATE_LIMIT_MESSAGE } from "@/lib/security/rateLimit";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { isRazorpayConfigured, recordRazorpayPayment, verifyRazorpaySignature } from "@/lib/payments/razorpay";

// Called by the browser right after Razorpay Checkout succeeds.
export async function POST(request: Request) {
  const { limit, windowMs } = RATE_LIMITS.payment;
  if (!hit(`payment:${clientIpFrom(request.headers)}`, limit, windowMs)) {
    return NextResponse.json({ error: RATE_LIMIT_MESSAGE }, { status: 429 });
  }
  if (!isRazorpayConfigured() || !isAdminClientConfigured()) {
    return NextResponse.json({ error: "Online payments aren't configured yet." }, { status: 500 });
  }

  const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = await request.json().catch(() => ({}));
  if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return NextResponse.json({ error: "Missing payment details." }, { status: 400 });
  }

  const valid = verifyRazorpaySignature({
    orderId: String(razorpayOrderId),
    paymentId: String(razorpayPaymentId),
    signature: String(razorpaySignature),
  });
  if (!valid) return NextResponse.json({ error: "Payment verification failed." }, { status: 400 });

  const result = await recordRazorpayPayment(createAdminClient(), {
    orderId: String(orderId),
    razorpayOrderId: String(razorpayOrderId),
    razorpayPaymentId: String(razorpayPaymentId),
    razorpaySignature: String(razorpaySignature),
  });
  if (!result.ok) return NextResponse.json({ error: "Payment verification failed." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
