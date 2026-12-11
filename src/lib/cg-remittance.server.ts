// Server-only: reads paid drive orders for the school remittance report. Uses the
// admin client, so every caller must have confirmed the request comes from an admin.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  CG_PAID_ORDER_STATUSES,
  cgefRemittance,
  remittanceReport,
  type CGCgefRemittance,
  type CGRemittanceGroup,
  type CGRemittanceOrder,
} from "./cg-schools";

/** The drive quarter orders are currently recorded under (see cg-drive-checkout.server.ts). */
const CURRENT_QUARTER = "2027-Q1";
const PAGE = 1000;

export type CGRemittance = { groups: CGRemittanceGroup[]; cgef: CGCgefRemittance[] };

export async function loadRemittance(): Promise<CGRemittance> {
  const schools = await supabaseAdmin
    .from("cg_programs")
    .select("slug, name, payee_name, level")
    .eq("kind", "school")
    .eq("active", true)
    .order("name");
  if (schools.error) throw new Error(`loading schools failed: ${schools.error.message}`);

  const orders: CGRemittanceOrder[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabaseAdmin
      .from("cg_drive_orders")
      .select(
        "status, is_demo, drive_quarter, school_slug, school_name, school_payee_name, school_activity_slug, school_activity_name, school_contribution, cgef_contribution, cgef_source",
      )
      // Demo accounts never count; remittanceReport applies the same rule again.
      .eq("is_demo", false)
      .in("status", [...CG_PAID_ORDER_STATUSES])
      .order("created_at")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`loading orders failed: ${error.message}`);
    for (const o of data) {
      orders.push({
        status: o.status,
        isDemo: o.is_demo,
        driveQuarter: o.drive_quarter,
        schoolSlug: o.school_slug,
        schoolName: o.school_name,
        schoolPayeeName: o.school_payee_name,
        activitySlug: o.school_activity_slug,
        activityName: o.school_activity_name,
        schoolContribution: o.school_contribution,
        cgefContribution: o.cgef_contribution,
        cgefSource: o.cgef_source,
      });
    }
    if (data.length < PAGE) break;
  }
  const levelOrder: Record<string, number> = { high: 0, middle: 1, elementary: 2 };
  const list = schools.data
    .sort((a, b) => (levelOrder[a.level ?? ""] ?? 9) - (levelOrder[b.level ?? ""] ?? 9))
    .map((s) => ({ slug: s.slug, name: s.name, payeeName: s.payee_name ?? `${s.name} Extracurricular Account` }));
  return {
    groups: remittanceReport(orders, list, [CURRENT_QUARTER]),
    cgef: cgefRemittance(orders, [CURRENT_QUARTER]),
  };
}
