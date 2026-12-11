// Server-only: reads the orders behind the public Pantry Drive counter and the admin's counter settings.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  CG_DRIVE_COUNTED_STATUSES,
  driveCounterLine,
  driveCounterTotals,
  type CGCounterOrder,
  type CGCounterSettings,
  type CGCounterTotals,
  type CGDriveCounterLine,
} from "./cg-drive-counter";
import { drivePhase, type CGDrive, type CGDriveDemoPhase } from "./cg-drive-phase";

const PAGE = 1000;

async function currentDrive() {
  const { data, error } = await supabaseAdmin
    .from("cg_drives")
    .select("id, name, opens_at, closes_at, pickup_estimate, next_opens, demo_phase, counter_threshold, counter_include_demo")
    .order("opens_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const drive: CGDrive = {
    name: data.name,
    opensAt: data.opens_at,
    closesAt: data.closes_at,
    pickupEstimate: data.pickup_estimate,
    nextOpens: data.next_opens,
    demoPhase: data.demo_phase as CGDriveDemoPhase,
  };
  const settings: CGCounterSettings = {
    threshold: Number(data.counter_threshold),
    includeDemo: data.counter_include_demo,
  };
  return { id: data.id, drive, settings };
}

/** Paid orders of one drive. Demo accounts' orders are left out in the query itself unless switched in. */
async function driveOrders(driveId: string, includeDemo: boolean): Promise<CGCounterOrder[] | null> {
  const orders: CGCounterOrder[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabaseAdmin
      .from("cg_drive_orders")
      .select("status, is_demo, contribution_total, user_id")
      .eq("drive_quarter", driveId)
      .in("status", [...CG_DRIVE_COUNTED_STATUSES]);
    if (!includeDemo) query = query.eq("is_demo", false);
    const { data, error } = await query.order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) return null;
    for (const row of data) {
      orders.push({
        status: row.status,
        isDemo: row.is_demo,
        contributionTotal: Number(row.contribution_total),
        userId: row.user_id,
      });
    }
    if (data.length < PAGE) return orders;
  }
}

/** The finished line for families; null when there is nothing to show (or the read failed). */
export async function readDriveCounterLine(): Promise<CGDriveCounterLine | null> {
  const current = await currentDrive();
  if (!current) return null;
  const orders = await driveOrders(current.id, current.settings.includeDemo);
  if (!orders) return null;
  return driveCounterLine({ orders, settings: current.settings, phase: drivePhase(current.drive, Date.now()) });
}

export type CGDriveCounterAdmin = CGCounterSettings & CGCounterTotals;

/** The caller must already have confirmed the request comes from an admin. */
export async function readDriveCounterAdmin(): Promise<CGDriveCounterAdmin> {
  const current = await currentDrive();
  if (!current) throw new Error("We couldn't find the drive. Please try again.");
  const orders = await driveOrders(current.id, current.settings.includeDemo);
  if (!orders) throw new Error("We couldn't read the drive's orders. Please try again.");
  return { ...current.settings, ...driveCounterTotals(orders, current.settings.includeDemo) };
}

/** The caller must already have confirmed the request comes from an admin. */
export async function writeDriveCounterSettings(settings: CGCounterSettings): Promise<void> {
  const current = await currentDrive();
  if (!current) throw new Error("We couldn't find the drive. Please try again.");
  const { error } = await supabaseAdmin
    .from("cg_drives")
    .update({
      counter_threshold: settings.threshold,
      counter_include_demo: settings.includeDemo,
      updated_at: new Date().toISOString(),
    })
    .eq("id", current.id);
  if (error) throw new Error("We couldn't save the counter settings. Please try again.");
}
