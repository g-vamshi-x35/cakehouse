import { AdminPageHeader } from "@/components/admin/AdminUI";
import AccountDeletionManager, { type DeletionRow } from "@/components/admin/AccountDeletionManager";
import { createClient } from "@/lib/supabase/server";

export default async function AccountDeletionsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("owner_account_deletion_requests");
  const rows = (data ?? []) as DeletionRow[];
  const open = rows.filter((r) => r.status === "pending_verification" || r.status === "verified").length;

  return (
    <div className="max-w-4xl">
      <AdminPageHeader
        title="Account Deletions"
        description={`${open} open request${open === 1 ? "" : "s"}. Process verified requests within 7 days. Orders are kept for accounts, without personal details.`}
      />
      {error ? (
        <p className="rounded-xl bg-red-50 text-red-700 text-sm px-4 py-3">Couldn&apos;t load requests ({error.message}). Run migration 0031.</p>
      ) : (
        <AccountDeletionManager rows={rows} />
      )}
    </div>
  );
}
