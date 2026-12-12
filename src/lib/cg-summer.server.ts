// Server-only: summer switches, the daily automatic run, storefront settings
// writes and the change log reads. Uses the admin client, so every caller must
// have verified who is asking first.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { CHILD_COLS, toChild } from "./cg-account.server";
import type { CGChildDTO } from "./cg-account-shared";
import { CG_STORE_ID, applyChildChange, loadStoreSettings, shareRowToState } from "./cg-child-change.server";
import {
  CG_CHANGE_SOURCE_LABEL,
  centralDate,
  changeValueLabel,
  childChangeEntries,
  dateYear,
  leagueSwitchCounts,
  runAutomaticSummerChanges,
  schoolMoveCounts,
  summerNoThanks,
  summerSwitch,
  type CGChangeField,
  type CGChangeSource,
  type CGChildSharePatch,
  type CGLoggedChange,
  type CGSchoolMoveCount,
} from "./cg-summer";

const SHARE_COLS =
  "id, school_slug, grade, share_activity_slug, summer_league_slug, summer_team_slug, summer_until, summer_auto, summer_answered_year";

/** The child, only when this account is its payout guardian and the link is verified. */
async function payoutChild(userId: string, childId: string) {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .select(`${SHARE_COLS}, status, recheck_requested_at`)
    .eq("id", childId)
    .eq("guardian_user_id", userId)
    .maybeSingle();
  if (error) throw new Error("We couldn't load your child right now. Please try again.");
  if (!data || data.status !== "verified") return null;
  return shareRowToState(data);
}

async function reloadChild(userId: string, childId: string): Promise<CGChildDTO> {
  const { data, error } = await supabaseAdmin.from("cg_children").select(CHILD_COLS).eq("id", childId).single();
  if (error || !data) throw new Error("We couldn't load your child right now. Please try again.");
  return toChild(data, userId);
}

export type CGSummerActionResult =
  | { ok: true; child: CGChildDTO; until: string | null }
  | { ok: false; reason: "not_found" | "leagues_off" | "league" | "team" };

/** "Switch for the summer": the payout guardian sends the child's 20% to a league until its season ends. */
export async function guardianSummerSwitch(
  userId: string,
  childId: string,
  choice: { leagueSlug: string; teamSlug: string | null; auto?: boolean },
): Promise<CGSummerActionResult> {
  const before = await payoutChild(userId, childId);
  if (!before) return { ok: false, reason: "not_found" };
  const settings = await loadStoreSettings();
  const teams = choice.teamSlug
    ? await supabaseAdmin.from("cg_teams").select("slug").eq("program_slug", choice.leagueSlug).eq("active", true)
    : { data: [], error: null };
  if (teams.error) throw new Error("We couldn't load the league's teams. Please try again.");
  const result = summerSwitch(before, choice, centralDate(Date.now()), settings, teams.data.map((t) => t.slug));
  if (!result.ok) return result;
  await save(userId, childId, before, result.patch);
  return { ok: true, child: await reloadChild(userId, childId), until: result.until };
}

/** "No thanks": the reminder is answered for this year; nothing else changes. */
export async function guardianSummerNoThanks(userId: string, childId: string): Promise<CGSummerActionResult> {
  const before = await payoutChild(userId, childId);
  if (!before) return { ok: false, reason: "not_found" };
  await save(userId, childId, before, summerNoThanks(centralDate(Date.now())));
  return { ok: true, child: await reloadChild(userId, childId), until: null };
}

/** "Do this automatically every summer" on or off. */
export async function guardianSetSummerAuto(userId: string, childId: string, auto: boolean): Promise<CGSummerActionResult> {
  const before = await payoutChild(userId, childId);
  if (!before) return { ok: false, reason: "not_found" };
  // Turning it off outside a summer switch forgets the league.
  const patch: CGChildSharePatch =
    !auto && !before.summerUntil ? { summerAuto: false, summerLeagueSlug: null, summerTeamSlug: null } : { summerAuto: auto };
  await save(userId, childId, before, patch);
  return { ok: true, child: await reloadChild(userId, childId), until: before.summerUntil };
}

async function save(userId: string, childId: string, before: ReturnType<typeof shareRowToState>, patch: CGChildSharePatch) {
  try {
    await applyChildChange(childId, patch, childChangeEntries(before, { ...before, ...patch }, "guardian", userId));
  } catch (cause) {
    console.error("[cg] summer change failed", cause instanceof Error ? cause.message : cause);
    throw new Error("We couldn't save that right now. Please try again.");
  }
}

/** The daily run: switch-backs after a season ends and the yearly automatic switch. Called by the scheduled job only. */
export async function runSummerSchedule(): Promise<{ switchedBack: number; switched: number }> {
  const settings = await loadStoreSettings();
  return runAutomaticSummerChanges(
    {
      children: async () => {
        const { data, error } = await supabaseAdmin
          .from("cg_children")
          .select(SHARE_COLS)
          .or("summer_until.not.is.null,summer_auto.eq.true")
          .neq("status", "rejected")
          .limit(5000);
        if (error) throw new Error(`loading children failed: ${error.message}`);
        return data.map((r) => ({ id: r.id, ...shareRowToState(r) }));
      },
      apply: (childId, patch, log) => applyChildChange(childId, patch, log),
    },
    centralDate(Date.now()),
    settings,
  );
}

// ---------------------------------------------------------------------------
// Admin (the caller must already be a verified admin)
// ---------------------------------------------------------------------------

export async function saveStoreSettings(
  userId: string,
  input: { leaguesEnabled: boolean; summerReminderDate: string },
): Promise<void> {
  const { error } = await supabaseAdmin.from("cg_store_settings").upsert(
    {
      store_id: CG_STORE_ID,
      leagues_enabled: input.leaguesEnabled,
      summer_reminder_date: input.summerReminderDate,
      updated_at: new Date().toISOString(),
      updated_by: userId,
    },
    { onConflict: "store_id" },
  );
  if (error) throw new Error("We couldn't save the settings. Please try again.");
}

export async function saveLeagueSeason(input: { slug: string; seasonStart: string; seasonEnd: string }): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("cg_programs")
    .update({ season_start: input.seasonStart, season_end: input.seasonEnd })
    .eq("slug", input.slug)
    .eq("kind", "league")
    .select("slug");
  if (error) throw new Error("We couldn't save the season dates. Please try again.");
  return data.length > 0;
}

type ChangeRow = {
  child_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  source: string;
  changed_at: string;
  cg_children: { first_name: string; last_name: string; guardian_email: string; is_demo: boolean | null } | null;
};

const CHANGE_COLS =
  "child_id, field, old_value, new_value, source, changed_at, cg_children(first_name, last_name, guardian_email, is_demo)";

const toLogged = (r: ChangeRow): CGLoggedChange => ({
  childId: r.child_id,
  field: r.field,
  oldValue: r.old_value,
  newValue: r.new_value,
  changedAt: r.changed_at,
  isDemo: r.cg_children?.is_demo ?? null,
});

async function loadChanges(field: CGChangeField, sinceIso?: string): Promise<CGLoggedChange[]> {
  let query = supabaseAdmin.from("cg_child_changes").select(CHANGE_COLS).eq("field", field);
  if (sinceIso) query = query.gte("changed_at", sinceIso);
  const { data, error } = await query.order("changed_at", { ascending: false }).limit(10000);
  if (error) throw new Error("We couldn't load the change log. Please try again.");
  return (data as ChangeRow[]).map(toLogged);
}

/** How many children were switched to each league this year. Counts only; demo accounts excluded. */
export async function summerSwitchCounts(): Promise<{ year: number; leagues: Array<{ slug: string; name: string; children: number }> }> {
  const settings = await loadStoreSettings();
  const year = dateYear(centralDate(Date.now()));
  // A little before January 1 Central, so the first day is never missed; the rule filters by Central year.
  const changes = await loadChanges("share", `${year - 1}-12-31T00:00:00Z`);
  return { year, leagues: leagueSwitchCounts(changes, settings.leagues, year) };
}

/** Children moving into and out of these schools. Counts only, never a name. */
export async function schoolMoves(schoolSlugs: string[]): Promise<CGSchoolMoveCount[]> {
  return schoolMoveCounts(await loadChanges("school"), schoolSlugs);
}

export type CGChildHistory = {
  childId: string;
  name: string;
  guardianEmail: string;
  isDemo: boolean;
  entries: Array<{ what: string; from: string; to: string; source: string; changedAt: string }>;
};

const FIELD_LABEL: Record<string, string> = { school: "School", grade: "Grade", share: "20% goes to" };

/** FanPact admins only: the full history per child, newest change first. `search` matches a child's name or the guardian's email. */
export async function childHistories(search: string): Promise<CGChildHistory[]> {
  const term = search.trim().replace(/[%,()]/g, " ").trim();
  let ids: string[] | null = null;
  if (term) {
    const found = await supabaseAdmin
      .from("cg_children")
      .select("id")
      .or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%,guardian_email.ilike.%${term}%`)
      .limit(50);
    if (found.error) throw new Error("We couldn't search just now. Please try again.");
    ids = found.data.map((r) => r.id);
    if (ids.length === 0) return [];
  }
  const base = supabaseAdmin.from("cg_child_changes").select(CHANGE_COLS);
  const [changes, programs, teams] = await Promise.all([
    (ids ? base.in("child_id", ids) : base).order("changed_at", { ascending: false }).limit(500),
    supabaseAdmin.from("cg_programs").select("slug, name, short_name"),
    supabaseAdmin.from("cg_teams").select("program_slug, slug, name").limit(2000),
  ]);
  if (changes.error || programs.error || teams.error) throw new Error("We couldn't load the change log. Please try again.");
  const names = {
    programs: programs.data.map((p) => ({ slug: p.slug, name: p.name, shortName: p.short_name })),
    teams: teams.data.map((t) => ({ programSlug: t.program_slug, slug: t.slug, name: t.name })),
  };
  const byChild = new Map<string, CGChildHistory>();
  for (const r of changes.data as ChangeRow[]) {
    const child = r.cg_children;
    if (!child) continue;
    const entry = byChild.get(r.child_id) ?? {
      childId: r.child_id,
      name: `${child.first_name} ${child.last_name}`,
      guardianEmail: child.guardian_email,
      isDemo: child.is_demo !== false,
      entries: [],
    };
    const field = r.field as CGChangeField;
    entry.entries.push({
      what: FIELD_LABEL[r.field] ?? r.field,
      from: changeValueLabel(field, r.old_value, names),
      to: changeValueLabel(field, r.new_value, names),
      source: CG_CHANGE_SOURCE_LABEL[r.source as CGChangeSource] ?? r.source,
      changedAt: r.changed_at,
    });
    byChild.set(r.child_id, entry);
  }
  return [...byChild.values()];
}
