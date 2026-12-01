import { supabase } from './supabase';

// Delivery charges are set by the owner in the website dashboard (Delivery
// Charges) and calculated by the database — the same function the order uses,
// so the app always shows exactly what will be charged.
export async function quoteDelivery(address: string): Promise<{ charge: number; location: string | null } | null> {
  if (!address.trim()) return null;
  const { data, error } = await supabase.rpc('get_delivery_quote', { p_address: address });
  if (error || !data) return null;
  const q = data as { charge: number | string; location: string | null };
  return { charge: Number(q.charge), location: q.location };
}

export const ADVANCE_AMOUNT = 100;

// The shop's PhonePe merchant QR. The link is exactly what the printed QR
// encodes (signed by PhonePe) — don't edit it; the customer types the amount.
export const UPI_ID = 'Q003348342@ybl';
export const UPI_PAY_LINK =
  'upi://pay?mode=02&pa=Q003348342@ybl&purpose=00&mc=0000&pn=PhonePeMerchant&orgid=180001&sign=MEYCIQDYiCVwX0fDGuWLzM63162yV5aRZC6J5K6pQ2Vk3XwJdgIhAPAZ/bW9S0zbcW6gtHzpmlUXNSO0x1J2tuCwMkDKx0Jv';
