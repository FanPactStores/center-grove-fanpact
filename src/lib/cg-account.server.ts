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
import { validateSchoolChoice, type CGProgramRow, type CGSchoolChoice, type CGTeamRow } from "./cg-schools";

type ChildRow = {
  id: string;
  first_name: string;
  last_name: string;
  status: string;
  school_slug: string | null;
  grade: string | null;
  activities: string[];
  share_activity_slug: string;
  school_confirmed_at: string | null;
  search_consent: boolean;
  support_code: string;
};

export const CHILD_COLS =
  "id, first_name, last_name, status, school_slug, grade, activities, share_activity_slug, school_confirmed_at, search_consent, support_code";

export function toChild(row: ChildRow): CGChildDTO {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    status: row.status as CGChildStatus,
    schoolSlug: row.school_slug,
    grade: row.grade,
    activities: row.activities ?? [],
    shareActivitySlug: row.share_activity_slug,
    schoolConfirmedAt: row.school_confirmed_at,
    searchConsent: row.search_consent,
    supportCode: row.support_code,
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
  // Only a verified match (same email and name) may take the roster's school and grade;
  // a pending child never learns anything from another family's roster entry.
  const fromRoster = status === "verified" ? await rosterSchool(guardianEmail, firstName, lastName) : null;
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .insert({
      guardian_user_id: userId,
      guardian_email: guardianEmail,
      first_name: tidyName(firstName),
      last_name: tidyName(lastName),
      status,
      ...(fromRoster ?? {}),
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

/** The roster's school and grade for this guardian's own child, when the roster has both. */
async function rosterSchool(
  guardianEmail: string,
  firstName: string,
  lastName: string,
): Promise<{ school_slug: string; grade: string } | null> {
  const { data, error } = await supabaseAdmin
    .from("cg_lookup_roster")
    .select("guardian_email, school_slug, grade")
    .eq("first_norm", normalizeName(firstName))
    .eq("last_norm", normalizeName(lastName));
  // Optional detail: a failed read just means the guardian picks the school themselves.
  if (error) return null;
  const email = guardianEmail.trim().toLowerCase();
  const row = (data ?? []).find((r) => r.guardian_email.trim().toLowerCase() === email);
  return row?.school_slug && row.grade ? { school_slug: row.school_slug, grade: row.grade } : null;
}

/** Active schools, leagues and their activities/teams, as the school rules need them. */
export async function loadProgramRows(): Promise<{ programs: CGProgramRow[]; teams: CGTeamRow[] }> {
  const [programs, teams] = await Promise.all([
    supabaseAdmin.from("cg_programs").select("slug, name, short_name, kind, level, payee_name").eq("active", true),
    supabaseAdmin.from("cg_teams").select("program_slug, slug, name").eq("active", true).limit(1000),
  ]);
  if (programs.error || teams.error) throw new Error("We couldn't load the schools right now. Please try again.");
  const active = new Set(programs.data.map((p) => p.slug));
  return { programs: programs.data, teams: teams.data.filter((t) => active.has(t.program_slug)) };
}

export type SetSchoolResult =
  | { ok: true; child: CGChildDTO }
  | { ok: false; reason: "not_found" | "school" | "grade" | "activity" };

/** Saves a child's school, grade, activities and where the school share goes. Also counts as confirming them. */
export async function setChildSchool(
  userId: string,
  childId: string,
  choice: CGSchoolChoice,
): Promise<SetSchoolResult> {
  const { data: child, error } = await supabaseAdmin
    .from("cg_children")
    .select("id")
    .eq("id", childId)
    .eq("guardian_user_id", userId)
    .maybeSingle();
  if (error) throw new Error("We couldn't update the school right now. Please try again.");
  if (!child) return { ok: false, reason: "not_found" };

  const rows = await loadProgramRows();
  const checked = validateSchoolChoice(choice, rows.programs, rows.teams);
  if (!checked.ok) return checked;

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("cg_children")
    .update({
      school_slug: checked.value.schoolSlug,
      grade: checked.value.grade,
      activities: checked.value.activities,
      share_activity_slug: checked.value.shareActivitySlug,
      school_confirmed_at: new Date().toISOString(),
    })
    .eq("id", childId)
    .eq("guardian_user_id", userId)
    .select(CHILD_COLS)
    .single();
  if (updateError || !updated) throw new Error("We couldn't update the school right now. Please try again.");
  return { ok: true, child: toChild(updated) };
}

/** "Yes, still correct": records that the guardian confirmed school and grade. Needs both to be set. */
export async function confirmChildSchool(userId: string, childId: string): Promise<CGChildDTO | null> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .update({ school_confirmed_at: new Date().toISOString() })
    .eq("id", childId)
    .eq("guardian_user_id", userId)
    .not("school_slug", "is", null)
    .not("grade", "is", null)
    .select(CHILD_COLS);
  if (error) throw new Error("We couldn't save that right now. Please try again.");
  const row = (data ?? [])[0];
  return row ? toChild(row) : null;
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
