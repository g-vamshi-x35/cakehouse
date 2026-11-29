"use client";

import { useState } from "react";
import { FiImage } from "react-icons/fi";

/** Customer's inspiration photo; shows a clear note instead of a broken image if the file is bad. */
export default function InspirationPhoto({ url, phone }: { url: string; phone: string }) {
  const [broken, setBroken] = useState(false);

  if (broken) {
    const digits = phone.replace(/\D/g, "");
    const wa = `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
    return (
      <div className="w-full md:w-32 aspect-square rounded-xl bg-cream-light shrink-0 flex flex-col items-center justify-center gap-1 p-2 text-center">
        <FiImage className="text-brown/30" size={20} />
        <p className="text-[11px] leading-tight text-ink/50">Photo didn&apos;t upload properly</p>
        <a href={wa} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-rose hover:text-brown">
          Ask on WhatsApp
        </a>
      </div>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="relative block w-full md:w-32 aspect-square rounded-xl overflow-hidden bg-cream-light shrink-0"
      title="Open full photo"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- plain img so a bad upload can be detected with onError */}
      <img
        src={url}
        alt="Inspiration"
        className="w-full h-full object-cover"
        onError={() => setBroken(true)}
        // The photo may fail before React attaches onError, so check it on mount too.
        ref={(el) => {
          if (el && el.complete && el.naturalWidth === 0) setBroken(true);
        }}
      />
    </a>
  );
}
