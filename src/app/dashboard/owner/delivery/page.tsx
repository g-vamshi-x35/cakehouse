import { AdminPageHeader } from "@/components/admin/AdminUI";
import DeliveryChargesManager from "@/components/admin/DeliveryChargesManager";
import { createClient } from "@/lib/supabase/server";

export default async function DeliveryChargesPage() {
  const supabase = await createClient();
  const [{ data: locations, error }, { data: settings }] = await Promise.all([
    supabase.from("delivery_locations").select("id, name, aliases, charge, is_active").order("sort_order").order("name"),
    supabase.from("delivery_settings").select("default_charge").eq("id", 1).maybeSingle(),
  ]);

  return (
    <div className="max-w-5xl">
      <AdminPageHeader
        title="Delivery Charges"
        description="Set the delivery charge for each location. Checkout totals on the website and the app update straight away."
      />
      {error ? (
        <p className="rounded-xl bg-red-50 text-red-700 text-sm px-4 py-3">
          Couldn&apos;t load delivery charges ({error.message}). Run migration 0030.
        </p>
      ) : (
        <DeliveryChargesManager
          locations={(locations ?? []).map((l) => ({ ...l, charge: Number(l.charge) }))}
          defaultCharge={Number(settings?.default_charge ?? 10)}
        />
      )}
    </div>
  );
}
