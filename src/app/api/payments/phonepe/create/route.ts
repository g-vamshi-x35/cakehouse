import { NextResponse } from "next/server";
import { clientIpFrom, hit, RATE_LIMITS, RATE_LIMIT_MESSAGE } from "@/lib/security/rateLimit";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { createPhonePePayment, isPhonePeConfigured, newMerchantOrderId } from "@/lib/payments/phonepe";
import { publicSiteUrl } from "@/lib/payments/siteUrl";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "POST, OPTIONS" } });
}

/** Starts a PhonePe payment for an order's advance and returns PhonePe's payment page. */
export async function POST(request: Request) {
  const { limit, windowMs } = RATE_LIMITS.payment;
  if (!hit(`payment:${clientIpFrom(request.headers)}`, limit, windowMs)) {
    return NextResponse.json({ error: RATE_LIMIT_MESSAGE }, { status: 429, headers: CORS });
  }
  if (!isPhonePeConfigured() || !isAdminClientConfigured()) {
    return NextResponse.json({ error: "Online payments aren't switched on yet." }, { status: 503, headers: CORS });
  }

  const { orderId } = await request.json().catch(() => ({}));
  if (!orderId || typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId)) {
    return NextResponse.json({ error: "Invalid order." }, { status: 400, headers: CORS });
  }

  // The order's random UUID is the capability (same as the confirmation page).
  // The amount always comes from the stored order, never from the request.
  const supabase = createAdminClient();
  const { data: order } = await supabase
    .from("orders")
    .select("id, order_number, advance_amount, payment_status, order_status")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404, headers: CORS });
  if (order.order_status === "cancelled") {
    return NextResponse.json({ error: "This order was cancelled." }, { status: 409, headers: CORS });
  }
  if (order.payment_status !== "unpaid" && order.payment_status !== "advance_pending") {
    return NextResponse.json({ error: "This order has already been paid." }, { status: 409, headers: CORS });
  }
  const amount = Number(order.advance_amount);
  if (!Number.isFinite(amount) || amount < 1) {
    return NextResponse.json({ error: "Nothing to pay for this order." }, { status: 400, headers: CORS });
  }

  const merchantOrderId = newMerchantOrderId(order.order_number);
  const { error: insertError } = await supabase.from("payments").insert({
    order_id: orderId,
    amount,
    method: "phonepe",
    gateway_order_id: merchantOrderId,
    status: "created",
  });
  if (insertError) {
    console.error("PhonePe payment row insert failed:", insertError.message);
    return NextResponse.json({ error: "Could not start payment. Please try again." }, { status: 500, headers: CORS });
  }

  try {
    const site = publicSiteUrl(request.headers);
    const { redirectUrl } = await createPhonePePayment({
      merchantOrderId,
      amountRupees: amount,
      orderNumber: order.order_number,
      redirectUrl: `${site}/checkout/success/${orderId}?pp=${encodeURIComponent(merchantOrderId)}`,
    });
    return NextResponse.json({ redirectUrl }, { headers: CORS });
  } catch (err) {
    console.error("PhonePe create payment failed:", err);
    await supabase.from("payments").update({ status: "failed" }).eq("gateway_order_id", merchantOrderId);
    return NextResponse.json({ error: "Could not start payment. Please try again." }, { status: 502, headers: CORS });
  }
}
