import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { CGDriveProduct } from "./cg-drive-products";

const PAGE = 1000;

/** The Pantry Drive catalog as the signed-in user may see it (admins see inactive products too). */
export const cgDriveProductsQuery = queryOptions({
  queryKey: ["cg", "drive-products"],
  queryFn: async (): Promise<CGDriveProduct[]> => {
    const all: CGDriveProduct[] = [];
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
        });
      }
      if (data.length < PAGE) return all;
    }
  },
});
