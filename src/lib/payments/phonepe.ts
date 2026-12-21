import "server-only";
import crypto from "crypto";
import type { createAdminClient } from "@/lib/supabase/admin";

/**
 * PhonePe Payment Gateway (Standard Checkout v2). Switched on by setting these
 * on the website server (hosting panel / .env), from the PhonePe Business
 * dashboard → Developer Settings:
 *   PHONEPE_CLIENT_ID        Client ID
 *   PHONEPE_CLIENT_SECRET    Client Secret
 *   PHONEPE_CLIENT_VERSION   Client Version (a number, e.g. 1)
 *   PHONEPE_ENV              "production" (live) or "sandbox" (testing)
 * and for the webhook (Dashboard → Developer Settings → Webhook):
 *   PHONEPE_WEBHOOK_USERNAME / PHONEPE_WEBHOOK_PASSWORD  — the same username
 *   and password you type there.
 * plus SUPABASE_SERVICE_ROLE_KEY, which marks orders as paid. Until the client
 * keys are set, checkout keeps showing the shop's free UPI QR as before.
 */
export function isPhonePeConfigured(): boolean {
  return Boolean(
    process.env.PHONEPE_CLIENT_ID && process.env.PHONEPE_CLIENT_SECRET && process.env.PHONEPE_CLIENT_VERSION
  );
}

function hosts() {
  // Only for local testing against a fake PhonePe server.
  const override = process.env.PHONEPE_TEST_BASE_URL;
  if (override && (process.env.PHONEPE_ENV ?? "").toLowerCase() === "sandbox") return { pg: override, oauth: override };
  const live = (process.env.PHONEPE_ENV ?? "production").toLowerCase() !== "sandbox";
  return live
    ? { pg: "https://api.phonepe.com/apis/pg", oauth: "https://api.phonepe.com/apis/identity-manager" }
    : { pg: "https://api-preprod.phonepe.com/apis/pg-sandbox", oauth: "https://api-preprod.phonepe.com/apis/pg-sandbox" };
}

type Token = { value: string; refreshAt: number };
let cachedToken: Token | null = null;

async function getToken(force = false): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (!force && cachedToken && now < cachedToken.refreshAt) return cachedToken.value;
  const res = await fetch(`${hosts().oauth}/v1/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.PHONEPE_CLIENT_ID!,
      client_secret: process.env.PHONEPE_CLIENT_SECRET!,
      client_version: String(process.env.PHONEPE_CLIENT_VERSION),
      grant_type: "client_credentials",
    }),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    token_type?: string;
    issued_at?: number;
    expires_at?: number;
  };
  if (!res.ok || !data.access_token) throw new Error(`PhonePe token failed (${res.status})`);
  const issued = Number(data.issued_at) || now;
  const expires = Number(data.expires_at) || now + 600;
  // Refresh half-way through the token's life, like PhonePe's own SDK.
  cachedToken = { value: `${data.token_type || "O-Bearer"} ${data.access_token}`, refreshAt: Math.floor(issued + (expires - issued) / 2) };
  return cachedToken.value;
}

async function pgRequest<T>(path: string, init: { method: "GET" | "POST"; body?: unknown }, retried = false): Promise<T> {
  const res = await fetch(`${hosts().pg}${path}`, {
    method: init.method,
    headers: { "Content-Type": "application/json", Authorization: await getToken(retried) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  if (res.status === 401 && !retried) return pgRequest<T>(path, init, true);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`PhonePe ${path} failed (${res.status}): ${JSON.stringify(data).slice(0, 300)}`);
  return data as T;
}

/** Unique id for one payment attempt: letters, digits, "-" and "_" only, ≤ 63 chars. */
export function newMerchantOrderId(orderNumber: string): string {
  const safe = String(orderNumber).replace(/[^A-Za-z0-9]/g, "").slice(0, 20) || "ORDER";
  return `CH${safe}-${Date.now().toString(36)}${crypto.randomBytes(3).toString("hex")}`;
}

/** Starts a PhonePe payment and returns the PhonePe page to send the customer to. */
export async function createPhonePePayment(args: {
  merchantOrderId: string;
  amountRupees: number;
  redirectUrl: string;
  orderNumber: string;
}): Promise<{ redirectUrl: string; phonepeOrderId: string }> {
  const data = await pgRequest<{ orderId?: string; redirectUrl?: string }>("/checkout/v2/pay", {
    method: "POST",
    body: {
      merchantOrderId: args.merchantOrderId,
      amount: Math.round(args.amountRupees * 100), // paise
      expireAfter: 1200, // 20 minutes to finish paying
      metaInfo: { udf1: args.orderNumber },
      paymentFlow: {
        type: "PG_CHECKOUT",
        message: `Cake House order #${args.orderNumber}`,
        merchantUrls: { redirectUrl: args.redirectUrl },
      },
    },
  });
  if (!data.redirectUrl) throw new Error("PhonePe did not return a payment page");
  return { redirectUrl: data.redirectUrl, phonepeOrderId: data.orderId ?? "" };
}

export type PhonePeStatus = {
  state?: string; // COMPLETED | FAILED | PENDING
  amount?: number; // paise
  orderId?: string;
  paymentDetails?: { transactionId?: string; state?: string; amount?: number; paymentMode?: string }[];
};

export function getPhonePeOrderStatus(merchantOrderId: string): Promise<PhonePeStatus> {
  return pgRequest<PhonePeStatus>(`/checkout/v2/order/${encodeURIComponent(merchantOrderId)}/status?details=false`, {
    method: "GET",
  });
}

/**
 * PhonePe signs webhooks with Authorization: SHA256("username:password"),
 * using the username/password set on the PhonePe dashboard.
 */
export function verifyPhonePeWebhook(authorization: string | null): boolean {
  const user = process.env.PHONEPE_WEBHOOK_USERNAME;
  const pass = process.env.PHONEPE_WEBHOOK_PASSWORD;
  if (!user || !pass || !authorization) return false;
  const expected = crypto.createHash("sha256").update(`${user}:${pass}`).digest("hex");
  const given = authorization.replace(/^SHA256\s+/i, "").trim().toLowerCase();
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Asks PhonePe for the real status of one attempt and, if it's paid for the
 * full stored amount, marks the payment paid and confirms the order. Used by
 * the return page, the app and the webhook — whichever comes first wins and
 * the rest are no-ops. We never trust a "paid" claim from the browser or the
 * webhook body; PhonePe's status API is the only source of truth.
 */
export async function syncPhonePePayment(
  supabase: Admin,
  merchantOrderId: string
): Promise<{ state: "paid" | "pending" | "failed" | "unknown"; orderId?: string }> {
  const { data: payment } = await supabase
    .from("payments")
    .select("id, order_id, amount, status")
    .eq("gateway_order_id", merchantOrderId)
    .maybeSingle();
  if (!payment) return { state: "unknown" };
  if (payment.status === "paid") return { state: "paid", orderId: payment.order_id };

  const status = await getPhonePeOrderStatus(merchantOrderId);
  const expectedPaise = Math.round(Number(payment.amount) * 100);

  if (status.state === "FAILED") {
    await supabase.from("payments").update({ status: "failed" }).eq("id", payment.id).neq("status", "paid");
    return { state: "failed", orderId: payment.order_id };
  }
  if (status.state !== "COMPLETED") return { state: "pending", orderId: payment.order_id };
  if (Number(status.amount) < expectedPaise) {
    console.error("PhonePe amount mismatch", merchantOrderId, status.amount, expectedPaise);
    return { state: "unknown", orderId: payment.order_id };
  }

  const txn = status.paymentDetails?.find((p) => p.state === "COMPLETED")?.transactionId ?? status.orderId ?? null;
  const { data: updated } = await supabase
    .from("payments")
    .update({ status: "paid", gateway_payment_id: txn })
    .eq("id", payment.id)
    .neq("status", "paid")
    .select("id")
    .maybeSingle();
  if (!updated) return { state: "paid", orderId: payment.order_id }; // someone else just recorded it

  const { data: current } = await supabase.from("orders").select("total").eq("id", payment.order_id).maybeSingle();
  const paidInFull = current ? Number(payment.amount) >= Number(current.total) : false;

  const { data: order } = await supabase
    .from("orders")
    .update({
      payment_method: "phonepe",
      payment_status: paidInFull ? "paid_full" : "advance_paid",
      order_status: "confirmed",
    })
    .eq("id", payment.order_id)
    .in("payment_status", ["unpaid", "advance_pending"])
    .neq("order_status", "cancelled")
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
  if (order) {
    const { data: staff } = await supabase.from("profiles").select("id").in("role", ["owner", "employee"]);
    if (staff?.length) {
      await supabase.from("notifications").insert(
        staff.map((s) => ({
          user_id: s.id,
          title: `₹${payment.amount} paid online · #${order.order_number}`,
          body: "PhonePe payment received. The order is confirmed automatically.",
          type: "payment",
          entity_id: payment.order_id,
        }))
      );
    }
  }
  if (order?.customer_email) {
    const { sendEmail, paymentConfirmationEmail } = await import("@/lib/email");
    const { subject, text } = paymentConfirmationEmail({ orderNumber: order.order_number, amount: payment.amount });
    await sendEmail({ to: order.customer_email, subject, text });
  }
  return { state: "paid", orderId: payment.order_id };
}
