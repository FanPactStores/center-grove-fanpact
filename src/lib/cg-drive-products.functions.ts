import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CG_DRIVE_CSV_MAX_CHARS, parseDriveCsv } from "./cg-drive-products";
import {
  replaceDriveProducts,
  storeDriveProductImage,
  updateDriveProductSettings,
} from "./cg-drive-products.server";

export type CGReplaceDriveResult =
  | { ok: true; count: number }
  | { ok: false; reason: "not-admin" }
  | { ok: false; reason: "invalid"; errors: string[] };

const PRODUCT_ID = z.string().regex(/^[A-Za-z0-9._-]{1,40}$/);

type RoleClient = {
  rpc: (
    fn: "has_role",
    args: { _user_id: string; _role: "admin" },
  ) => PromiseLike<{ data: boolean | null; error: unknown }>;
};

/** A failed check is an error, never "not admin". */
async function isAdmin(client: RoleClient, userId: string): Promise<boolean> {
  const { data, error } = await client.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error("We couldn't check your access just now. Please try again.");
  return data === true;
}

/** Admin only: replaces the whole Pantry Drive catalog with the uploaded CSV. */
export const cgReplaceDriveProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ csv: z.string().min(1).max(CG_DRIVE_CSV_MAX_CHARS) }).parse(d))
  .handler(async ({ data, context }): Promise<CGReplaceDriveResult> => {
    if (!(await isAdmin(context.supabase, context.userId))) return { ok: false, reason: "not-admin" };

    // The server reads the file itself; nothing the browser parsed is trusted.
    const parsed = parseDriveCsv(data.csv);
    if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
    const count = await replaceDriveProducts(parsed.products);
    return { ok: true, count };
  });

export type CGDriveProductChangeResult =
  | { ok: true }
  | { ok: false; reason: "not-admin" | "not-found" | "not-a-stored-photo" };

/** Admin only: minimum quantity, the full-case offer and the main photo of one product. */
export const cgUpdateDriveProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        productId: PRODUCT_ID,
        minQty: z.number().int().min(1).max(99).optional(),
        caseOptionEnabled: z.boolean().optional(),
        mainImage: z.string().min(1).max(400).startsWith("/").optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<CGDriveProductChangeResult> => {
    if (!(await isAdmin(context.supabase, context.userId))) return { ok: false, reason: "not-admin" };
    return updateDriveProductSettings(data.productId, {
      ...(data.minQty !== undefined ? { minQty: data.minQty } : {}),
      ...(data.caseOptionEnabled !== undefined ? { caseOptionEnabled: data.caseOptionEnabled } : {}),
      ...(data.mainImage !== undefined ? { mainImage: data.mainImage } : {}),
    });
  });

export type CGDriveImageUploadResult =
  | { ok: true; url: string }
  | { ok: false; reason: "not-admin" | "not-found" | "wrong-type" | "too-large" };

/** Admin only: uploads a photo for one product and makes it the main image. */
export const cgUploadDriveImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("Expected a file upload.");
    const file = d.get("file");
    if (!(file instanceof File)) throw new Error("Expected a file upload.");
    return { productId: PRODUCT_ID.parse(d.get("productId")), file };
  })
  .handler(async ({ data, context }): Promise<CGDriveImageUploadResult> => {
    if (!(await isAdmin(context.supabase, context.userId))) return { ok: false, reason: "not-admin" };
    return storeDriveProductImage(data.productId, data.file);
  });
