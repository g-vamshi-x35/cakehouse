"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { cleanText } from "@/lib/security/validate";

/** A logged-in customer cancels their own order (only before baking starts — checked in the database). */
export async function cancelMyOrderAction(orderId: string, reason: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_my_order", {
    p_order_id: orderId,
    p_reason: cleanText(reason, 300) || undefined,
  });
  if (error) return { error: error.message || "Could not cancel the order. Please call the shop." };
  revalidatePath(`/account/orders/${orderId}`);
  revalidatePath("/account/orders");
  return {};
}
