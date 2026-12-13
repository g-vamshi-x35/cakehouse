import { AdminPageHeader } from "@/components/admin/AdminUI";
import PhoneAlertsPanel from "@/components/admin/PhoneAlertsPanel";
import WhatsAppPanel from "@/components/admin/WhatsAppPanel";
import { createClient } from "@/lib/supabase/server";

export default async function PhoneAlertsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shop_alert_settings")
    .select("ntfy_topic, enabled, site_url, n8n_webhook_url, n8n_secret, whatsapp_enabled")
    .eq("id", 1)
    .maybeSingle();

  return (
    <div className="max-w-3xl">
      <AdminPageHeader
        title="Phone Alerts & WhatsApp"
        description="Ring your phone and the shop tablet for every new order — even when the website is closed."
      />
      {data ? (
        <div className="space-y-6">
          <PhoneAlertsPanel topic={data.ntfy_topic} enabled={data.enabled} siteUrl={data.site_url} />
          <WhatsAppPanel
            webhookUrl={data.n8n_webhook_url ?? ""}
            secret={data.n8n_secret ?? ""}
            enabled={data.whatsapp_enabled ?? false}
          />
        </div>
      ) : (
        <p className="rounded-xl bg-red-50 text-red-700 text-sm px-4 py-3">
          Phone alerts aren&apos;t set up in the database yet{error ? ` (${error.message})` : ""}. Run migration
          0028_phone_alerts_ntfy.sql.
        </p>
      )}
    </div>
  );
}
