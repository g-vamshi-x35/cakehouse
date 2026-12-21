import { NextResponse } from "next/server";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { isPhonePeConfigured, syncPhonePePayment, verifyPhonePeWebhook } from "@/lib/payments/phonepe";

/**
 * PhonePe → our server, for payments where the customer closed the page or
 * lost signal before coming back. Set it in the PhonePe Business dashboard →
 * Developer Settings → Webhook: URL https://cakehousekmp.in/api/payments/phonepe/webhook,
 * events "checkout.order.completed" and "checkout.order.failed", and a
 * username + password that you also set as PHONEPE_WEBHOOK_USERNAME /
 * PHONEPE_WEBHOOK_PASSWORD on the server.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyPhonePeWebhook(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }
  if (!isPhonePeConfigured() || !isAdminClientConfigured()) {
    return NextResponse.json({ error: "Not configured." }, { status: 503 });
  }

  let body: { payload?: { merchantOrderId?: string; originalMerchantOrderId?: string } };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad body." }, { status: 400 });
  }

  // The webhook only tells us WHICH attempt changed; the real status always
  // comes from PhonePe's status API inside syncPhonePePayment.
  const merchantOrderId = body.payload?.merchantOrderId ?? body.payload?.originalMerchantOrderId;
  if (merchantOrderId && /^[A-Za-z0-9_-]{1,63}$/.test(merchantOrderId)) {
    try {
      await syncPhonePePayment(createAdminClient(), merchantOrderId);
    } catch (err) {
      console.error("PhonePe webhook sync failed:", err);
      return NextResponse.json({ error: "Try again." }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true });
}
