import type { Metadata } from "next";
import Link from "next/link";
import { FiPhone, FiPackage } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";
import PageHero from "@/components/ui/PageHero";
import Button from "@/components/ui/Button";
import PaymentQrCard from "@/components/checkout/PaymentQrCard";
import SuccessRazorpay from "@/components/checkout/SuccessRazorpay";
import PhonePePayButton from "@/components/checkout/PhonePePayButton";
import PhonePeReturnCheck from "@/components/checkout/PhonePeReturnCheck";
import { isPhonePeConfigured, syncPhonePePayment } from "@/lib/payments/phonepe";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import OrderCelebration from "@/components/checkout/OrderCelebration";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { business } from "@/data/business";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import type { PaymentStatus } from "@/lib/supabase/types";
import { QUICK_ORDER_ADVANCE_AMOUNT, MIN_LEAD_HOURS, MAX_LEAD_HOURS_NOTICE } from "@/lib/orders/constants";

export const metadata: Metadata = { title: "Order Confirmed | Cake House" };

type Props = {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ method?: string; amount?: string; pp?: string }>;
};

type OrderRow = {
  order_number: string;
  customer_name: string;
  customer_phone: string;
  total: number;
  advance_amount: number;
  delivery_address: string;
  delivery_charge: number;
  delivery_distance_km: number | null;
  event_date: string | null;
  event_time?: string | null;
  payment_status: PaymentStatus;
  payment_method?: "razorpay" | "phonepe" | "qr_manual" | "cod";
};

type OrderItemRow = {
  product_name: string;
  weight_label: string | null;
  flavour: string | null;
  quantity: number;
};

const PAYMENT_STATUS_LABEL: Record<PaymentStatus, { text: string; className: string }> = {
  unpaid: { text: "Unpaid", className: "bg-red-100 text-red-700" },
  advance_pending: { text: "Advance — waiting for our check", className: "bg-amber-100 text-amber-700" },
  advance_paid: { text: "Advance Paid", className: "bg-green-100 text-green-700" },
  paid_full: { text: "Paid in Full", className: "bg-green-100 text-green-700" },
  refunded: { text: "Refunded", className: "bg-gray-100 text-gray-600" },
};

function formatDate(value: string | null): string | null {
  if (!value) return null;
  try {
    return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return value;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function OrderSuccessPage({ params, searchParams }: Props) {
  const { orderId } = await params;
  const { method, amount, pp } = await searchParams;
  const phonepeOn = isPhonePeConfigured() && isAdminClientConfigured();

  // Back from PhonePe's payment page: ask PhonePe for the result right away so
  // the customer sees "Advance Paid" without waiting for the webhook.
  if (phonepeOn && pp && /^[A-Za-z0-9_-]{1,63}$/.test(pp) && UUID_RE.test(orderId)) {
    await syncPhonePePayment(createAdminClient(), pp).catch((err) => console.error("PhonePe return check failed:", err));
  }

  let order: OrderRow | null = null;
  let orderItems: OrderItemRow[] = [];

  // Guest orders aren't readable through the public API (that used to leak
  // every guest's phone/address), so this page reads its one order through
  // get_order_confirmation (migration 0025). The order's random UUID in the
  // URL is what grants access to it.
  if (isSupabaseConfigured() && UUID_RE.test(orderId)) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("get_order_confirmation", { p_order_id: orderId });
    if (data) {
      const { items, ...rest } = data as OrderRow & { items?: OrderItemRow[] };
      order = rest;
      orderItems = items ?? [];
    }
  }

  const whatsappHref = buildWhatsAppLink(
    `Hi ${business.name}! I just placed order ${order?.order_number ?? orderId} on the website.`
  );
  const deliveryDate = formatDate(order?.event_date ?? null);
  const isPayLater = order ? order.payment_method === "cod" : method === "later";
  const statusInfo = order
    ? isPayLater && order.payment_status === "unpaid"
      ? { text: "Pay Later — pay on delivery", className: "bg-blue-100 text-blue-700" }
      : PAYMENT_STATUS_LABEL[order.payment_status]
    : null;
  const needsAdvance = order ? order.payment_status === "advance_pending" : method === "qr";
  const paidOnline = order?.payment_method === "phonepe" || order?.payment_method === "razorpay";

  return (
    <>
      <PageHero eyebrow="Thank You" title="Order Confirmed!" />
      <section className="bg-cream-light py-16 md:py-20">
        <div className="container-px max-w-xl mx-auto text-center space-y-6">
          <OrderCelebration />

          <div>
            <h2 className="font-heading text-2xl text-brown">🎉 Thank You!</h2>
            <p className="text-ink/70 mt-1">
              {isPayLater
                ? "Your order is confirmed. Please pay the full amount when your order is delivered."
                : needsAdvance
                  ? "Your order has been placed. Please pay the ₹" +
                    (order?.advance_amount ?? (Number(amount) || QUICK_ORDER_ADVANCE_AMOUNT)) +
                    " advance below if you haven't already — we confirm it once we see your payment."
                  : "Your order has been placed successfully."}
            </p>
          </div>

          {order ? (
            <div className="bg-cream rounded-2xl p-5 text-left text-sm space-y-2.5">
              <DetailRow label="Order ID" value={`#${order.order_number}`} />
              <DetailRow label="Customer Name" value={order.customer_name} />
              {orderItems.map((item, i) => (
                <DetailRow
                  key={i}
                  label={orderItems.length > 1 ? `Cake ${i + 1}` : "Cake Name"}
                  value={`${item.product_name}${item.quantity > 1 ? ` x${item.quantity}` : ""}`}
                />
              ))}
              {orderItems.some((i) => i.weight_label) && (
                <DetailRow
                  label="Weight"
                  value={orderItems.map((i) => i.weight_label).filter(Boolean).join(", ")}
                />
              )}
              {orderItems.some((i) => i.flavour) && (
                <DetailRow
                  label="Flavour"
                  value={orderItems.map((i) => i.flavour).filter(Boolean).join(", ")}
                />
              )}
              {deliveryDate && <DetailRow label="Delivery Date" value={deliveryDate} />}
              <DetailRow label="From (Our Bakery)" value={business.address} />
              <DetailRow label="To (Delivery Address)" value={order.delivery_address} />
              <DetailRow label="Phone Number" value={order.customer_phone} />
              {order.delivery_charge > 0 && (
                <DetailRow
                  label="Delivery Charge"
                  value={
                    order.delivery_distance_km != null
                      ? `₹${order.delivery_charge} (${order.delivery_distance_km.toFixed(1)} km)`
                      : `₹${order.delivery_charge}`
                  }
                />
              )}
              <DetailRow label="Total Amount" value={`₹${order.total}`} />
              <DetailRow
                label="Payment"
                value={
                  isPayLater
                    ? "Pay Later (on delivery)"
                    : paidOnline
                      ? `₹${order.advance_amount} advance paid online`
                      : `₹${order.advance_amount} advance by UPI`
                }
              />
              <DetailRow
                label={isPayLater ? "To pay on delivery" : "Remaining on delivery"}
                value={`₹${Math.max(0, order.total - order.advance_amount)}`}
              />
              <DetailRow
                label="Estimated Preparation Time"
                value={`${MIN_LEAD_HOURS}–${MAX_LEAD_HOURS_NOTICE} hours`}
              />
              {statusInfo && (
                <div className="flex justify-between items-center gap-3 pt-1">
                  <span className="text-ink/50">Payment Status</span>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${statusInfo.className}`}>
                    {statusInfo.text}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-ink/70">Your order has been placed. We&apos;ll start preparing it soon!</p>
          )}

          {needsAdvance && (
            <div className="text-left">
              <p className="text-sm font-semibold text-brown mb-3 text-center">Advance payment</p>
              {pp && phonepeOn && UUID_RE.test(orderId) && (
                <div className="mb-4">
                  <PhonePeReturnCheck orderId={orderId} />
                </div>
              )}
              {order && UUID_RE.test(orderId) && (
                <div className="mb-4 space-y-3">
                  <PhonePePayButton orderId={orderId} amount={order.advance_amount} enabled={phonepeOn} />
                  {!phonepeOn && <SuccessRazorpay orderId={orderId} amount={order.advance_amount} />}
                </div>
              )}
              <PaymentQrCard
                amount={order?.advance_amount ?? (Number(amount) || QUICK_ORDER_ADVANCE_AMOUNT)}
                orderNumber={order?.order_number}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4">
            <Link
              href={`/account/orders/${orderId}`}
              className="inline-flex items-center justify-center gap-2 rounded-full border-2 border-brown text-brown font-semibold px-6 py-3 hover:bg-brown hover:text-cream-light transition-colors"
            >
              <FiPackage /> Track Order
            </Link>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#25D366] text-white font-semibold px-6 py-3 hover:opacity-90 transition-opacity"
            >
              <FaWhatsapp /> WhatsApp Bakery
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Button href="/menu" variant="ghost">
              Continue Shopping
            </Button>
            <Button href="/" variant="ghost">
              Back to Home
            </Button>
          </div>

          <p className="text-xs text-ink/40 pt-1">
            <a href={`tel:+91${business.phones[0]}`} className="inline-flex items-center gap-1 hover:text-rose">
              <FiPhone size={12} /> Need help? Call us
            </a>
          </p>
        </div>
      </section>
    </>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex justify-between gap-4">
      <span className="text-ink/50 shrink-0">{label}</span>
      <span className="font-semibold text-ink text-right">{value}</span>
    </p>
  );
}
