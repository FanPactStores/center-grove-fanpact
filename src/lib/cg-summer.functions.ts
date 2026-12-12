import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadStoreSettings } from "./cg-child-change.server";
import { loadAdminScope } from "./cg-claim.server";
import {
  childHistories,
  designationHistories,
  guardianSetSummerAuto,
  guardianSummerNoThanks,
  guardianSummerSwitch,
  leaguesOffNotices,
  markLeaguesOffNoticesSeen,
  moveLeagueChoices,
  saveLeagueSeason,
  saveStoreSettings,
  schoolMoves,
  summerSwitchCounts,
  type CGChildHistory,
  type CGFamilyHistory,
  type CGLeaguesOffNotice,
  type CGSummerActionResult,
} from "./cg-summer.server";
import { centralDate, isCalendarDate, type CGSchoolMoveCount, type CGStoreSettings } from "./cg-summer";

export type CGStoreSettingsResult = { settings: CGStoreSettings; today: string };

/** Public: whether summer leagues are on, the reminder date and each league's season. Nothing private. */
export const cgStoreSettings = createServerFn({ method: "GET" }).handler(async (): Promise<CGStoreSettingsResult> => {
  return { settings: await loadStoreSettings(), today: centralDate(Date.now()) };
});

const slug = z.string().min(1).max(80);

/** "Switch for the summer" (payout guardian only). */
export const cgSummerSwitch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ childId: z.string().uuid(), leagueSlug: slug, teamSlug: slug.nullable(), auto: z.boolean().optional() }).parse(d),
  )
  .handler(({ data, context }): Promise<CGSummerActionResult> => {
    const { childId, auto, ...choice } = data;
    return guardianSummerSwitch(context.userId, childId, auto === undefined ? choice : { ...choice, auto });
  });

/** "No thanks" on the summer reminder. */
export const cgSummerNoThanks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ childId: z.string().uuid() }).parse(d))
  .handler(({ data, context }): Promise<CGSummerActionResult> => guardianSummerNoThanks(context.userId, data.childId));

/** "Do this automatically every summer". */
export const cgSetSummerAuto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ childId: z.string().uuid(), auto: z.boolean() }).parse(d))
  .handler(({ data, context }): Promise<CGSummerActionResult> => guardianSetSummerAuto(context.userId, data.childId, data.auto));

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

async function isFanPactAdmin(context: { supabase: Parameters<typeof loadAdminScope>[0]; userId: string }): Promise<boolean> {
  const scope = await loadAdminScope(context.supabase, context.userId);
  return scope?.all === true;
}

export type CGAdminSettingsResult =
  | { ok: true; settings: CGStoreSettings; year: number; switches: Array<{ slug: string; name: string; children: number }> }
  | { ok: false };

/** FanPact admins: the storefront settings and how many children switched to each league this year (counts only). */
export const cgAdminStoreSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CGAdminSettingsResult> => {
    if (!(await isFanPactAdmin(context))) return { ok: false };
    const [settings, counts] = await Promise.all([loadStoreSettings(), summerSwitchCounts()]);
    return { ok: true, settings, year: counts.year, switches: counts.leagues };
  });

export type CGSaveSettingsResult =
  | { ok: true; moved: { designations: number; children: number } | null }
  | { ok: false };

const dateInput = z.string().refine(isCalendarDate, "Enter a date.");

export const cgSaveStoreSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ leaguesEnabled: z.boolean(), summerReminderDate: dateInput }).parse(d))
  .handler(async ({ data, context }): Promise<CGSaveSettingsResult> => {
    if (!(await isFanPactAdmin(context))) return { ok: false };
    await saveStoreSettings(context.userId, data);
    if (data.leaguesEnabled) return { ok: true, moved: null };
    // Off: league choices move to the defaults. Saving "off" again finishes a run that was cut short.
    try {
      return { ok: true, moved: await moveLeagueChoices() };
    } catch (cause) {
      console.error("[cg] moving league choices failed", cause instanceof Error ? cause.message : cause);
      throw new Error("Leagues are switched off, but we couldn't move every family's league choice. Please save again.");
    }
  });

/** The signed-in family's unseen "summer leagues are no longer on this storefront" notices. */
export const cgLeaguesOffNotices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }): Promise<CGLeaguesOffNotice[]> => leaguesOffNotices(context.userId));

export const cgMarkLeaguesOffNoticesSeen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().regex(/^[cd]:[0-9a-f-]{36}$/)).min(1).max(100) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await markLeaguesOffNoticesSeen(context.userId, data.ids);
    return { ok: true };
  });

export type CGSaveSeasonResult = { ok: true } | { ok: false; reason: "forbidden" | "order" | "league" };

export const cgSaveLeagueSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, seasonStart: dateInput, seasonEnd: dateInput }).parse(d))
  .handler(async ({ data, context }): Promise<CGSaveSeasonResult> => {
    if (!(await isFanPactAdmin(context))) return { ok: false, reason: "forbidden" };
    if (data.seasonEnd < data.seasonStart) return { ok: false, reason: "order" };
    return (await saveLeagueSeason(data)) ? { ok: true } : { ok: false, reason: "league" };
  });

export type CGChangeLogResult =
  | { ok: true; role: "fanpact_admin"; children: CGChildHistory[]; families: CGFamilyHistory[]; moves: CGSchoolMoveCount[] }
  /** A school admin gets counts for their own school only: never a name, nothing about leagues. */
  | { ok: true; role: "school_admin"; moves: CGSchoolMoveCount[] }
  | { ok: false };

export const cgChangeLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ search: z.string().max(120).default("") }).parse(d))
  .handler(async ({ data, context }): Promise<CGChangeLogResult> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!scope) return { ok: false };
    if (!scope.all) return { ok: true, role: "school_admin", moves: await schoolMoves(scope.schools) };
    const { data: schools, error } = await context.supabase.from("cg_programs").select("slug").eq("kind", "school").order("name");
    if (error) throw new Error("We couldn't load the schools. Please try again.");
    const [children, families, moves] = await Promise.all([
      childHistories(data.search),
      designationHistories(data.search),
      schoolMoves(schools.map((s) => s.slug)),
    ]);
    return { ok: true, role: "fanpact_admin", children, families, moves };
  });
