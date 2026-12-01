"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { FiSearch, FiX } from "react-icons/fi";
import type { PremiumCakeItem } from "@/lib/data/premium";
import ProductCard from "@/components/ui/ProductCard";
import SectionReveal from "@/components/ui/SectionReveal";
import {
  menuCategories,
  getActiveBrowseTags,
  searchProducts,
  type MenuCategoryId,
  type Product,
} from "@/data/products";

type SortOption = "popular" | "newest" | "price-low" | "price-high" | "best-selling";

const SORT_OPTIONS: { id: SortOption; label: string }[] = [
  { id: "popular", label: "Popular" },
  { id: "newest", label: "Newest" },
  { id: "best-selling", label: "Best Selling" },
  { id: "price-low", label: "Price: Low to High" },
  { id: "price-high", label: "Price: High to Low" },
];

// Menu order requested by the owner: all cakes first, then pizza, then
// samosa, then everything else. Premium cakes sit right after the cakes.
function menuRank(p: Product): number {
  if (p.category === "regular-cakes" || p.category === "customized-cakes" || p.type === "cake" || /cakes?\b/i.test(p.name)) {
    return 0;
  }
  if (p.category === "pizza") return 2;
  if (/samosa/i.test(p.slug) || /samosa/i.test(p.name)) return 3;
  return 4;
}
const PREMIUM_RANK = 1;

type Entry = { kind: "product"; product: Product; rank: number } | { kind: "premium"; cake: PremiumCakeItem; rank: number };

function startingPrice(product: Product): number {
  const priced = product.weightOptions?.filter((w) => w.price != null) ?? [];
  return priced[0]?.price ?? product.price;
}

export default function MenuBrowser({
  products,
  premiumCakes = [],
  initialTag = null,
}: {
  products: Product[];
  premiumCakes?: PremiumCakeItem[];
  initialTag?: string | null;
}) {
  const [active, setActive] = useState<MenuCategoryId | "premium">("all");
  const [tag, setTag] = useState<string | null>(initialTag);
  const [query, setQuery] = useState("");
  const [weight, setWeight] = useState<string>("any");
  const [availableToday, setAvailableToday] = useState(false);
  const [sort, setSort] = useState<SortOption>("popular");

  const activeTags = useMemo(() => getActiveBrowseTags(products), [products]);
  const weightLabels = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      for (const w of p.weightOptions ?? []) {
        if (w.price != null) set.add(w.label);
      }
    }
    return Array.from(set);
  }, [products]);

  const items = useMemo((): Entry[] => {
    let result = active === "all" ? products : active === "premium" ? [] : products.filter((p) => p.category === active);
    if (tag) result = result.filter((p) => p.tags?.includes(tag));
    if (query.trim()) result = searchProducts(result, query);
    if (weight !== "any") {
      result = result.filter((p) => p.weightOptions?.some((w) => w.label === weight && w.price != null));
    }
    if (availableToday) result = result.filter((p) => p.available !== false);

    const sorted = [...result];
    switch (sort) {
      case "price-low":
        sorted.sort((a, b) => startingPrice(a) - startingPrice(b));
        break;
      case "price-high":
        sorted.sort((a, b) => startingPrice(b) - startingPrice(a));
        break;
      case "best-selling":
        sorted.sort(
          (a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0) || (b.avgRating ?? 0) - (a.avgRating ?? 0)
        );
        break;
      case "newest":
        sorted.reverse();
        break;
      case "popular":
      default:
        sorted.sort(
          (a, b) => menuRank(a) - menuRank(b) || Number(Boolean(b.featured)) - Number(Boolean(a.featured))
        );
    }
    const entries: Entry[] = sorted.map((product) => ({ kind: "product", product, rank: menuRank(product) }));

    // Premium cakes: shown with cakes (and on their own tab), never orderable while unavailable.
    const showPremium =
      (active === "all" || active === "premium") && !tag && weight === "any" && !availableToday;
    if (showPremium) {
      const q = query.trim().toLowerCase();
      const premium = premiumCakes
        .filter((c) => !q || c.name.toLowerCase().includes(q) || "premium cake".includes(q))
        .map((cake) => ({ kind: "premium" as const, cake, rank: PREMIUM_RANK }));
      if (sort === "popular") {
        const at = entries.findIndex((e) => e.rank > PREMIUM_RANK);
        entries.splice(at === -1 ? entries.length : at, 0, ...premium);
      } else {
        entries.push(...premium);
      }
    }
    return entries;
  }, [products, premiumCakes, active, tag, query, weight, availableToday, sort]);

  function resetFilters() {
    setActive("all");
    setTag(null);
    setQuery("");
    setWeight("any");
    setAvailableToday(false);
  }

  return (
    <section className="bg-cream-light py-16 md:py-20">
      <div className="container-px">
        <div className="max-w-xl mx-auto mb-8 relative">
          <FiSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-brown/40" size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search cakes, pizza, patties…"
            className="w-full rounded-full border-2 border-brown/15 bg-cream pl-11 pr-10 py-3 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:border-rose transition-colors"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-4 top-1/2 -translate-y-1/2 text-brown/40 hover:text-rose transition-colors"
            >
              <FiX size={16} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-3 mb-4">
          {[
            ...menuCategories.slice(0, 3),
            ...(premiumCakes.length ? [{ id: "premium" as const, label: "Premium Cakes" }] : []),
            ...menuCategories.slice(3),
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActive(cat.id)}
              className={`px-5 py-2.5 rounded-full text-sm font-semibold border-2 transition-colors ${
                active === cat.id
                  ? "bg-brown text-cream-light border-brown"
                  : "bg-transparent text-brown border-brown/25 hover:border-rose hover:text-rose"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {activeTags.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2 mb-8">
            {activeTags.map((t) => (
              <button
                key={t.id}
                onClick={() => setTag(tag === t.id ? null : t.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  tag === t.id
                    ? "bg-rose text-white border-rose"
                    : "bg-cream text-brown/70 border-brown/15 hover:border-rose hover:text-rose"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 mb-14 text-sm">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortOption)}
            className="rounded-full border-2 border-brown/15 bg-cream px-4 py-2 text-brown font-semibold focus:outline-none focus:border-rose"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                Sort: {o.label}
              </option>
            ))}
          </select>

          {weightLabels.length > 0 && (
            <select
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className="rounded-full border-2 border-brown/15 bg-cream px-4 py-2 text-brown font-semibold focus:outline-none focus:border-rose"
            >
              <option value="any">Any Weight</option>
              {weightLabels.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          )}

          <label className="flex items-center gap-2 rounded-full border-2 border-brown/15 bg-cream px-4 py-2 text-brown font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={availableToday}
              onChange={(e) => setAvailableToday(e.target.checked)}
              className="accent-rose"
            />
            Available Today
          </label>
        </div>

        {items.length === 0 ? (
          <div className="text-center space-y-3">
            <p className="text-ink/60">No products match your search/filters.</p>
            <button onClick={resetFilters} className="text-rose font-semibold hover:text-brown">
              Clear filters →
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((entry, i) => (
              <SectionReveal
                key={entry.kind === "product" ? entry.product.id : `premium-${entry.cake.slug}`}
                delay={(i % 3) * 0.08}
                y={24}
              >
                {entry.kind === "product" ? <ProductCard product={entry.product} /> : <PremiumMenuCard cake={entry.cake} />}
              </SectionReveal>
            ))}
          </div>
        )}

        <p className="text-center text-xs text-ink/50 mt-14">
          Prices for regular cakes shown as 500g / 1000g. Customized cake pricing
          depends on design — confirm final pricing at checkout or on WhatsApp.
        </p>
      </div>
    </section>
  );
}

function PremiumMenuCard({ cake }: { cake: PremiumCakeItem }) {
  return (
    <Link
      href="/premium-cakes"
      className="group block rounded-3xl bg-cream overflow-hidden ring-1 ring-gold/25 hover:ring-gold transition-shadow"
    >
      <div className="relative aspect-[4/3] bg-cream-light">
        {cake.images[0] && (
          <Image
            src={cake.images[0]}
            alt={cake.name}
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className={`object-cover ${cake.isAvailable ? "" : "grayscale-[35%]"}`}
          />
        )}
        <span className="absolute top-3 left-3 rounded-full bg-gold text-espresso text-[11px] font-bold tracking-wide px-3 py-1">
          Premium
        </span>
      </div>
      <div className="p-5">
        <h3 className="font-heading text-xl text-brown">{cake.name}</h3>
        {cake.isAvailable ? (
          <p className="text-sm text-rose font-semibold mt-1">Available — see details</p>
        ) : (
          <p className="mt-2 inline-block rounded-full bg-ink/10 text-ink/60 text-xs font-semibold px-3 py-1">
            Currently Unavailable
          </p>
        )}
      </div>
    </Link>
  );
}
