// Server-only: the Center Grove drive calendar, the admin demo switch and "Notify me" emails.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { CGDrive, CGDriveDemoPhase } from "./cg-drive-phase";

export type CGDriveStatus = { drive: CGDrive; productCount: number; serverNow: string };

export async function readDriveStatus(): Promise<CGDriveStatus | null> {
  const [drive, products] = await Promise.all([
    supabaseAdmin
      .from("cg_drives")
      .select("name, opens_at, closes_at, pickup_estimate, next_opens, demo_phase")
      .order("opens_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabaseAdmin.from("cg_drive_products").select("product_id", { count: "exact", head: true }).eq("active", true),
  ]);
  if (drive.error || !drive.data) return null;
  return {
    drive: {
      name: drive.data.name,
      opensAt: drive.data.opens_at,
      closesAt: drive.data.closes_at,
      pickupEstimate: drive.data.pickup_estimate,
      nextOpens: drive.data.next_opens,
      demoPhase: drive.data.demo_phase as CGDriveDemoPhase,
    },
    productCount: products.count ?? 0,
    serverNow: new Date().toISOString(),
  };
}

/** The caller must already have confirmed the request comes from an admin. */
export async function writeDriveDemoPhase(phase: CGDriveDemoPhase): Promise<void> {
  const current = await supabaseAdmin
    .from("cg_drives")
    .select("id")
    .order("opens_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (current.error || !current.data) throw new Error("We couldn't find the drive. Please try again.");
  const { error } = await supabaseAdmin
    .from("cg_drives")
    .update({ demo_phase: phase, updated_at: new Date().toISOString() })
    .eq("id", current.data.id);
  if (error) throw new Error("We couldn't save the demo phase. Please try again.");
}

export async function saveDriveNotifyEmail(email: string): Promise<void> {
  const { error } = await supabaseAdmin.from("cg_drive_notify").insert({ email });
  // An address that is already on the list is fine.
  if (error && error.code !== "23505") throw new Error("We couldn't save your email. Please try again.");
}
