"use server";

import { createClient } from "@/lib/supabase/server";
import { getProductById } from "@/lib/data/products";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { reverseGeocode, distanceFromShopKm } from "@/lib/delivery/geocode";
import { allow, RATE_LIMIT_MESSAGE } from "@/lib/security/rateLimit";
import { cleanText, isHm, isValidName, isValidPhone, isYmd, normalizePhone } from "@/lib/security/validate";

export type QuickOrderInput = {
  productId: string;
  productName: string;
  weightLabel?: string;
  flavour?: string;
  customMessage?: string;
  qty: number;
  unitPrice: number;
  customerName: string;
  phone: string;
  address: string;
  deliveryInstructions?: string;
  eventDate?: string;
  eventTime?: string;
  paymentMethod: "qr_manual" | "pay_later";
  couponCode?: string;
  deliveryCharge?: number;
  deliveryDistanceKm?: number;
  deliveryLat?: number;
  deliveryLng?: number;
};

export type DeliveryChargeResult =
  | { ok: true; charge: number; location: string | null; distanceKm: number | null; lat: number | null; lng: number | null }
  | { ok: false };

// A bakery serving this area realistically never delivers 100km+.
const MAX_PLAUSIBLE_DELIVERY_KM = 100;

/**
 * Delivery charge preview for checkout. The charge comes from the owner's
 * Delivery Charges list in the database (get_delivery_quote) — the same
 * function place_quick_order uses, so the preview always matches what is
 * charged, on the website and in the mobile app.
 */
async function quoteFor(address: string): Promise<{ charge: number; location: string | null } | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_delivery_quote", { p_address: address });
  if (error || !data) return null;
  const q = data as { charge: number | string; location: string | null };
  return { charge: Number(q.charge), location: q.location };
}

export async function calculateDeliveryChargeAction(address: string): Promise<DeliveryChargeResult> {
  address = cleanText(address, 300);
  if (!address || !isSupabaseConfigured()) return { ok: false };
  if (!(await allow("geocode"))) return { ok: false };
  const q = await quoteFor(address);
  if (!q) return { ok: false };
  return { ok: true, charge: q.charge, location: q.location, distanceKm: null, lat: null, lng: null };
}

export type DeliveryChargeFromCoordsResult =
  | { ok: true; charge: number; location: string | null; distanceKm: number; lat: number; lng: number; address: string | null }
  | { ok: false };

// "Use My Current Location": turns the phone's GPS position into a readable
// address (prefilled for the kitchen/delivery boy), then prices it the same way.
export async function calculateDeliveryChargeFromCoordsAction(
  lat: number,
  lng: number
): Promise<DeliveryChargeFromCoordsResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isSupabaseConfigured()) return { ok: false };
  if (!(await allow("geocode"))) return { ok: false };

  const distanceKm = distanceFromShopKm(lat, lng);
  if (distanceKm > MAX_PLAUSIBLE_DELIVERY_KM) return { ok: false };

  const address = await reverseGeocode(lat, lng);
  const q = await quoteFor(address ?? "");
  if (!q) return { ok: false };
  return { ok: true, charge: q.charge, location: q.location, distanceKm, lat, lng, address };
}

export type PlaceOrderResult =
  | { ok: true; orderId: string; orderNumber: string; total: number; advanceAmount: number }
  | { ok: false; error: string };

export async function placeQuickOrderAction(rawInput: QuickOrderInput): Promise<PlaceOrderResult> {
  // Never trust the browser: clean and size-limit every text field.
  const input: QuickOrderInput = {
    ...rawInput,
    productId: cleanText(rawInput.productId, 64),
    weightLabel: cleanText(rawInput.weightLabel, 40),
    flavour: cleanText(rawInput.flavour, 60),
    customMessage: cleanText(rawInput.customMessage, 120),
    customerName: cleanText(rawInput.customerName, 80),
    phone: normalizePhone(cleanText(rawInput.phone, 20)),
    address: cleanText(rawInput.address, 300),
    deliveryInstructions: cleanText(rawInput.deliveryInstructions, 500),
    eventDate: cleanText(rawInput.eventDate, 10),
    eventTime: cleanText(rawInput.eventTime, 8),
    couponCode: cleanText(rawInput.couponCode, 30),
  };
  if (!input.customerName || !input.phone || !input.address) {
    return { ok: false, error: "Please fill in your name, phone number and delivery address." };
  }
  if (!isValidName(input.customerName)) return { ok: false, error: "Please enter your name using letters only." };
  if (!isValidPhone(input.phone)) return { ok: false, error: "Please enter a valid 10-digit mobile number." };
  if (input.eventDate && !isYmd(input.eventDate)) return { ok: false, error: "Please choose a valid delivery date." };
  if (input.eventTime && !isHm(input.eventTime)) return { ok: false, error: "Please choose a valid delivery time." };
  if (!/^[0-9a-f-]{36}$/i.test(input.productId)) return { ok: false, error: "This item is no longer available." };
  for (const n of [input.deliveryLat, input.deliveryLng, input.deliveryDistanceKm, input.deliveryCharge]) {
    if (n != null && !Number.isFinite(n)) return { ok: false, error: "Please check your delivery location." };
  }
  if (!(await allow("order"))) return { ok: false, error: RATE_LIMIT_MESSAGE };

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      error:
        "Online ordering isn't connected yet — please use the WhatsApp order button instead, or check back soon.",
    };
  }

  // Curated availability (e.g. seasonal items switched off) lives in the
  // static catalog, so it's checked here; the price itself is looked up by
  // the database function below and never taken from the browser.
  const product = await getProductById(input.productId);
  if (!product) return { ok: false, error: "This item is no longer available." };
  if (product.available === false) {
    return { ok: false, error: "This item is currently unavailable." };
  }

  // place_quick_order (migration 0025) validates the price, coupon and
  // customer inside the database, so this works with the public key alone —
  // no service-role key needed for ordering.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("place_quick_order", {
    p_product_id: input.productId,
    p_weight_label: input.weightLabel ?? "",
    p_flavour: input.flavour ?? "",
    p_custom_message: input.customMessage ?? "",
    p_qty: Math.floor(Number(input.qty)),
    p_customer_name: input.customerName,
    p_phone: input.phone,
    p_address: input.address,
    p_instructions: input.deliveryInstructions ?? "",
    p_event_date: input.eventDate || null,
    p_event_time: input.eventTime || null,
    p_payment_method: input.paymentMethod === "pay_later" ? "pay_later" : "qr_manual",
    p_coupon_code: input.couponCode ?? "",
    // Ignored by the database: it applies the owner's delivery charges itself.
    p_delivery_charge: 0,
    p_distance_km: input.deliveryDistanceKm ?? null,
    p_lat: input.deliveryLat ?? null,
    p_lng: input.deliveryLng ?? null,
  });

  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) {
    console.error("place_quick_order failed:", error);
    // Our own validation messages (raised by the function) are safe to show.
    const message = error?.message ?? "";
    const friendly = /^(Please|Quantity|This item|Too many)/.test(message) ? message : "Could not create your order. Please try again.";
    return { ok: false, error: friendly };
  }

  return {
    ok: true,
    orderId: row.order_id,
    orderNumber: row.order_number,
    total: Number(row.total),
    advanceAmount: Number(row.advance_amount),
  };
}

export type CouponCheckResult =
  | { ok: true; discount: number; code: string }
  | { ok: false; error: string };

export async function validateCouponAction(code: string, subtotal: number): Promise<CouponCheckResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Coupons aren't available right now." };
  code = cleanText(code, 30);
  if (!code) return { ok: false, error: "Enter a coupon code." };
  if (!Number.isFinite(subtotal) || subtotal < 0) return { ok: false, error: "Invalid order amount." };
  if (!(await allow("coupon"))) return { ok: false, error: RATE_LIMIT_MESSAGE };

  const supabase = await createClient();
  const { data: coupon } = await supabase
    .from("coupons")
    .select("code, discount_type, discount_value, min_order_amount, active, expires_at, max_uses, used_count")
    .eq("code", code.trim().toUpperCase())
    .maybeSingle();

  if (!coupon || !coupon.active) return { ok: false, error: "Invalid coupon code." };
  if (coupon.expires_at && new Date(coupon.expires_at) <= new Date()) {
    return { ok: false, error: "This coupon has expired." };
  }
  if (coupon.max_uses && coupon.used_count >= coupon.max_uses) {
    return { ok: false, error: "This coupon has reached its usage limit." };
  }
  if (subtotal < coupon.min_order_amount) {
    return { ok: false, error: `This coupon needs a minimum order of ₹${coupon.min_order_amount}.` };
  }

  const discount = Math.min(
    subtotal,
    coupon.discount_type === "percent"
      ? Math.round((subtotal * coupon.discount_value) / 100)
      : Number(coupon.discount_value)
  );

  return { ok: true, discount, code: coupon.code };
}
