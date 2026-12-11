"use client";

import { useRouter } from "next/navigation";
import RazorpayPayButton from "./RazorpayPayButton";

export default function SuccessRazorpay({ orderId, amount }: { orderId: string; amount: number }) {
  const router = useRouter();
  return (
    <RazorpayPayButton
      orderId={orderId}
      amount={amount}
      onPaid={() => router.replace(`/checkout/success/${orderId}?method=razorpay`)}
    />
  );
}
