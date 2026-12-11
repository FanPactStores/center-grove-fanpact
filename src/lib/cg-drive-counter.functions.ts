import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CGDriveCounterLine } from "./cg-drive-counter";
import {
  readDriveCounterAdmin,
  readDriveCounterLine,
  writeDriveCounterSettings,
  type CGDriveCounterAdmin,
} from "./cg-drive-counter.server";

/** Public: the finished counter line only. Below the threshold no amount leaves the server. */
export const cgDriveCounter = createServerFn({ method: "GET" }).handler(async (): Promise<CGDriveCounterLine | null> => {
  return readDriveCounterLine();
});

const ADMIN_ONLY = "This page is for program admins only.";

/** Admin only: the counter settings and what is counted so far. */
export const cgDriveCounterAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CGDriveCounterAdmin> => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error) throw new Error("We couldn't check your access just now. Please try again.");
    if (role.data !== true) throw new Error(ADMIN_ONLY);
    return readDriveCounterAdmin();
  });

/** Admin only: the threshold and the demo switch on /center-grove/admin/drive. */
export const cgSetDriveCounter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ threshold: z.number().finite().min(0).max(1_000_000), includeDemo: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error) throw new Error("We couldn't check your access just now. Please try again.");
    if (role.data !== true) return { ok: false };
    await writeDriveCounterSettings({ threshold: Math.round(data.threshold * 100) / 100, includeDemo: data.includeDemo });
    return { ok: true };
  });
