import type { Metadata } from "next";
import { Suspense } from "react";
import MenuBrowser from "@/components/sections/MenuBrowser";
import MenuBrowserFromUrl from "@/components/sections/MenuBrowserFromUrl";
import PageHero from "@/components/ui/PageHero";
import { getAllProducts } from "@/lib/data/products";
import { getPremiumCakes } from "@/lib/data/premium";

export const metadata: Metadata = {
  title: "Menu | Cake House",
  description:
    "Browse Cake House's full menu — regular & customized cakes, pizza, samosa and patties. 100% vegetarian, 100% egg-free.",
};

// Built ahead of time and refreshed every minute (and right after the owner
// edits products), so the menu opens instantly.
export const revalidate = 60;

export default async function MenuPage() {
  const [products, premiumCakes] = await Promise.all([getAllProducts(), getPremiumCakes()]);

  return (
    <>
      <PageHero
        eyebrow="Full Menu"
        title="Crafted Fresh, Every Single Day"
        subtitle="From classic flavours to fully customized theme cakes and quick snacks — everything is made fresh in-house."
      />
      <Suspense fallback={<MenuBrowser products={products} premiumCakes={premiumCakes} />}>
        <MenuBrowserFromUrl products={products} premiumCakes={premiumCakes} />
      </Suspense>
    </>
  );
}
