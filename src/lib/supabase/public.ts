import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config";

/**
 * A Supabase client for data everyone sees the same way (menu, prices,
 * premium cakes). It sends no login cookie, so results can be cached and
 * pages built ahead of time — reading cookies would force every visit to
 * wait for a fresh database query. Row Level Security still applies (anon).
 */
export function createPublicClient() {
  return createSupabaseClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Cache tag for catalog data; owner edits call revalidateTag(CATALOG_TAG). */
export const CATALOG_TAG = "catalog";
/** Seconds before cached catalog data is refreshed in the background. */
export const CATALOG_REVALIDATE = 60;
