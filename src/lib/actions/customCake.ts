"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { allow, RATE_LIMIT_MESSAGE } from "@/lib/security/rateLimit";
import { cleanText, isHm, isOwnUploadUrl, isValidPhone, isYmd } from "@/lib/security/validate";

export type CustomCakeActionState = { error?: string; success?: boolean } | null;

export async function submitCustomCakeRequestAction(
  _prevState: CustomCakeActionState,
  formData: FormData
): Promise<CustomCakeActionState> {
  if (!isSupabaseConfigured()) {
    return {
      error: "Custom cake requests aren't connected yet — please message us directly on WhatsApp for now.",
    };
  }

  const customerName = cleanText(formData.get("customerName"), 80);
  const customerPhone = cleanText(formData.get("customerPhone"), 20);
  const shape = cleanText(formData.get("shape"), 40);
  const size = cleanText(formData.get("size"), 40);
  const layersNum = Math.floor(Number(formData.get("layers")));
  const layers = layersNum >= 1 && layersNum <= 10 ? layersNum : null;
  const flavour = cleanText(formData.get("flavour"), 60);
  const creamType = cleanText(formData.get("creamType"), 60);
  const theme = cleanText(formData.get("theme"), 120);
  const inspirationImageUrl = cleanText(formData.get("inspirationImageUrl"), 500);
  const instructions = cleanText(formData.get("instructions"), 1000);
  const eventDate = cleanText(formData.get("eventDate"), 10);
  const eventTime = cleanText(formData.get("eventTime"), 8);

  if (!customerName || !customerPhone) {
    return { error: "Please share your name and phone number." };
  }
  if (!isValidPhone(customerPhone)) return { error: "Please enter a valid 10-digit phone number." };
  if (inspirationImageUrl && !isOwnUploadUrl(inspirationImageUrl)) {
    return { error: "Please upload the photo again." };
  }
  if (eventDate && !isYmd(eventDate)) return { error: "Please choose a valid date." };
  if (!(await allow("customCake"))) return { error: RATE_LIMIT_MESSAGE };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase.from("custom_cake_requests").insert({
    customer_id: user?.id ?? null,
    customer_name: customerName,
    customer_phone: customerPhone,
    shape: shape || null,
    size: size || null,
    layers,
    flavour: flavour || null,
    cream_type: creamType || null,
    theme: theme || null,
    inspiration_image_url: inspirationImageUrl || null,
    instructions: instructions || null,
    event_date: eventDate || null,
    event_time: isHm(eventTime) ? eventTime : null,
  });

  if (error) {
    console.error("custom cake request failed:", error.message);
    return { error: /^Too many/.test(error.message) ? error.message : "Could not send your request. Please try again or WhatsApp us." };
  }
  return { success: true };
}
