import { createServerFn } from "@tanstack/react-start";
import type { Database } from "@/integrations/supabase/types";
import type { CGEssentialsProduct } from "./cg-essentials";

/** Public photo-only projection. The private catalog and its access rules stay untouched. */
export const cgEssentialsPhotos = createServerFn({ method: "GET" }).handler(async (): Promise<CGEssentialsProduct[]> => {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return [];
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
  const { data, error } = await client.rpc("cg_essentials_photo_metadata");
  if (error) {
    console.warn("Center Grove tile photos could not be loaded.");
    return [];
  }
  return data ?? [];
});