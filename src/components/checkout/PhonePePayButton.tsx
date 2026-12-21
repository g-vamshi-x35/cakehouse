"use client";

import { useEffect, useState } from "react";
import { FiSmartphone } from "react-icons/fi";

/**
 * Pay the order's advance online through PhonePe's payment page (any UPI app,
 * cards, netbanking). The amount comes from the server, and the order is only
 * confirmed after the server checks the payment with PhonePe.
 * Renders nothing until the shop has switched PhonePe on.
 */
export default function PhonePePayButton({ orderId, amount, enabled }: { orderId: string; amount: number; enabled?: boolean }) {
  const [on, setOn] = useState<boolean>(enabled ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (enabled !== undefined) return;
    fetch("/api/payments/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => setOn(Boolean(c?.phonepe)))
      .catch(() => setOn(false));
  }, [enabled]);

  if (!on) return null;

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/payments/phonepe/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.redirectUrl) {
        setError(data.error ?? "Could not start payment. Please try again or pay by UPI QR below.");
        setBusy(false);
        return;
      }
      window.location.assign(data.redirectUrl);
    } catch {
      setBusy(false);
      setError("Could not open PhonePe. Please check your internet and try again.");
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={pay}
        disabled={busy}
        className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#5f259f] text-white font-semibold py-3.5 hover:opacity-90 transition-opacity disabled:opacity-60"
      >
        <FiSmartphone /> {busy ? "Opening PhonePe…" : `Pay ₹${amount} online`}
      </button>
      {error && <p className="text-xs text-red-600 text-center">{error}</p>}
      <p className="text-xs text-ink/50 text-center">PhonePe, Google Pay, any UPI app or card · confirmed instantly</p>
    </div>
  );
}
