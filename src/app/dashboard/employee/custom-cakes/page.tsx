import { AdminPageHeader } from "@/components/admin/AdminUI";
import CustomCakeRequestCard from "@/components/admin/CustomCakeRequestCard";
import { getCustomCakeRequestsWithPhotos } from "@/lib/data/customCakes";

export default async function EmployeeCustomCakeRequestsPage() {
  const { requests, error } = await getCustomCakeRequestsWithPhotos();

  return (
    <div>
      <AdminPageHeader title="Custom Cake Requests" description="Review, quote and approve customer requests" />
      {error && <p className="mb-4 rounded-xl bg-red-50 text-red-700 text-sm px-4 py-3">Couldn&apos;t load requests: {error}</p>}
      <div className="space-y-4">
        {(requests ?? []).map((r) => (
          <CustomCakeRequestCard key={r.id} request={r} />
        ))}
        {(!requests || requests.length === 0) && (
          <p className="text-sm text-ink/50 bg-cream rounded-2xl p-8 text-center">
            No custom cake requests yet.
          </p>
        )}
      </div>
    </div>
  );
}
