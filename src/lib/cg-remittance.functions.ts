import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadRemittance } from "./cg-remittance.server";
import type { CGRemittanceGroup } from "./cg-schools";

export type CGRemittanceResult = { ok: true; groups: CGRemittanceGroup[] } | { ok: false };

/** Admin only: the school share per school and drive quarter, split by activity. Totals only, never family names. */
export const cgSchoolRemittance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CGRemittanceResult> => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    // A failed check is an error, never a "not admin" answer.
    if (role.error) throw new Error("We couldn't check your access just now. Please try again.");
    if (role.data !== true) return { ok: false };
    try {
      return { ok: true, groups: await loadRemittance() };
    } catch (cause) {
      console.error("[cg] remittance failed", cause instanceof Error ? cause.message : cause);
      throw new Error("We couldn't load the remittance totals. Please try again.");
    }
  });
