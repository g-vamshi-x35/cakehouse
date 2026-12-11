import { NextResponse } from "next/server";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { recordRazorpayPayment, verifyRazorpayWebhook } from "@/lib/payments/razorpay";

/**
 * Razorpay → our server, for payments where the customer closed the page or
 * lost signal before the browser could report back. Add it in the Razorpay
 * dashboard: Settings → Webhooks → URL https://cakehousekmp.in/api/payments/webhook,
 * events "payment.captured" and "order.paid", with a secret that you also set
 * as RAZORPAY_WEBHOOK_SECRET on the server.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyRazorpayWebhook(raw, request.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }
  if (!isAdminClientConfigured()) return NextResponse.json({ error: "Not configured." }, { status: 500 });

  let event: {
    event?: string;
    payload?: { payment?: { entity?: { id?: string; order_id?: string; status?: string } } };
  };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad body." }, { status: 400 });
  }

  const payment = event.payload?.payment?.entity;
  if ((event.event === "payment.captured" || event.event === "order.paid") && payment?.id && payment.order_id) {
    await recordRazorpayPayment(createAdminClient(), {
      razorpayOrderId: payment.order_id,
      razorpayPaymentId: payment.id,
    });
  }
  // Always 200 for events we don't act on, so Razorpay doesn't keep retrying.
  return NextResponse.json({ ok: true });
}
