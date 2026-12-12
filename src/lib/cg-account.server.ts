// Server-only helpers for Center Grove accounts. Uses the admin client, so
// every caller must have verified who is asking first.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  matchRoster,
  normalizeName,
  tidyName,
  type CGChildDTO,
  type CGChildStatus,
  type CGVerifiedVia,
  type RosterOutcome,
} from "./cg-account-shared";
import {
  CG_GENERAL_SLUG,
  needsSchoolConfirmation,
  validateSchoolChoice,
  type CGProgramRow,
  type CGSchoolChoice,
  type CGTeamRow,
} from "./cg-schools";
import { applyChildChange, loadStoreSettings, shareRowToState } from "./cg-child-change.server";
import {
  centralDate,
  childChangeEntries,
  endSummerSwitch,
  parseLeagueShareKey,
  schoolFromCode,
  summerSwitch,
  type CGChildSharePatch,
} from "./cg-summer";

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
  guardian_user_id: string;
  verified_via: string | null;
  recheck_requested_at: string | null;
  summer_league_slug: string | null;
  summer_team_slug: string | null;
  summer_until: string | null;
  summer_auto: boolean;
  summer_answered_year: number | null;
};

export const CHILD_COLS =
  "id, first_name, last_name, status, school_slug, grade, activities, share_activity_slug, school_confirmed_at, search_consent, support_code, guardian_user_id, verified_via, recheck_requested_at, summer_league_slug, summer_team_slug, summer_until, summer_auto, summer_answered_year";

/** `viewerId` is the account the child is being shown to. */
export function toChild(row: ChildRow, viewerId: string): CGChildDTO {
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
    payoutGuardian: row.guardian_user_id === viewerId,
    verifiedVia: row.status === "verified" ? (row.verified_via as CGVerifiedVia | null) : null,
    recheck: row.status === "pending" && row.recheck_requested_at !== null,
    summerLeagueSlug: row.summer_league_slug,
    summerTeamSlug: row.summer_team_slug,
    summerUntil: row.summer_until,
    summerAuto: row.summer_auto,
    summerAnsweredYear: row.summer_answered_year,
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
  // The guardian's own children, and those they joined as an additional guardian.
  const joined = await supabaseAdmin.from("cg_child_guardians").select("child_id").eq("user_id", userId);
  if (joined.error) throw new Error(`loading children failed: ${joined.error.message}`);
  const ids = joined.data.map((r) => r.child_id);
  const query = supabaseAdmin.from("cg_children").select(CHILD_COLS);
  const { data, error } = await (ids.length > 0
    ? query.or(`guardian_user_id.eq.${userId},id.in.(${ids.join(",")})`)
    : query.eq("guardian_user_id", userId));
  if (error) throw new Error(`loading children failed: ${error.message}`);
  const first = normalizeName(firstName);
  const last = normalizeName(lastName);
  const row = (data ?? []).find(
    (r) => normalizeName(r.first_name) === first && normalizeName(r.last_name) === last,
  );
  return row ? toChild(row, userId) : null;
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
      // The guardian ticked "I am this student's parent or legal guardian" (the server function requires it).
      guardian_attested_at: new Date().toISOString(),
      ...(status === "verified" ? { verified_via: "roster", verified_at: new Date().toISOString() } : {}),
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
  return toChild(data, userId);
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
  | { ok: false; reason: "not_found" | "school" | "grade" | "activity" | "school_locked" | "leagues_off" | "league" | "team" };

/**
 * Saves a child's school, grade, activities and where the 20% goes (a school
 * option, or a summer league until its season ends). Also counts as confirming
 * school and grade. Every change is logged with the guardian as its source.
 */
export async function setChildSchool(
  userId: string,
  childId: string,
  choice: CGSchoolChoice,
): Promise<SetSchoolResult> {
  const { data: row, error } = await supabaseAdmin
    .from("cg_children")
    .select(CHILD_COLS)
    .eq("id", childId)
    .eq("guardian_user_id", userId)
    .maybeSingle();
  if (error) throw new Error("We couldn't update the school right now. Please try again.");
  if (!row) return { ok: false, reason: "not_found" };
  const child = toChild(row, userId);
  const before = shareRowToState(row);

  // The school from a family code is not asked for again until the next August confirmation.
  if (schoolFromCode(child, needsSchoolConfirmation(child, Date.now())) && choice.schoolSlug !== child.schoolSlug) {
    return { ok: false, reason: "school_locked" };
  }

  // A league option keeps the school choice as it was, to switch back to.
  const league = parseLeagueShareKey(choice.shareActivitySlug);
  const schoolShare = league
    ? choice.schoolSlug === before.schoolSlug
      ? before.shareActivitySlug
      : CG_GENERAL_SLUG
    : choice.shareActivitySlug;
  const rows = await loadProgramRows();
  const checked = validateSchoolChoice({ ...choice, shareActivitySlug: schoolShare }, rows.programs, rows.teams);
  if (!checked.ok) return checked;

  const school: CGChildSharePatch = {
    schoolSlug: checked.value.schoolSlug,
    grade: checked.value.grade,
    shareActivitySlug: checked.value.shareActivitySlug,
  };
  let summer: CGChildSharePatch;
  if (league) {
    const switched = summerSwitch(
      before,
      league,
      centralDate(Date.now()),
      await loadStoreSettings(),
      rows.teams.filter((t) => t.program_slug === league.leagueSlug).map((t) => t.slug),
    );
    if (!switched.ok) return switched;
    summer = switched.patch;
  } else {
    summer = endSummerSwitch(before);
  }
  const patch = { ...school, ...summer };
  try {
    await applyChildChange(childId, patch, childChangeEntries(before, { ...before, ...patch }, "guardian", userId), {
      activities: checked.value.activities,
      school_confirmed_at: new Date().toISOString(),
    });
  } catch (cause) {
    console.error("[cg] saving a child's school failed", cause instanceof Error ? cause.message : cause);
    throw new Error("We couldn't update the school right now. Please try again.");
  }
  const { data: updated, error: readError } = await supabaseAdmin.from("cg_children").select(CHILD_COLS).eq("id", childId).single();
  if (readError || !updated) throw new Error("We couldn't update the school right now. Please try again.");
  return { ok: true, child: toChild(updated, userId) };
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
  return row ? toChild(row, userId) : null;
}

/** A pending child's school, so the caller can check it is one this admin manages. Null when not pending. */
export async function pendingChildSchool(childId: string): Promise<{ schoolSlug: string | null } | null> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .select("school_slug")
    .eq("id", childId)
    .eq("status", "pending")
    .maybeSingle();
  if (error) throw new Error("We couldn't load that child. Please try again.");
  return data ? { schoolSlug: data.school_slug } : null;
}

export type PendingChildRow = {
  id: string;
  firstName: string;
  lastName: string;
  guardianEmail: string;
  schoolSlug: string | null;
  grade: string | null;
  createdAt: string;
  /** True when this child's family code was unlinked and the school asked for a recheck. */
  recheck: boolean;
};

/** Every pending child. The caller must already be a verified admin and must filter to its own schools. */
export async function listPendingChildren(): Promise<PendingChildRow[]> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .select("id, first_name, last_name, guardian_email, school_slug, grade, created_at, recheck_requested_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) throw new Error("We couldn't load pending children right now. Please try again.");
  return (data ?? []).map((r) => ({
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    guardianEmail: r.guardian_email,
    schoolSlug: r.school_slug,
    grade: r.grade,
    createdAt: r.created_at,
    recheck: r.recheck_requested_at !== null,
  }));
}

export type AddRosterResult = { ok: true; added: boolean } | { ok: false; reason: "school" };

/**
 * "Add to private roster": one family who emailed in. When that guardian adds
 * the child, the usual match verifies it. Returns only whether a row was added.
 * The caller must already be a verified FanPact admin.
 */
export async function addRosterEntry(input: {
  guardianEmail: string;
  firstName: string;
  lastName: string;
  schoolSlug: string;
}): Promise<AddRosterResult> {
  const rows = await loadProgramRows();
  if (!rows.programs.some((p) => p.slug === input.schoolSlug && p.kind === "school")) return { ok: false, reason: "school" };
  const email = input.guardianEmail.trim().toLowerCase();
  const existing = await supabaseAdmin
    .from("cg_lookup_roster")
    .select("id")
    .eq("email_norm", email)
    .eq("first_norm", normalizeName(input.firstName))
    .eq("last_norm", normalizeName(input.lastName))
    .limit(1);
  if (existing.error) throw new Error("We couldn't save that right now. Please try again.");
  if (existing.data.length > 0) return { ok: true, added: false };
  const { error } = await supabaseAdmin.from("cg_lookup_roster").insert({
    guardian_email: email,
    child_first_name: tidyName(input.firstName),
    child_last_name: tidyName(input.lastName),
    school_slug: input.schoolSlug,
  });
  if (error) throw new Error("We couldn't save that right now. Please try again.");
  return { ok: true, added: true };
}

/** Approve or reject a pending child. The caller must already be a verified admin of that child's school. */
export async function decidePendingChild(
  childId: string,
  decision: "verified" | "rejected",
): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .update(
      decision === "verified"
        ? { status: decision, verified_via: "approval", verified_at: new Date().toISOString() }
        : { status: decision },
    )
    .eq("id", childId)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error("We couldn't save that decision. Please try again.");
  return (data ?? []).length > 0;
}
