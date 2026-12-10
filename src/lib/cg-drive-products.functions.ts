import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CG_DRIVE_CSV_MAX_CHARS, parseDriveCsv } from "./cg-drive-products";
import { replaceDriveProducts } from "./cg-drive-products.server";

export type CGReplaceDriveResult =
  | { ok: true; count: number }
  | { ok: false; reason: "not-admin" }
  | { ok: false; reason: "invalid"; errors: string[] };

/** Admin only: replaces the whole Pantry Drive catalog with the uploaded CSV. */
export const cgReplaceDriveProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ csv: z.string().min(1).max(CG_DRIVE_CSV_MAX_CHARS) }).parse(d))
  .handler(async ({ data, context }): Promise<CGReplaceDriveResult> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error("We couldn't check your access just now. Please try again.");
    if (isAdmin !== true) return { ok: false, reason: "not-admin" };

    // The server reads the file itself; nothing the browser parsed is trusted.
    const parsed = parseDriveCsv(data.csv);
    if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
    const count = await replaceDriveProducts(parsed.products);
    return { ok: true, count };
  });
