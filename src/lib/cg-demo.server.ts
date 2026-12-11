// Server-only: the real database behind "Reset demo data". Uses the admin
// client, so every caller must have confirmed the request comes from an admin.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { CGDemoAccount, CGDemoKind, CGDemoStore } from "./cg-demo";

const OWNER = {
  // Students a demo account supports. Other accounts' links to a demo child go with the child.
  savedStudents: { table: "cg_supported_students", column: "user_id" },
  children: { table: "cg_children", column: "guardian_user_id" },
  designations: { table: "cg_designations", column: "user_id" },
  driveLists: { table: "cg_drive_lists", column: "user_id" },
  driveOrders: { table: "cg_drive_orders", column: "user_id" },
} as const;

async function listAccounts(): Promise<CGDemoAccount[]> {
  const accounts: CGDemoAccount[] = [];
  const perPage = 1000;
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`listing accounts failed: ${error.message}`);
    for (const user of data.users) accounts.push({ id: user.id, email: user.email ?? null });
    if (data.users.length < perPage) return accounts;
  }
  throw new Error("listing accounts failed: too many pages");
}

async function childIds(userIds: string[]): Promise<string[]> {
  const { data, error } = await supabaseAdmin.from("cg_children").select("id").in("guardian_user_id", userIds);
  if (error) throw new Error(`loading children failed: ${error.message}`);
  return (data ?? []).map((row) => row.id);
}

async function run(kind: CGDemoKind, userIds: string[], mode: "count" | "remove"): Promise<number> {
  if (userIds.length === 0) return 0;
  let table: "cg_team_changes" | (typeof OWNER)[keyof typeof OWNER]["table"];
  let column: string;
  let values = userIds;
  if (kind === "teamChanges") {
    table = "cg_team_changes";
    column = "child_id";
    values = await childIds(userIds);
    if (values.length === 0) return 0;
  } else {
    table = OWNER[kind].table;
    column = OWNER[kind].column;
  }
  const query =
    mode === "count"
      ? supabaseAdmin.from(table).select("*", { count: "exact", head: true }).in(column, values)
      : supabaseAdmin.from(table).delete({ count: "exact" }).in(column, values);
  const { count, error } = await query;
  if (error) throw new Error(`${mode} ${kind} failed: ${error.message}`);
  return count ?? 0;
}

export const cgDemoStore: CGDemoStore = {
  listAccounts,
  count: (kind, userIds) => run(kind, userIds, "count"),
  remove: (kind, userIds) => run(kind, userIds, "remove"),
};
