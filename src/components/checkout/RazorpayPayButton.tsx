"use client";

import { useState } from "react";
import { FiCreditCard } from "react-icons/fi";

/** Shown only when the Razorpay key is set at build time. */
export const RAZORPAY_ENABLED = Boolean(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID);

type RazorpayResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayInstance = { open: () => void; on: (event: string, cb: (r: unknown) => void) => void };
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    const s = existing ?? document.createElement("script");
    s.addEventListener("load", () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("load"))));
    s.addEventListener("error", () => reject(new Error("load")));
    if (!existing) {
      s.src = SCRIPT_SRC;
      s.async = true;
      document.body.appendChild(s);
    }
  });
}

/**
 * Pay the order's advance online (UPI, cards, netbanking, wallets) through
 * Razorpay Checkout. The amount comes from the server, and the server checks
 * Razorpay's signature before the order is marked paid.
 */
export default function RazorpayPayButton({
  orderId,
  amount,
  onPaid,
}: {
  orderId: string;
  amount: number;
  onPaid: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!RAZORPAY_ENABLED) return null;

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const [Razorpay, res] = await Promise.all([
        loadCheckout(),
        fetch("/api/payments/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId }),
        }),
      ]);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not start payment. Please try again.");
        setBusy(false);
        return;
      }

      const rzp = new Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        order_id: data.razorpayOrderId,
        name: "Cake House",
        description: data.orderNumber ? `Advance for order #${data.orderNumber}` : "Cake order advance",
        prefill: data.prefill,
        theme: { color: "#c2185b" },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (r: RazorpayResponse) => {
          const v = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId,
              razorpayOrderId: r.razorpay_order_id,
              razorpayPaymentId: r.razorpay_payment_id,
              razorpaySignature: r.razorpay_signature,
            }),
          }).catch(() => null);
          setBusy(false);
          if (v?.ok) onPaid();
          else setError("We received your payment but couldn't confirm it yet. Our team will check it — please don't pay again.");
        },
      });
      rzp.on("payment.failed", () => {
        setBusy(false);
        setError("Payment failed. No money was taken — please try again or pay by UPI QR below.");
      });
      rzp.open();
    } catch {
      setBusy(false);
      setError("Could not open the payment window. Please check your internet and try again.");
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={pay}
        disabled={busy}
        className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-brown text-cream-light font-semibold py-3.5 hover:bg-rose transition-colors disabled:opacity-60"
      >
        <FiCreditCard /> {busy ? "Opening payment…" : `Pay ₹${amount} online (UPI / Card)`}
      </button>
      {error && <p className="text-xs text-red-600 text-center">{error}</p>}
      <p className="text-xs text-ink/50 text-center">Confirmed instantly · or scan the QR below</p>
    </div>
  );
}
