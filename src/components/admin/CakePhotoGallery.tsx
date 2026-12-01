"use client";

import { useEffect, useState } from "react";
import { FiChevronLeft, FiChevronRight, FiImage, FiX } from "react-icons/fi";

/** Customer reference photos: thumbnails, tap for full size, clear note for a photo that didn't upload. */
export default function CakePhotoGallery({ photos, phone }: { photos: (string | null)[]; phone: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const good = photos.map((url, i) => (url && !broken[i] ? i : -1)).filter((i) => i >= 0);

  useEffect(() => {
    if (open == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((o) => (o == null ? o : good[(good.indexOf(o) + 1) % good.length]));
      if (e.key === "ArrowLeft") setOpen((o) => (o == null ? o : good[(good.indexOf(o) - 1 + good.length) % good.length]));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, good]);

  if (photos.length === 0) return null;
  const digits = phone.replace(/\D/g, "");
  const wa = `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
  const step = (dir: 1 | -1) =>
    setOpen((o) => (o == null || good.length === 0 ? o : good[(good.indexOf(o) + dir + good.length) % good.length]));

  return (
    <div className="w-full md:w-40 shrink-0">
      <div className={`grid gap-2 ${photos.length > 1 ? "grid-cols-3 md:grid-cols-2" : "grid-cols-1"}`}>
        {photos.map((url, i) =>
          url && !broken[i] ? (
            <button
              key={i}
              type="button"
              onClick={() => setOpen(i)}
              className="relative aspect-square rounded-xl overflow-hidden bg-cream-light ring-1 ring-brown/10 hover:ring-rose"
              aria-label={`Open reference photo ${i + 1}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- signed private URLs; onError detects bad uploads */}
              <img
                src={url}
                alt={`Reference photo ${i + 1}`}
                className="w-full h-full object-cover"
                onError={() => setBroken((b) => ({ ...b, [i]: true }))}
                ref={(el) => {
                  if (el && el.complete && el.naturalWidth === 0) setBroken((b) => (b[i] ? b : { ...b, [i]: true }));
                }}
              />
            </button>
          ) : (
            <div
              key={i}
              className="aspect-square rounded-xl bg-cream-light flex flex-col items-center justify-center gap-1 p-2 text-center"
            >
              <FiImage className="text-brown/30" size={18} />
              <p className="text-[10px] leading-tight text-ink/50">Photo didn&apos;t upload</p>
              <a href={wa} target="_blank" rel="noopener noreferrer" className="text-[10px] font-semibold text-rose">
                Ask on WhatsApp
              </a>
            </div>
          )
        )}
      </div>
      <p className="text-[11px] text-ink/45 mt-1">
        {photos.length} photo{photos.length === 1 ? "" : "s"} · tap to enlarge
      </p>

      {open != null && photos[open] && (
        <div
          className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reference photo"
          onClick={() => setOpen(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- full-size private photo */}
          <img
            src={photos[open]!}
            alt="Reference photo, full size"
            className="max-h-full max-w-full object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
          <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white">
            <FiX size={22} />
          </button>
          {good.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous photo"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/15 text-white"
              >
                <FiChevronLeft size={22} />
              </button>
              <button
                type="button"
                aria-label="Next photo"
                onClick={(e) => {
                  e.stopPropagation();
                  step(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/15 text-white"
              >
                <FiChevronRight size={22} />
              </button>
            </>
          )}
          <a
            href={photos[open]!}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-white/15 text-white text-sm px-4 py-2"
          >
            Open original
          </a>
        </div>
      )}
    </div>
  );
}
