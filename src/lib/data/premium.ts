import { unstable_cache } from "next/cache";
import { CATALOG_REVALIDATE, CATALOG_TAG, createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { PREMIUM_CAKES } from "@/data/premium";

export type PremiumCakeItem = {
  id: string | null;
  slug: string;
  name: string;
  images: string[];
  price: number | null;
  priceLabel: string | null;
  /** false = shown as "Currently Unavailable" and can't be ordered. */
  isAvailable: boolean;
};

type Row = {
  id: string;
  slug: string;
  name: string;
  images: string[] | null;
  price: number | string | null;
  price_label: string | null;
  is_available: boolean | null;
  sort_order: number;
};

/**
 * Premium Cakes for the public page. Prices come only from the database
 * (set by the owner); if the database can't be reached, the photo list from
 * src/data/premium.ts is shown with "Price on request".
 */
async function getPremiumCakesUncached(): Promise<PremiumCakeItem[]> {
  const fallback = PREMIUM_CAKES.map((c) => ({ ...c, id: null, price: null, priceLabel: null, isAvailable: false }));
  if (!isSupabaseConfigured()) return fallback;

  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("premium_cakes")
    .select("id, slug, name, images, price, price_label, is_available, sort_order")
    .eq("is_active", true)
    .order("sort_order");

  if (error || !data || data.length === 0) return fallback;
  return (data as unknown as Row[]).map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    images: r.images?.length ? r.images : (PREMIUM_CAKES.find((c) => c.slug === r.slug)?.images ?? []),
    price: r.price == null ? null : Number(r.price),
    priceLabel: r.price_label,
    isAvailable: r.is_available === true,
  }));
}

export const getPremiumCakes = unstable_cache(getPremiumCakesUncached, ["premium.ts:getPremiumCakes"], {
  revalidate: CATALOG_REVALIDATE,
  tags: [CATALOG_TAG],
});
