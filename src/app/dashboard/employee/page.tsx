import Link from "next/link";
import { FiPrinter } from "react-icons/fi";
import { AdminPageHeader, StatCard } from "@/components/admin/AdminUI";
import OrderStatusBadge from "@/components/account/OrderStatusBadge";
import { createClient } from "@/lib/supabase/server";
import { startOfTodayIST, todayYmdIST } from "@/lib/orders/time";

export default async function EmployeeTodayPage() {
  const supabase = await createClient();
  // India time — the server runs on UTC.
  const todayStr = todayYmdIST();
  const todayStart = startOfTodayIST();
  const COLS = "id, order_number, customer_name, customer_phone, delivery_address, event_date, event_time, order_status, total";

  const [{ data: todayOrders }, { data: newOrders }, { count: activeCount }] = await Promise.all([
    supabase.from("orders").select(COLS).eq("event_date", todayStr).order("event_time", { ascending: true }),
    supabase
      .from("orders")
      .select(COLS)
      .gte("created_at", todayStart.toISOString())
      .order("created_at", { ascending: false }),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .in("order_status", ["pending", "confirmed", "baking", "ready", "out_for_delivery"]),
  ]);

  return (
    <div>
      <AdminPageHeader
        title="Today's Orders"
        description={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-8">
        <StatCard label="New Orders Today" value={newOrders?.length ?? 0} />
        <StatCard label="Due Today" value={todayOrders?.length ?? 0} />
        <StatCard label="Active Orders" value={activeCount ?? 0} />
      </div>

      <h2 className="font-heading text-xl text-brown mb-3">New orders placed today</h2>
      <div className="space-y-3 mb-10">
        {(newOrders ?? []).map((order) => (
          <Link
            key={order.id}
            href={`/dashboard/employee/orders/${order.id}`}
            className="bg-cream rounded-2xl p-5 flex items-center justify-between flex-wrap gap-3 hover:bg-cream/70 transition-colors"
          >
            <div>
              <p className="font-semibold text-brown">#{order.order_number}</p>
              <p className="text-sm text-ink/70">{order.customer_name} · {order.customer_phone}</p>
              {order.event_date && (
                <p className="text-xs text-rose font-semibold">
                  For {order.event_date}
                  {order.event_time ? ` at ${order.event_time.slice(0, 5)}` : ""}
                </p>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className="font-semibold text-brown">₹{order.total}</span>
              <OrderStatusBadge status={order.order_status} />
            </div>
          </Link>
        ))}
        {(!newOrders || newOrders.length === 0) && (
          <p className="text-sm text-ink/50 bg-cream rounded-2xl p-6 text-center">No new orders yet today.</p>
        )}
      </div>

      <h2 className="font-heading text-xl text-brown mb-3">Due for delivery today</h2>

      <div className="space-y-3">
        {(todayOrders ?? []).map((order) => (
          <div key={order.id} className="bg-cream rounded-2xl p-5 flex items-center justify-between flex-wrap gap-3">
            <div>
              <p className="font-semibold text-brown">#{order.order_number}</p>
              <p className="text-sm text-ink/70">{order.customer_name} · {order.customer_phone}</p>
              <p className="text-xs text-ink/50">{order.delivery_address}</p>
              {order.event_time && <p className="text-xs text-rose font-semibold">Due at {order.event_time}</p>}
            </div>
            <div className="flex items-center gap-3">
              <OrderStatusBadge status={order.order_status} />
              <a
                href={`/api/invoices/${order.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brown/50 hover:text-rose transition-colors"
                aria-label="Print invoice"
              >
                <FiPrinter />
              </a>
              <Link href={`/dashboard/employee/orders/${order.id}`} className="text-rose font-semibold text-sm hover:text-brown">
                Manage →
              </Link>
            </div>
          </div>
        ))}
        {(!todayOrders || todayOrders.length === 0) && (
          <p className="text-sm text-ink/50 bg-cream rounded-2xl p-8 text-center">Nothing due today. 🎉</p>
        )}
      </div>
    </div>
  );
}
