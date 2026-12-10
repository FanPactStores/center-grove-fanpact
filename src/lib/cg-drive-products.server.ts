// Server-only: replaces the Pantry Drive catalog with the admin client.
// The caller must already have confirmed that the request comes from an admin.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { CGDriveProduct } from "./cg-drive-products";

export async function replaceDriveProducts(products: CGDriveProduct[]): Promise<number> {
  const { data, error } = await supabaseAdmin.rpc("cg_replace_drive_products", { _rows: products });
  if (error) {
    console.error(`[cg-drive] replace failed: ${error.message}`);
    throw new Error("We couldn't save the catalog. Nothing was changed — please try again.");
  }
  return typeof data === "number" ? data : products.length;
}
