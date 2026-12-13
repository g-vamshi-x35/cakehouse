"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiXCircle } from "react-icons/fi";
import { cancelMyOrderAction } from "@/lib/actions/cancelOrder";

const REASONS = ["Ordered by mistake", "Change of plans", "Want to change the order", "Delivery time doesn't suit me", "Other"];

/** Lets a customer cancel an order that hasn't started baking yet. */
export default function CancelOrderButton({ orderId, paid }: { orderId: string; paid: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [other, setOther] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-full border-2 border-red-300 text-red-700 font-semibold px-5 py-2.5 text-sm hover:bg-red-50 transition-colors"
      >
        <FiXCircle /> Cancel order
      </button>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-red-200 bg-red-50/60 p-4 space-y-3">
      <p className="font-semibold text-ink">Cancel this order?</p>
      <label className="block text-sm text-ink/70">
        Reason
        <select
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 w-full rounded-xl border border-brown/20 bg-white px-3 py-2.5 text-sm"
        >
          {REASONS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      {reason === "Other" && (
        <input
          value={other}
          onChange={(e) => setOther(e.target.value.slice(0, 200))}
          placeholder="Tell us why (optional)"
          className="w-full rounded-xl border border-brown/20 bg-white px-3 py-2.5 text-sm"
        />
      )}
      {paid && <p className="text-xs text-ink/60">Your advance will be refunded by the shop.</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError("");
              const res = await cancelMyOrderAction(orderId, reason === "Other" ? other || "Other" : reason);
              if (res.error) setError(res.error);
              else router.refresh();
            })
          }
          className="rounded-full bg-red-600 text-white font-semibold px-5 py-2.5 text-sm hover:bg-red-700 disabled:opacity-60"
        >
          {pending ? "Cancelling…" : "Yes, cancel order"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setOpen(false)}
          className="rounded-full border border-brown/20 text-brown font-semibold px-5 py-2.5 text-sm hover:bg-cream"
        >
          Keep my order
        </button>
      </div>
    </div>
  );
}
