import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { parseHousehold, parseItems, type CGDriveHousehold, type CGDriveItem } from "./cg-drive-list";
import type { CGDriveCatalogProduct } from "./cg-drive-products";

const PAGE = 1000;

/** The Pantry Drive catalog as the signed-in user may see it (admins see inactive products too). */
export const cgDriveProductsQuery = queryOptions({
  queryKey: ["cg", "drive-products"],
  queryFn: async (): Promise<CGDriveCatalogProduct[]> => {
    const all: CGDriveCatalogProduct[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("cg_drive_products")
        .select("*")
        .order("product_id")
        .range(from, from + PAGE - 1);
      if (error) throw new Error("We couldn't load the Pantry Drive products. Please try again.");
      for (const r of data) {
        all.push({
          ...r,
          best_value_rank: r.best_value_rank ?? 0,
          rec_qty: r.rec_qty ?? 0,
          retail_price: r.retail_price ?? 0,
          savings_per_unit: r.savings_per_unit ?? 0,
          units_per_case: r.units_per_case ?? 1,
          case_price: r.case_price ?? 0,
        });
      }
      if (data.length < PAGE) return all;
    }
  },
});

export type CGDriveList = { household: CGDriveHousehold | null; items: CGDriveItem[] };

export const cgDriveListKey = (userId: string) => ["cg", "drive-list", userId] as const;

/** The signed-in family's saved Pantry Drive list (their own row only). */
export const cgDriveListQuery = (userId: string) =>
  queryOptions({
    queryKey: cgDriveListKey(userId),
    queryFn: async (): Promise<CGDriveList> => {
      const { data, error } = await supabase
        .from("cg_drive_lists")
        .select("household, items")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error("We couldn't load your Pantry Drive list. Please try again.");
      return { household: parseHousehold(data?.household), items: parseItems(data?.items) };
    },
  });

/** Saves the family's list. The database tidies it again (minimum quantities, active products only). */
export async function saveDriveList(userId: string, household: CGDriveHousehold, items: CGDriveItem[]) {
  const { error } = await supabase.from("cg_drive_lists").upsert(
    {
      user_id: userId,
      household: household as unknown as NonNullable<Json>,
      items: items as unknown as NonNullable<Json>,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error("We couldn't save your list.");
}

/** Average quarterly spend by section or subcategory name; only names with a value are returned. */
export const cgDriveBenchmarksQuery = queryOptions({
  queryKey: ["cg", "drive-benchmarks"],
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<Record<string, number>> => {
    const { data, error } = await supabase.from("cg_section_benchmarks").select("section, avg_quarterly_spend");
    // The benchmark lines are optional: a failed read hides them instead of breaking the checklist.
    if (error) return {};
    const out: Record<string, number> = {};
    for (const r of data) {
      if (typeof r.avg_quarterly_spend === "number" && r.avg_quarterly_spend > 0) out[r.section] = r.avg_quarterly_spend;
    }
    return out;
  },
});
