import { supabase } from './supabase';

export type WeightOption = { label: string; price: number };
export type Product = {
  id: string;
  slug: string;
  sku: string | null;
  name: string;
  description: string;
  categorySlug: string;
  categoryName: string;
  isCake: boolean;
  price: number;
  weights: WeightOption[];
  flavours: string[];
  note: string | null;
  isActive: boolean;
  isFeatured: boolean;
  image: string | null;
};

export const CATEGORIES = [
  { slug: 'all', name: 'All' },
  { slug: 'regular-cakes', name: 'Cakes' },
  { slug: 'customized-cakes', name: 'Customized' },
  { slug: 'pizza', name: 'Pizza' },
  { slug: 'snacks', name: 'Samosa & Patties' },
];

const SELECT = `
  id, slug, sku, name, description, price_500, base_price, note, is_active, is_featured,
  categories ( slug, name ),
  product_images ( url, sort_order ),
  product_flavours ( name ),
  product_weight_options ( label, price )
`;

type Row = {
  id: string;
  slug: string;
  sku: string | null;
  name: string;
  description: string | null;
  price_500: number | null;
  base_price: number | null;
  note: string | null;
  is_active: boolean;
  is_featured: boolean | null;
  categories: { slug: string; name: string } | { slug: string; name: string }[] | null;
  product_images: { url: string; sort_order: number }[] | null;
  product_flavours: { name: string }[] | null;
  product_weight_options: { label: string; price: number }[] | null;
};

function mapRow(r: Row): Product {
  const cat = Array.isArray(r.categories) ? r.categories[0] : r.categories;
  const weights = (r.product_weight_options ?? [])
    .map((w) => ({ label: w.label, price: Number(w.price) }))
    .sort((a, b) => a.price - b.price);
  const image = (r.product_images ?? []).slice().sort((a, b) => a.sort_order - b.sort_order)[0]?.url ?? null;
  const categorySlug = cat?.slug ?? 'regular-cakes';
  return {
    id: r.id,
    slug: r.slug,
    sku: r.sku,
    name: r.name,
    description: r.description ?? '',
    categorySlug,
    categoryName: cat?.name ?? '',
    isCake: categorySlug === 'regular-cakes' || categorySlug === 'customized-cakes',
    price: Number(weights[0]?.price ?? r.price_500 ?? r.base_price ?? 0),
    weights,
    flavours: (r.product_flavours ?? []).map((f) => f.name),
    note: r.note,
    isActive: r.is_active,
    isFeatured: r.is_featured === true,
    image,
  };
}

/** Menu items customers can order (staff also see hidden ones when includeHidden). */
export async function fetchProducts(includeHidden = false): Promise<Product[]> {
  let q = supabase.from('products').select(SELECT).order('name');
  if (!includeHidden) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw error;
  // Same order as the website menu: all cakes, then pizza, then samosa, then everything else.
  return (data as unknown as Row[])
    .map(mapRow)
    .sort((a, b) => menuRank(a) - menuRank(b) || a.name.localeCompare(b.name));
}

export function menuRank(p: Product): number {
  if (p.isCake || /cakes?\b/i.test(p.name)) return 0;
  if (p.categorySlug === 'pizza') return 1;
  if (/samosa/i.test(p.slug) || /samosa/i.test(p.name)) return 2;
  return 3;
}

export async function fetchProduct(id: string): Promise<Product | null> {
  const { data, error } = await supabase.from('products').select(SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? mapRow(data as unknown as Row) : null;
}

export type Coupon = { code: string; discount_type: string; discount_value: number; min_order_amount: number };

/** Active, unexpired coupons the shop is offering (public read). */
export async function fetchCoupons(): Promise<Coupon[]> {
  const { data } = await supabase
    .from('coupons')
    .select('code, discount_type, discount_value, min_order_amount, expires_at, max_uses, used_count')
    .eq('active', true)
    .order('created_at', { ascending: false })
    .limit(10);
  const now = Date.now();
  return ((data ?? []) as (Coupon & { expires_at: string | null; max_uses: number | null; used_count: number })[])
    .filter((c) => (!c.expires_at || new Date(c.expires_at).getTime() > now) && (c.max_uses == null || c.used_count < c.max_uses))
    .map(({ code, discount_type, discount_value, min_order_amount }) => ({
      code,
      discount_type,
      discount_value: Number(discount_value),
      min_order_amount: Number(min_order_amount),
    }));
}

export function couponLabel(c: Coupon) {
  return c.discount_type === 'percent' ? `${c.discount_value}% OFF` : `₹${c.discount_value} OFF`;
}
