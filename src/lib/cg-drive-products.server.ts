// Server-only: writes to the Pantry Drive catalog with the admin client.
// The caller must already have confirmed that the request comes from an admin.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { CGDriveProduct } from "./cg-drive-products";

export const CG_DRIVE_IMAGE_BUCKET = "cg-drive-images";
const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const CG_DRIVE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export async function replaceDriveProducts(products: CGDriveProduct[]): Promise<number> {
  const { data, error } = await supabaseAdmin.rpc("cg_replace_drive_products", { _rows: products });
  if (error) {
    console.error(`[cg-drive] replace failed: ${error.message}`);
    throw new Error("We couldn't save the catalog. Nothing was changed — please try again.");
  }
  return typeof data === "number" ? data : products.length;
}

export type DriveProductSettings = {
  minQty?: number;
  caseOptionEnabled?: boolean;
  /** Must be one of the product's stored photos. */
  mainImage?: string;
};

export type DriveProductUpdate = { ok: true } | { ok: false; reason: "not-found" | "not-a-stored-photo" };

/** Changes what an admin may set on one product: minimum quantity, the case offer, and the main photo. */
export async function updateDriveProductSettings(
  productId: string,
  settings: DriveProductSettings,
): Promise<DriveProductUpdate> {
  const { data: row, error: readError } = await supabaseAdmin
    .from("cg_drive_products")
    .select("product_id, image_url, gallery_urls")
    .eq("product_id", productId)
    .maybeSingle();
  if (readError) throw new Error("We couldn't save that change. Please try again.");
  if (!row) return { ok: false, reason: "not-found" };

  const patch: { min_qty?: number; case_option_enabled?: boolean; image_url?: string } = {};
  if (settings.minQty !== undefined) patch.min_qty = settings.minQty;
  if (settings.caseOptionEnabled !== undefined) patch.case_option_enabled = settings.caseOptionEnabled;
  if (settings.mainImage !== undefined) {
    if (!row.gallery_urls.includes(settings.mainImage)) return { ok: false, reason: "not-a-stored-photo" };
    patch.image_url = settings.mainImage;
  }
  if (Object.keys(patch).length === 0) return { ok: true };

  const { error } = await supabaseAdmin.from("cg_drive_products").update(patch).eq("product_id", productId);
  if (error) {
    console.error(`[cg-drive] product update failed: ${error.message}`);
    throw new Error("We couldn't save that change. Please try again.");
  }
  return { ok: true };
}

export type DriveImageUpload =
  | { ok: true; url: string }
  | { ok: false; reason: "not-found" | "wrong-type" | "too-large" };

/** Stores an uploaded photo as our own copy, adds it to the product's photos and makes it the main one. */
export async function storeDriveProductImage(productId: string, file: File): Promise<DriveImageUpload> {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return { ok: false, reason: "wrong-type" };
  if (file.size === 0 || file.size > CG_DRIVE_IMAGE_MAX_BYTES) return { ok: false, reason: "too-large" };

  const { data: row, error: readError } = await supabaseAdmin
    .from("cg_drive_products")
    .select("product_id, image_url, gallery_urls")
    .eq("product_id", productId)
    .maybeSingle();
  if (readError) throw new Error("We couldn't upload that image. Please try again.");
  if (!row) return { ok: false, reason: "not-found" };

  const path = `${productId}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabaseAdmin.storage
    .from(CG_DRIVE_IMAGE_BUCKET)
    .upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: false });
  if (uploadError) {
    console.error(`[cg-drive] image upload failed: ${uploadError.message}`);
    throw new Error("We couldn't upload that image. Please try again.");
  }

  // Served by our own site (src/routes/api/public/cg-drive-images/$.ts), never a link to another site.
  const url = `/api/public/cg-drive-images/${path}`;
  const gallery = [...row.gallery_urls];
  if (row.image_url && !gallery.includes(row.image_url)) gallery.unshift(row.image_url);
  gallery.push(url);
  const { error } = await supabaseAdmin
    .from("cg_drive_products")
    .update({ image_url: url, gallery_urls: gallery })
    .eq("product_id", productId);
  if (error) {
    console.error(`[cg-drive] image save failed: ${error.message}`);
    throw new Error("We couldn't upload that image. Please try again.");
  }
  return { ok: true, url };
}
