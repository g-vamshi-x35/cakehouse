"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Opens the home page automatically a moment after the thank-you shows. */
export default function GoHome({ delayMs = 2000 }: { delayMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => router.replace("/"), delayMs);
    return () => clearTimeout(t);
  }, [router, delayMs]);
  return null;
}
