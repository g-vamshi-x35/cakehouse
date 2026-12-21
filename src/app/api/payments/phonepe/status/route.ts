import { NextResponse } from "next/server";
import { clientIpFrom, hit, RATE_LIMIT_MESSAGE } from "@/lib/security/rateLimit";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { isPhonePeConfigured, syncPhonePePayment } from "@/lib/payments/phonepe";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "POST, OPTIONS" } });
}

/**
 * Re-checks an order's recent PhonePe attempts with PhonePe and confirms the
 * order if one was paid. Safe to call any time: it only ever marks an order
 * paid when PhonePe itself says so.
 */
export async function POST(request: Request) {
  if (!hit(`pp-status:${clientIpFrom(request.headers)}`, 60, 10 * 60_000)) {
    return NextResponse.json({ error: RATE_LIMIT_MESSAGE }, { status: 429, headers: CORS });
  }
  if (!isPhonePeConfigured() || !isAdminClientConfigured()) {
    return NextResponse.json({ state: "off" }, { headers: CORS });
  }
  const { orderId } = await request.json().catch(() => ({}));
  if (!orderId || typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId)) {
    return NextResponse.json({ error: "Invalid order." }, { status: 400, headers: CORS });
  }

  const supabase = createAdminClient();
  const { data: attempts } = await supabase
    .from("payments")
    .select("gateway_order_id, status")
    .eq("order_id", orderId)
    .eq("method", "phonepe")
    .not("gateway_order_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(3);
  if (!attempts?.length) return NextResponse.json({ state: "none" }, { headers: CORS });
  if (attempts.some((a) => a.status === "paid")) return NextResponse.json({ state: "paid" }, { headers: CORS });

  let state: string = "failed";
  for (const a of attempts) {
    if (a.status === "failed") continue;
    try {
      const r = await syncPhonePePayment(supabase, a.gateway_order_id!);
      if (r.state === "paid") return NextResponse.json({ state: "paid" }, { headers: CORS });
      if (r.state === "pending" || r.state === "unknown") state = "pending";
    } catch (err) {
      console.error("PhonePe status check failed:", err);
      state = "pending";
    }
  }
  return NextResponse.json({ state }, { headers: CORS });
}
