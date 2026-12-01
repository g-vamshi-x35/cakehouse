import "server-only";
import { createClient } from "@/lib/supabase/server";

export const CAKE_PHOTO_BUCKET = "cake-photos";

/**
 * Custom cake requests for the staff/owner dashboards, with every reference
 * photo turned into a short-lived signed link. Photos live in a private
 * bucket that only staff can read (migration 0030), so these links are only
 * created for a signed-in owner/employee.
 */
export async function getCustomCakeRequestsWithPhotos() {
  const supabase = await createClient();
  const { data: requests, error } = await supabase
    .from("custom_cake_requests")
    .select("*")
    .order("created_at", { ascending: false });
  if (error || !requests) return { requests: [], error: error?.message ?? null };

  const allPaths = requests.flatMap((r) => r.photo_paths ?? []);
  const signed = new Map<string, string>();
  if (allPaths.length > 0) {
    const { data } = await supabase.storage.from(CAKE_PHOTO_BUCKET).createSignedUrls(allPaths, 60 * 60 * 6);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
    }
  }

  return {
    error: null,
    requests: requests.map((r) => ({
      ...r,
      photos: [
        ...(r.photo_paths ?? []).map((p) => signed.get(p) ?? null),
        // Requests sent before multi-photo support kept one public photo URL.
        ...(r.inspiration_image_url ? [r.inspiration_image_url] : []),
      ],
    })),
  };
}
