import "server-only";
import Razorpay from "razorpay";
import crypto from "crypto";
import type { createAdminClient } from "@/lib/supabase/admin";

/**
 * Razorpay is switched on by setting these on the server (hosting panel):
 *   NEXT_PUBLIC_RAZORPAY_KEY_ID   rzp_live_… (or rzp_test_… while testing)
 *   RAZORPAY_KEY_SECRET           from the same Razorpay dashboard page
 *   RAZORPAY_WEBHOOK_SECRET       (recommended) the secret you type when adding the webhook
 * plus SUPABASE_SERVICE_ROLE_KEY, which marks orders as paid. Until they're
 * set, checkout keeps showing the shop's UPI QR as before.
 */
export function isRazorpayConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export function getRazorpayClient(): Razorpay {
  return new Razorpay({
    key_id: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID!,
    key_secret: process.env.RAZORPAY_KEY_SECRET!,
  });
}

function safeEqualHex(expectedHex: string, given: string): boolean {
  const a = Buffer.from(expectedHex);
  const b = Buffer.from(String(given));
  // Constant-time compare so the signature can't be guessed byte by byte.
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Checkout handler signature: HMAC-SHA256(order_id|payment_id, key secret). */
export function verifyRazorpaySignature(params: { orderId: string; paymentId: string; signature: string }): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${params.orderId}|${params.paymentId}`).digest("hex");
  return safeEqualHex(expected, params.signature);
}

/** Webhook signature: HMAC-SHA256(raw body, webhook secret) in X-Razorpay-Signature. */
export function verifyRazorpayWebhook(rawBody: string, signature: string | null): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature);
}

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Marks a Razorpay payment as received and confirms its order. Used by both
 * the browser callback (/api/payments/verify) and the webhook, so whichever
 * arrives first wins and the other is a no-op. The amount is the one stored
 * when the Razorpay order was created — never a value from the request.
 */
export async function recordRazorpayPayment(
  supabase: Admin,
  args: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature?: string; orderId?: string }
): Promise<{ ok: true; alreadyPaid?: boolean } | { ok: false }> {
  let query = supabase
    .from("payments")
    .select("id, order_id, amount, status")
    .eq("razorpay_order_id", args.razorpayOrderId);
  // The signed Razorpay order must be the one created for THIS order —
  // otherwise a cheap payment for one order could confirm a different one.
  if (args.orderId) query = query.eq("order_id", args.orderId);
  const { data: payment } = await query.maybeSingle();
  if (!payment) return { ok: false };
  if (payment.status === "paid") return { ok: true, alreadyPaid: true };

  await supabase
    .from("payments")
    .update({
      razorpay_payment_id: args.razorpayPaymentId,
      razorpay_signature: args.razorpaySignature ?? null,
      status: "paid",
    })
    .eq("id", payment.id);

  const { data: current } = await supabase.from("orders").select("total").eq("id", payment.order_id).maybeSingle();
  const paidInFull = current ? Number(payment.amount) >= Number(current.total) : false;

  const { data: order } = await supabase
    .from("orders")
    .update({
      payment_method: "razorpay",
      payment_status: paidInFull ? "paid_full" : "advance_paid",
      order_status: "confirmed",
    })
    .eq("id", payment.order_id)
    .in("payment_status", ["unpaid", "advance_pending"])
    .select("order_number, customer_id, customer_email")
    .maybeSingle();

  if (order?.customer_id) {
    await supabase.from("notifications").insert({
      user_id: order.customer_id,
      title: `Payment received for #${order.order_number}`,
      body: `We've received your payment of ₹${payment.amount}. Your order is confirmed. Thank you!`,
      type: "payment",
    });
  }
  if (order?.customer_email) {
    const { sendEmail, paymentConfirmationEmail } = await import("@/lib/email");
    const { subject, text } = paymentConfirmationEmail({ orderNumber: order.order_number, amount: payment.amount });
    await sendEmail({ to: order.customer_email, subject, text });
  }
  return { ok: true };
}
