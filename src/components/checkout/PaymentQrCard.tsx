"use client";

import { useState } from "react";
import Image from "next/image";
import { FiCopy, FiDownload, FiSmartphone } from "react-icons/fi";
import { SiGooglepay, SiPhonepe } from "react-icons/si";
import { UPI_ID, UPI_PAY_LINK, UPI_QR_IMAGE } from "@/lib/payments/upi";
import { business } from "@/data/business";

/**
 * The shop's UPI QR (PhonePe merchant QR — works with any UPI app) with
 * step-by-step instructions. Payments are confirmed by staff by hand; nothing
 * here marks an order as paid.
 */
export default function PaymentQrCard({ amount, orderNumber }: { amount: number; orderNumber?: string }) {
  const [copied, setCopied] = useState(false);

  async function copyUpi() {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-2xl border-2 border-brown/15 bg-white p-4 sm:p-5 text-center space-y-4">
      <p className="text-sm text-ink/70">
        Pay <span className="text-2xl font-bold text-brown align-middle">₹{amount}</span> advance
        {orderNumber ? (
          <>
            {" "}
            for order <span className="font-semibold">#{orderNumber}</span>
          </>
        ) : null}
      </p>

      <div className="relative mx-auto w-56 sm:w-64 aspect-[3/4] rounded-xl overflow-hidden ring-1 ring-brown/10">
        <Image src={UPI_QR_IMAGE} alt={`${business.name} UPI QR code`} fill sizes="256px" className="object-contain bg-white" />
      </div>

      {/* On a phone the customer can't scan their own screen: open the UPI app directly. */}
      <a
        href={UPI_PAY_LINK}
        className="flex sm:hidden items-center justify-center gap-2 rounded-full bg-[#5f259f] text-white font-semibold py-3 px-5"
      >
        <FiSmartphone /> Open UPI app to pay
      </a>

      <div className="flex items-center justify-center gap-3 text-xs">
        <button
          type="button"
          onClick={copyUpi}
          className="inline-flex items-center gap-1.5 rounded-full border border-brown/20 px-3 py-1.5 font-semibold text-brown hover:border-rose hover:text-rose"
        >
          <FiCopy /> {copied ? "Copied!" : `UPI ID: ${UPI_ID}`}
        </button>
        <a
          href={UPI_QR_IMAGE}
          download="cake-house-upi-qr.jpg"
          className="inline-flex items-center gap-1.5 rounded-full border border-brown/20 px-3 py-1.5 font-semibold text-brown hover:border-rose hover:text-rose"
        >
          <FiDownload /> Save QR
        </a>
      </div>

      <div className="text-left grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-[#5f259f]/5 p-3">
          <p className="flex items-center gap-2 font-semibold text-[#5f259f] text-sm mb-1.5">
            <SiPhonepe size={18} /> PhonePe
          </p>
          <ol className="list-decimal pl-4 text-xs text-ink/70 space-y-0.5">
            <li>Open PhonePe → tap <b>Scan &amp; Pay</b></li>
            <li>Scan this QR (or pick the saved QR from gallery)</li>
            <li>Enter <b>₹{amount}</b> and pay</li>
          </ol>
        </div>
        <div className="rounded-xl bg-[#1a73e8]/5 p-3">
          <p className="flex items-center gap-2 font-semibold text-[#1a73e8] text-sm mb-1.5">
            <SiGooglepay size={22} /> Google Pay
          </p>
          <ol className="list-decimal pl-4 text-xs text-ink/70 space-y-0.5">
            <li>Open GPay → tap <b>Scan any QR</b></li>
            <li>Scan this QR (or upload the saved QR)</li>
            <li>Enter <b>₹{amount}</b> and pay</li>
          </ol>
        </div>
      </div>

      <p className="text-xs text-ink/55">
        After paying, our team checks the payment and confirms your order. Keep your UPI screenshot — you can send it to
        us on WhatsApp{orderNumber ? ` with order #${orderNumber}` : ""}.
      </p>
    </div>
  );
}
