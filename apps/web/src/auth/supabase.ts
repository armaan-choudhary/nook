import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cachedClient: SupabaseClient | null = null;
let cachedKey = "";

export function getSupabaseClient(url: string, anonKey: string): SupabaseClient | null {
  if (!url || !anonKey) {
    return null;
  }
  const cacheKey = `${url}\n${anonKey}`;
  if (cachedClient && cachedKey === cacheKey) {
    return cachedClient;
  }
  cachedKey = cacheKey;
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: "nook.supabase.auth",
    },
  });
  return cachedClient;
}
