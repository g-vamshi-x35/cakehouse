"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const CHECK_EVERY_MS = 4000;
const GIVE_UP_AFTER = 20; // ~80 seconds

/**
 * Shown after PhonePe sends the customer back while the payment is still
 * processing. Keeps asking our server (which asks PhonePe) and refreshes the
 * page as soon as the payment is confirmed.
 */
export default function PhonePeReturnCheck({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "failed" | "slow">("checking");

  useEffect(() => {
    let tries = 0;
    let stopped = false;
    async function check() {
      tries += 1;
      const r = await fetch("/api/payments/phonepe/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      })
        .then((x) => x.json())
        .catch(() => ({ state: "pending" }));
      if (stopped) return;
      if (r.state === "paid") return router.refresh();
      if (r.state === "failed") return setState("failed");
      if (tries >= GIVE_UP_AFTER) return setState("slow");
      setTimeout(check, CHECK_EVERY_MS);
    }
    check();
    return () => {
      stopped = true;
    };
  }, [orderId, router]);

  const text =
    state === "failed"
      ? "The payment didn't go through and no money was taken. You can try again below or pay by UPI QR."
      : state === "slow"
        ? "Your bank is taking longer than usual. If money was taken, we'll confirm your order automatically — please don't pay twice."
        : "Checking your PhonePe payment…";
  return (
    <p
      role="status"
      className={`text-sm rounded-xl px-4 py-3 ${state === "failed" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}
    >
      {text}
    </p>
  );
}
