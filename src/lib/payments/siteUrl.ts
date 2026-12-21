import "server-only";

/** Public address of the website, for links PhonePe sends the customer back to. */
export function publicSiteUrl(headers: Headers): string {
  const fromEnv = process.env.SITE_URL?.replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "cakehousekmp.in";
  const proto = headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`;
}
