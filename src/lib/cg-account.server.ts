// Server-only helpers for Center Grove accounts. Uses the admin client, so
// every caller must have verified who is asking first.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  matchRoster,
  normalizeName,
  tidyName,
  type CGChildDTO,
  type CGChildStatus,
  type RosterOutcome,
} from "./cg-account-shared";

type ChildRow = {
  id: string;
  first_name: string;
  last_name: string;
  program_slug: string | null;
  team_slug: string | null;
  status: string;
};

const CHILD_COLS = "id, first_name, last_name, program_slug, team_slug, status";

function toChild(row: ChildRow): CGChildDTO {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    programSlug: row.program_slug,
    teamSlug: row.team_slug,
    status: row.status as CGChildStatus,
  };
}

/** The caller's confirmed email, read from the auth server (never from the browser). */
export async function getConfirmedEmail(userId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  // A lookup that fails is not the same as an unconfirmed email: let the caller report it.
  if (error) throw new Error(`account lookup failed: ${error.message}`);
  const user = data?.user;
  if (!user?.email || !user.email_confirmed_at) return null;
  return user.email;
}

/** Checks the private roster. Returns only the outcome — never roster names. */
export async function rosterOutcome(
  guardianEmail: string,
  firstName: string,
  lastName: string,
): Promise<RosterOutcome> {
  const { data, error } = await supabaseAdmin
    .from("cg_lookup_roster")
    .select("guardian_email, child_first_name, child_last_name")
    .eq("first_norm", normalizeName(firstName))
    .eq("last_norm", normalizeName(lastName));
  if (error) {
    throw new Error(`roster query failed: ${error.message}`);
  }
  return matchRoster(data ?? [], guardianEmail, firstName, lastName);
}

export async function findOwnChild(
  userId: string,
  firstName: string,
  lastName: string,
): Promise<CGChildDTO | null> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .select(CHILD_COLS)
    .eq("guardian_user_id", userId);
  if (error) throw new Error(`loading children failed: ${error.message}`);
  const first = normalizeName(firstName);
  const last = normalizeName(lastName);
  const row = (data ?? []).find(
    (r) => normalizeName(r.first_name) === first && normalizeName(r.last_name) === last,
  );
  return row ? toChild(row) : null;
}

export async function insertChild(
  userId: string,
  guardianEmail: string,
  firstName: string,
  lastName: string,
  status: "verified" | "pending",
): Promise<CGChildDTO> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .insert({
      guardian_user_id: userId,
      guardian_email: guardianEmail,
      first_name: tidyName(firstName),
      last_name: tidyName(lastName),
      status,
    })
    .select(CHILD_COLS)
    .single();
  if (error || !data) {
    // Unique violation: this guardian already has this child.
    if (error?.code === "23505") {
      const existing = await findOwnChild(userId, firstName, lastName);
      if (existing) return existing;
    }
    throw new Error(`insert failed: ${error?.code ?? ""} ${error?.message ?? "no row returned"}`);
  }
  return toChild(data);
}

export type SetTeamResult =
  | { ok: true; child: CGChildDTO; changed: boolean; emailed: boolean }
  | { ok: false; reason: "not_found" | "invalid_team" };

/** One team per child. Passing null for both means "Student only". */
export async function setChildTeam(
  userId: string,
  childId: string,
  programSlug: string | null,
  teamSlug: string | null,
): Promise<SetTeamResult> {
  const { data: child, error } = await supabaseAdmin
    .from("cg_children")
    .select(CHILD_COLS)
    .eq("id", childId)
    .eq("guardian_user_id", userId)
    .maybeSingle();
  if (error) throw new Error("We couldn't update the team right now. Please try again.");
  if (!child) return { ok: false, reason: "not_found" };

  if (teamSlug !== null) {
    if (programSlug === null) return { ok: false, reason: "invalid_team" };
    const { data: team } = await supabaseAdmin
      .from("cg_teams")
      .select("slug")
      .eq("program_slug", programSlug)
      .eq("slug", teamSlug)
      .eq("active", true)
      .maybeSingle();
    if (!team) return { ok: false, reason: "invalid_team" };
  }
  const nextProgram = teamSlug === null ? null : programSlug;

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("cg_children")
    .update({ program_slug: nextProgram, team_slug: teamSlug })
    .eq("id", childId)
    .eq("guardian_user_id", userId)
    .select(CHILD_COLS)
    .single();
  if (updateError || !updated) {
    throw new Error("We couldn't update the team right now. Please try again.");
  }

  const changed = (child.team_slug ?? null) !== teamSlug;
  if (changed) {
    const { error: logError } = await supabaseAdmin.from("cg_team_changes").insert({
      child_id: childId,
      old_team_slug: child.team_slug,
      new_team_slug: teamSlug,
    });
    if (logError) console.error("[cg] team change log failed", logError.message);
  }
  // No email sender is set up for this project, so the page shows the confirmation instead.
  return { ok: true, child: toChild(updated), changed, emailed: false };
}

/** Approve or reject a pending child. The caller must already be a verified admin. */
export async function decidePendingChild(
  childId: string,
  decision: "verified" | "rejected",
): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .update({ status: decision })
    .eq("id", childId)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error("We couldn't save that decision. Please try again.");
  return (data ?? []).length > 0;
}
