"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { allow, RATE_LIMIT_MESSAGE } from "@/lib/security/rateLimit";
import { cleanText } from "@/lib/security/validate";

export type ReviewActionState = { error?: string; success?: boolean } | null;

export async function submitReviewAction(
  _prevState: ReviewActionState,
  formData: FormData
): Promise<ReviewActionState> {
  if (!isSupabaseConfigured()) {
    return { error: "Reviews aren't connected yet — please check back soon." };
  }

  const productId = cleanText(formData.get("productId"), 64);
  const productSlug = cleanText(formData.get("productSlug"), 120).replace(/[^a-z0-9-]/gi, "");
  const rating = Math.floor(Number(formData.get("rating") || 0));
  const comment = cleanText(formData.get("comment"), 1000);
  const guestName = cleanText(formData.get("guestName"), 80);

  if (!(await allow("review"))) return { error: RATE_LIMIT_MESSAGE };
  if (!productId || !(rating >= 1 && rating <= 5)) {
    return { error: "Please choose a rating between 1 and 5 stars." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !guestName) {
    return { error: "Please enter your name." };
  }

  let isVerified = false;
  if (user) {
    const { count } = await supabase
      .from("order_items")
      .select("id, orders!inner(customer_id, order_status)", { count: "exact", head: true })
      .eq("product_id", productId)
      .eq("orders.customer_id", user.id)
      .eq("orders.order_status", "delivered");
    isVerified = Boolean(count && count > 0);
  }

  const { error } = await supabase.from("reviews").insert({
    product_id: productId,
    customer_id: user?.id ?? null,
    guest_name: user ? null : guestName,
    rating,
    comment: comment || null,
    is_verified: isVerified,
  });

  if (error) {
    console.error("review insert failed:", error.message);
    return { error: "Could not save your review. Please try again." };
  }

  if (productSlug) revalidatePath(`/menu/${productSlug}`);
  return { success: true };
}
