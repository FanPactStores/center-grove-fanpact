// Server-only: summer switches, the daily automatic run, storefront settings
// writes and the change log reads. Uses the admin client, so every caller must
// have verified who is asking first.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { CHILD_COLS, toChild } from "./cg-account.server";
import type { CGChildDTO } from "./cg-account-shared";
import { CG_STORE_ID, applyChildChange, loadStoreSettings, shareRowToState } from "./cg-child-change.server";
import { CGEF_NAME } from "./cg-account-shared";
import { isDemoEmail } from "./cg-demo";
import {
  CG_LEAGUES_OFF_NOTE,
  centralDate,
  changeSourceLabel,
  designationValueLabel,
  leaguesOffNotice,
  runLeaguesOff,
  changeValueLabel,
  childChangeEntries,
  dateYear,
  leagueSwitchCounts,
  runAutomaticSummerChanges,
  schoolMoveCounts,
  summerNoThanks,
  summerSwitch,
  type CGChangeField,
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

/**
 * "Summer youth leagues on this storefront" was switched off: every family
 * designation and every child's 20% that points to a league moves to the
 * default, logged as "automatic - leagues turned off". Orders are not touched.
 */
export async function moveLeagueChoices(): Promise<{ designations: number; children: number }> {
  const leagues = await supabaseAdmin.from("cg_programs").select("slug").eq("kind", "league");
  if (leagues.error) throw new Error(`loading leagues failed: ${leagues.error.message}`);
  return runLeaguesOff(
    {
      designations: async () => {
        const { data, error } = await supabaseAdmin
          .from("cg_designations")
          .select("user_id, type, target_id")
          .in("type", ["program", "team"])
          .limit(20000);
        if (error) throw new Error(`loading designations failed: ${error.message}`);
        return data.map((r) => ({ userId: r.user_id, type: r.type, targetId: r.target_id }));
      },
      moveDesignation: async (userId, old, note) => {
        const { data, error } = await supabaseAdmin.rpc("cg_leagues_off_move_designation", {
          _user: userId,
          _old_type: old.type,
          _old_target: old.targetId,
          _note: note,
        });
        if (error) throw new Error(`moving a designation failed: ${error.message}`);
        return data === true;
      },
      children: async () => {
        const { data, error } = await supabaseAdmin
          .from("cg_children")
          .select(SHARE_COLS)
          .or("summer_league_slug.not.is.null,summer_until.not.is.null,summer_auto.eq.true")
          .limit(20000);
        if (error) throw new Error(`loading children failed: ${error.message}`);
        return data.map((r) => ({ id: r.id, ...shareRowToState(r) }));
      },
      apply: (childId, patch, log) => applyChildChange(childId, patch, log),
    },
    centralDate(Date.now()),
    leagues.data.map((l) => l.slug),
  );
}

export type CGLeaguesOffNotice = {
  /** The log entries this notice stands for; sent back to mark it as seen. */
  ids: string[];
  /** The child whose 20% moved; null when the family's own designation moved. */
  childId: string | null;
  text: string;
};

const DESIGNATION_ID = "d:";
const CHILD_ID = "c:";

/** The moves this account has not been told about yet: its own designation, and children it is the payout guardian of. */
export async function leaguesOffNotices(userId: string): Promise<CGLeaguesOffNotice[]> {
  const [own, kids] = await Promise.all([
    supabaseAdmin
      .from("cg_designation_changes")
      .select("id")
      .eq("user_id", userId)
      .eq("note", CG_LEAGUES_OFF_NOTE)
      .is("seen_at", null)
      .limit(50),
    supabaseAdmin
      .from("cg_child_changes")
      .select("id, child_id, new_value, cg_children!inner(guardian_user_id)")
      .eq("cg_children.guardian_user_id", userId)
      .eq("field", "share")
      .eq("note", CG_LEAGUES_OFF_NOTE)
      .is("seen_at", null)
      .order("changed_at", { ascending: false })
      .limit(50),
  ]);
  if (own.error || kids.error) throw new Error("We couldn't load your notices. Please try again.");
  const notices: CGLeaguesOffNotice[] = [];
  if (own.data.length > 0) {
    notices.push({ ids: own.data.map((r) => `${DESIGNATION_ID}${r.id}`), childId: null, text: leaguesOffNotice(CGEF_NAME) });
  }
  if (kids.data.length > 0) {
    const [programs, teams] = await Promise.all([
      supabaseAdmin.from("cg_programs").select("slug, name, short_name"),
      supabaseAdmin.from("cg_teams").select("program_slug, slug, name").limit(2000),
    ]);
    if (programs.error || teams.error) throw new Error("We couldn't load your notices. Please try again.");
    const names = {
      programs: programs.data.map((p) => ({ slug: p.slug, name: p.name, shortName: p.short_name })),
      teams: teams.data.map((t) => ({ programSlug: t.program_slug, slug: t.slug, name: t.name })),
    };
    for (const row of kids.data) {
      const id = `${CHILD_ID}${row.id}`;
      // Newest first: an older move of the same child joins the newest notice.
      const existing = notices.find((n) => n.childId === row.child_id);
      if (existing) {
        existing.ids.push(id);
        continue;
      }
      const choice =
        !row.new_value || row.new_value === "none" ? CGEF_NAME : changeValueLabel("share", row.new_value, names);
      notices.push({ ids: [id], childId: row.child_id, text: leaguesOffNotice(choice) });
    }
  }
  return notices;
}

/** The notices were shown: they are not shown again. Only this account's own entries can be marked. */
export async function markLeaguesOffNoticesSeen(userId: string, ids: string[]): Promise<void> {
  const now = new Date().toISOString();
  const own = ids.filter((i) => i.startsWith(DESIGNATION_ID)).map((i) => i.slice(DESIGNATION_ID.length));
  const kids = ids.filter((i) => i.startsWith(CHILD_ID)).map((i) => i.slice(CHILD_ID.length));
  if (own.length > 0) {
    const { error } = await supabaseAdmin
      .from("cg_designation_changes")
      .update({ seen_at: now })
      .in("id", own)
      .eq("user_id", userId)
      .is("seen_at", null);
    if (error) throw new Error("We couldn't save that right now. Please try again.");
  }
  if (kids.length > 0) {
    const mine = await supabaseAdmin.from("cg_children").select("id").eq("guardian_user_id", userId);
    if (mine.error) throw new Error("We couldn't save that right now. Please try again.");
    if (mine.data.length === 0) return;
    const { error } = await supabaseAdmin
      .from("cg_child_changes")
      .update({ seen_at: now })
      .in("id", kids)
      .in("child_id", mine.data.map((c) => c.id))
      .is("seen_at", null);
    if (error) throw new Error("We couldn't save that right now. Please try again.");
  }
}

type ChangeRow = {
  child_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  source: string;
  note: string | null;
  changed_at: string;
  cg_children: { first_name: string; last_name: string; guardian_email: string; is_demo: boolean | null } | null;
};

const CHANGE_COLS =
  "child_id, field, old_value, new_value, source, note, changed_at, cg_children(first_name, last_name, guardian_email, is_demo)";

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
      source: changeSourceLabel(r.source, r.note),
      changedAt: r.changed_at,
    });
    byChild.set(r.child_id, entry);
  }
  return [...byChild.values()];
}

export type CGFamilyHistory = {
  userId: string;
  email: string;
  isDemo: boolean;
  entries: Array<{ what: string; from: string; to: string; source: string; changedAt: string }>;
};

/**
 * FanPact admins only: logged moves of a family's designation, newest first,
 * grouped per family. `search` matches the account's email. A designated student is never named.
 */
export async function designationHistories(search: string): Promise<CGFamilyHistory[]> {
  const [changes, programs, teams] = await Promise.all([
    supabaseAdmin
      .from("cg_designation_changes")
      .select("user_id, old_type, old_target, new_type, new_target, source, note, changed_at")
      .order("changed_at", { ascending: false })
      .limit(500),
    supabaseAdmin.from("cg_programs").select("slug, name, short_name, kind"),
    supabaseAdmin.from("cg_teams").select("program_slug, slug, name").limit(2000),
  ]);
  if (changes.error || programs.error || teams.error) throw new Error("We couldn't load the change log. Please try again.");
  const names = {
    programs: programs.data.map((p) => ({ slug: p.slug, name: p.name, shortName: p.short_name, kind: p.kind })),
    teams: teams.data.map((t) => ({ programSlug: t.program_slug, slug: t.slug, name: t.name })),
  };
  const byFamily = new Map<string, CGFamilyHistory>();
  for (const r of changes.data) {
    const entry = byFamily.get(r.user_id) ?? { userId: r.user_id, email: "", isDemo: true, entries: [] };
    entry.entries.push({
      what: "Designation",
      from: designationValueLabel(r.old_type, r.old_target, names),
      to: designationValueLabel(r.new_type, r.new_target, names),
      source: changeSourceLabel(r.source, r.note),
      changedAt: r.changed_at,
    });
    byFamily.set(r.user_id, entry);
  }
  // The account's email, for the 100 most recently changed families.
  const families = [...byFamily.values()].slice(0, 100);
  await Promise.all(
    families.map(async (family) => {
      const { data, error } = await supabaseAdmin.auth.admin.getUserById(family.userId);
      const email = error ? null : (data.user?.email ?? null);
      family.email = email ?? "Account removed";
      // Unknown counts as demo, like everywhere else.
      family.isDemo = email === null || isDemoEmail(email);
    }),
  );
  const term = search.trim().toLowerCase();
  return term ? families.filter((f) => f.email.toLowerCase().includes(term)) : families;
}
