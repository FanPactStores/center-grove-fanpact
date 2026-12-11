import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CG_DRIVE_DEMO_PHASES } from "./cg-drive-phase";
import { readDriveStatus, saveDriveNotifyEmail, writeDriveDemoPhase, type CGDriveStatus } from "./cg-drive-phase.server";

/** Public: the drive's dates, the demo phase and how many products it offers. Nothing private. */
export const cgDriveStatus = createServerFn({ method: "GET" }).handler(async (): Promise<CGDriveStatus | null> => {
  return readDriveStatus();
});

/** Admin only: the "Demo phase" switch on /center-grove/admin/drive. */
export const cgSetDriveDemoPhase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ phase: z.enum(["auto", "before", "open", "closed"]) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error) throw new Error("We couldn't check your access just now. Please try again.");
    if (role.data !== true || !CG_DRIVE_DEMO_PHASES.includes(data.phase)) return { ok: false };
    await writeDriveDemoPhase(data.phase);
    return { ok: true };
  });

/** Public: "Notify me" while the drive is closed. Stores the email only; returns nothing about the list. */
export const cgDriveNotifyMe = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ email: z.string().trim().toLowerCase().email().max(254) }).parse(d))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await saveDriveNotifyEmail(data.email);
    return { ok: true };
  });
