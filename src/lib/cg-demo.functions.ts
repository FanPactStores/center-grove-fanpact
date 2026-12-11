import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resetDemoData, summarizeDemoData, type CGDemoSummary } from "./cg-demo";
import { cgDemoStore } from "./cg-demo.server";

type DemoResult = { ok: true; summary: CGDemoSummary } | { ok: false };

/** Admin only: how many demo records a reset would remove. Counts only, never names. */
export const cgDemoDataSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DemoResult> => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error) throw new Error("We couldn't check your access just now. Please try again.");
    if (role.data !== true) return { ok: false };
    try {
      return { ok: true, summary: await summarizeDemoData(cgDemoStore) };
    } catch (cause) {
      console.error("[cg] demo summary failed", cause instanceof Error ? cause.message : cause);
      throw new Error("We couldn't count the demo data. Please try again.");
    }
  });

/** Admin only: "Reset demo data". Removes demo accounts' records, keeps their logins. */
export const cgResetDemoData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DemoResult> => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error) throw new Error("We couldn't check your access just now. Please try again.");
    if (role.data !== true) return { ok: false };
    try {
      return { ok: true, summary: await resetDemoData(cgDemoStore) };
    } catch (cause) {
      console.error("[cg] demo reset failed", cause instanceof Error ? cause.message : cause);
      throw new Error("The reset stopped part-way. Please run it again to finish.");
    }
  });
