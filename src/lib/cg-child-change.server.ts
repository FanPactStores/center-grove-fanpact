// Server-only: the storefront settings, and the one way a child's school,
// grade or 20% target is changed together with its change log entries.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  CG_DEFAULT_REMINDER_DATE,
  type CGChangeEntry,
  type CGChildShare,
  type CGChildSharePatch,
  type CGStoreSettings,
} from "./cg-summer";

export const CG_STORE_ID = "center-grove";

/** The leagues switch, the reminder date and each league's season. Throws when it can't be read. */
export async function loadStoreSettings(): Promise<CGStoreSettings> {
  const [row, leagues] = await Promise.all([
    supabaseAdmin
      .from("cg_store_settings")
      .select("leagues_enabled, summer_reminder_date")
      .eq("store_id", CG_STORE_ID)
      .maybeSingle(),
    supabaseAdmin
      .from("cg_programs")
      .select("slug, name, short_name, season_start, season_end")
      .eq("kind", "league")
      .eq("active", true)
      .order("name"),
  ]);
  if (row.error || leagues.error) throw new Error("We couldn't load the storefront settings. Please try again.");
  return {
    // No row yet: the Center Grove default is on.
    leaguesEnabled: row.data ? row.data.leagues_enabled : true,
    summerReminderDate: row.data?.summer_reminder_date ?? CG_DEFAULT_REMINDER_DATE,
    leagues: leagues.data.map((l) => ({
      slug: l.slug,
      name: l.name,
      shortName: l.short_name,
      seasonStart: l.season_start,
      seasonEnd: l.season_end,
    })),
  };
}

const COLUMN: Record<keyof CGChildShare, string> = {
  schoolSlug: "school_slug",
  grade: "grade",
  shareActivitySlug: "share_activity_slug",
  summerLeagueSlug: "summer_league_slug",
  summerTeamSlug: "summer_team_slug",
  summerUntil: "summer_until",
  summerAuto: "summer_auto",
  summerAnsweredYear: "summer_answered_year",
};

export function shareRowToState(row: {
  school_slug: string | null;
  grade: string | null;
  share_activity_slug: string;
  summer_league_slug: string | null;
  summer_team_slug: string | null;
  summer_until: string | null;
  summer_auto: boolean;
  summer_answered_year: number | null;
}): CGChildShare {
  return {
    schoolSlug: row.school_slug,
    grade: row.grade,
    shareActivitySlug: row.share_activity_slug,
    summerLeagueSlug: row.summer_league_slug,
    summerTeamSlug: row.summer_team_slug,
    summerUntil: row.summer_until,
    summerAuto: row.summer_auto,
    summerAnsweredYear: row.summer_answered_year,
  };
}

type Json = string | number | boolean | null | string[];

/**
 * Saves a change to a child and its log entries in one step (all or nothing).
 * `extra` holds other columns saved with it (activities, confirmation and verification fields).
 * The caller must already have checked who is asking.
 */
export async function applyChildChange(
  childId: string,
  patch: CGChildSharePatch,
  log: CGChangeEntry[],
  extra: Record<string, Json> = {},
): Promise<void> {
  const columns: Record<string, Json> = { ...extra };
  for (const [key, value] of Object.entries(patch)) {
    const column = COLUMN[key as keyof CGChildShare];
    if (column && value !== undefined) columns[column] = value;
  }
  const { data, error } = await supabaseAdmin.rpc("cg_apply_child_change", {
    _child: childId,
    _patch: columns,
    _log: log.map((e) => ({
      field: e.field,
      old_value: e.oldValue,
      new_value: e.newValue,
      source: e.source,
      actor_user_id: e.actorUserId ?? "",
      note: e.note ?? "",
    })),
  });
  if (error || data !== true) throw new Error(`saving the child failed: ${error?.message ?? "no such child"}`);
}
