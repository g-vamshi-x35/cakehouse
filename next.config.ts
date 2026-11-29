import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Must match src/lib/supabase/config.ts (same default).
const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://inmdzbagvradxvqtrjxx.supabase.co").replace(/\/+$/, "");
const supabaseWs = supabaseUrl.replace(/^http/, "ws");

// Content Security Policy: the browser may only load scripts, images,
// frames and connections from the sources listed here. This blocks most
// XSS payloads and stops other sites from framing ours (clickjacking).
const csp = [
  "default-src 'self'",
  // Next.js injects small inline scripts; Razorpay checkout is loaded from its CDN.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseUrl} https://*.razorpay.com`,
  "font-src 'self' data:",
  `media-src 'self' blob: ${supabaseUrl}`,
  `connect-src 'self' ${supabaseUrl} ${supabaseWs} https://api.razorpay.com https://lumberjack.razorpay.com`,
  "frame-src https://www.google.com https://maps.google.com https://api.razorpay.com https://checkout.razorpay.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Location is used for "use my location" at checkout; camera/mic are never needed.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(self \"https://checkout.razorpay.com\"), geolocation=(self), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig: NextConfig = {
  // Don't advertise the framework/version in an "X-Powered-By" header.
  poweredByHeader: false,
  // Never ship readable source maps to browsers in production.
  productionBrowserSourceMaps: false,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "inmdzbagvradxvqtrjxx.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Dashboards and account pages hold private data: never cache them.
      {
        source: "/(dashboard|account|staff)/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      // API routes are same-origin only; no CORS headers are sent, so other
      // websites' scripts can't read their responses.
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
