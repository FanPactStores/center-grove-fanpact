import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  CGEF_NAME,
  CGEF_SLUG,
  splitTeamKey,
  type CGChildDTO,
  type CGChildStatus,
  type CGDesignationDTO,
  type CGDesignationType,
  type CGVerifiedVia,
} from "./cg-account-shared";
import { cgAdminRoleQuery } from "./cg-admin-role";
import type { CGPersonLike } from "./cg-designation";
import { CG_GENERAL_SLUG, CG_STUDENT_ONLY_SLUG, gradeLabel, schoolShareLabel } from "./cg-schools";
import { cgMyStudents } from "./cg-students.functions";
import { activeSummerLeague, type CGStoreSettings } from "./cg-summer";
import type { CGStudentDTO } from "./cg-students";
import { cgActivityDisplayName } from "../data/center-grove-schools";

export { CGEF_NAME };

export type CGCatalog = {
  /** Schools and summer youth leagues share one list; `kind` tells them apart. */
  programs: Array<{ slug: string; name: string; shortName: string; kind: "school" | "league"; level: string | null }>;
  /** League teams and school activities (activities carry a category). */
  teams: Array<{ programSlug: string; slug: string; name: string; ageGroup: string; category: string | null }>;
};

const LEVEL_ORDER: Record<string, number> = { high: 0, middle: 1, elementary: 2 };

/** Active Center Grove schools, leagues, teams and activities (signed-in users only). */
export const cgCatalogQuery = queryOptions({
  queryKey: ["cg", "catalog"],
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<CGCatalog> => {
    const [programs, teams] = await Promise.all([
      supabase.from("cg_programs").select("slug, name, short_name, kind, level").eq("active", true).order("name"),
      supabase
        .from("cg_teams")
        .select("program_slug, slug, name, age_group, category")
        .eq("active", true)
        .order("name")
        .limit(1000),
    ]);
    if (programs.error) throw new Error(programs.error.message);
    if (teams.error) throw new Error(teams.error.message);
    const activePrograms = new Set(programs.data.map((p) => p.slug));
    const schoolSlugs = new Set(programs.data.filter((p) => p.kind === "school").map((p) => p.slug));
    return {
      programs: programs.data
        // The foundation is its own payee, not a school or league to browse.
        .filter((p) => p.kind === "school" || p.kind === "league")
        .map((p) => ({
          slug: p.slug,
          name: p.name,
          shortName: p.short_name,
          kind: p.kind === "school" ? ("school" as const) : ("league" as const),
          level: p.level,
        }))
        .sort((a, b) => (LEVEL_ORDER[a.level ?? ""] ?? 9) - (LEVEL_ORDER[b.level ?? ""] ?? 9) || a.name.localeCompare(b.name)),
      teams: teams.data
        .filter((t) => activePrograms.has(t.program_slug))
        .map((t) => ({
          programSlug: t.program_slug,
          slug: t.slug,
          name: schoolSlugs.has(t.program_slug) ? cgActivityDisplayName(t.program_slug, t.slug, t.name) : t.name,
          ageGroup: t.age_group,
          category: t.category,
        }))
        // General always leads a school's activities.
        .sort((a, b) => Number(b.slug === CG_GENERAL_SLUG) - Number(a.slug === CG_GENERAL_SLUG)),
    };
  },
});

export type CGMe = {
  userId: string;
  email: string;
  firstName: string;
  children: CGChildDTO[];
  /** Students of other families this account supports, re-checked on every load. Only "Alex T." and what the guardian allows. */
  students: CGStudentDTO[];
  designation: CGDesignationDTO | null;
  /** The account has chosen who it supports at least once (set by the database, never by the browser). */
  designationChosen: boolean;
};

/** The family's own children and the students this account supports, as the designation rules need them. */
export function mePeople(me: Pick<CGMe, "children" | "students">): CGPersonLike[] {
  return [
    ...me.children.map((c) => ({ id: c.id, firstName: c.firstName, status: c.status })),
    ...me.students.map((s) => ({ id: s.id, firstName: s.firstName, status: "verified", label: s.label })),
  ];
}

/** Live admin check for the signed-in account; see cgAdminRoleQuery for the freshness rules. */
export const cgMyAdminRoleQuery = (userId: string) =>
  cgAdminRoleQuery(userId, async (id) => {
    const { data, error } = await supabase.rpc("has_role", { _user_id: id, _role: "admin" });
    if (error) throw new Error("We couldn't check your access just now. Please try again.");
    return data === true;
  });

export type CGMyAdminScope = { isAdmin: boolean; schools: string[] };

/**
 * Live "what may this account manage?" check: FanPact admin, and the schools it
 * is a school admin of. Same freshness rules as cgMyAdminRoleQuery: per account,
 * never cached, and a failed check is an error. Display only.
 */
export const cgMyAdminScopeQuery = (userId: string) =>
  queryOptions({
    queryKey: ["cg", "admin-scope", userId],
    queryFn: async (): Promise<CGMyAdminScope> => {
      const [role, schools] = await Promise.all([
        supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
        supabase.rpc("cg_my_admin_schools"),
      ]);
      if (role.error || schools.error) throw new Error("We couldn't check your access just now. Please try again.");
      return { isAdmin: role.data === true, schools: schools.data ?? [] };
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });

/** The signed-in guardian's own account data. */
export const cgMeQuery = queryOptions({
  queryKey: ["cg", "me"],
  queryFn: async (): Promise<CGMe> => {
    const { data: auth } = await supabase.auth.getUser();
    const user = auth.user;
    if (!user) throw new Error("Please sign in again.");
    // Children this account joined as an additional guardian.
    const joined = await supabase.from("cg_child_guardians").select("child_id").eq("user_id", user.id);
    if (joined.error) throw new Error(joined.error.message);
    const joinedIds = joined.data.map((r) => r.child_id);
    const childRows = supabase
      .from("cg_children")
      .select("id, first_name, last_name, status, school_slug, grade, activities, share_activity_slug, school_confirmed_at, search_consent, support_code, guardian_user_id, verified_via, code_school_slug, recheck_requested_at, summer_league_slug, summer_team_slug, summer_until, summer_auto, summer_answered_year");
    const [children, designation, students, chosen] = await Promise.all([
      // Admins can read every child; the dashboard only ever shows the guardian's own.
      (joinedIds.length > 0
        ? childRows.or(`guardian_user_id.eq.${user.id},id.in.(${joinedIds.join(",")})`)
        : childRows.eq("guardian_user_id", user.id)
      ).order("created_at", { ascending: true }),
      supabase.from("cg_designations").select("type, target_id").eq("user_id", user.id).maybeSingle(),
      // Optional: a failed read hides the saved students instead of breaking the account.
      cgMyStudents().catch((): CGStudentDTO[] => []),
      supabase.from("cg_account_flags").select("user_id").eq("user_id", user.id).maybeSingle(),
    ]);
    if (chosen.error) throw new Error(chosen.error.message);
    if (children.error) throw new Error(children.error.message);
    if (designation.error) throw new Error(designation.error.message);
    const meta: Record<string, unknown> = user.user_metadata ?? {};
    const first = meta["first_name"];
    return {
      userId: user.id,
      email: user.email ?? "",
      firstName: typeof first === "string" ? first : "",
      children: children.data.map((r) => ({
        id: r.id,
        firstName: r.first_name,
        lastName: r.last_name,
        status: r.status as CGChildStatus,
        schoolSlug: r.school_slug,
        grade: r.grade,
        activities: r.activities ?? [],
        shareActivitySlug: r.share_activity_slug,
        schoolConfirmedAt: r.school_confirmed_at,
        searchConsent: r.search_consent,
        supportCode: r.support_code,
        payoutGuardian: r.guardian_user_id === user.id,
        verifiedVia: r.status === "verified" ? (r.verified_via as CGVerifiedVia | null) : null,
        codeSchoolSlug: r.code_school_slug,
        recheck: r.status === "pending" && r.recheck_requested_at !== null,
        summerLeagueSlug: r.summer_league_slug,
        summerTeamSlug: r.summer_team_slug,
        summerUntil: r.summer_until,
        summerAuto: r.summer_auto,
        summerAnsweredYear: r.summer_answered_year,
      })),
      students,
      designation: designation.data
        ? { type: designation.data.type as CGDesignationType, targetId: designation.data.target_id }
        : null,
      designationChosen: chosen.data !== null || designation.data !== null,
    };
  },
});

export const catalogSchools = (catalog: CGCatalog) => catalog.programs.filter((p) => p.kind === "school");
export const catalogLeagues = (catalog: CGCatalog) => catalog.programs.filter((p) => p.kind === "league");
export const programTeams = (catalog: CGCatalog, programSlug: string) =>
  catalog.teams.filter((t) => t.programSlug === programSlug);

/** A league team as "Majors · Baseball", or a school activity as "CGHS · Football". */
export function teamLabel(catalog: CGCatalog, programSlug: string | null, teamSlug: string | null): string | null {
  if (!programSlug || !teamSlug) return null;
  const team = catalog.teams.find((t) => t.programSlug === programSlug && t.slug === teamSlug);
  const program = catalog.programs.find((p) => p.slug === programSlug);
  if (!team || !program) return null;
  if (program.kind === "school") return schoolShareLabel(program, team);
  return `${team.name} · ${program.shortName}`;
}

/** "Center Grove High School · Grade 10", or a prompt while the school is not chosen. */
export function childSchoolLabel(catalog: CGCatalog, child: Pick<CGChildDTO, "schoolSlug" | "grade">): string {
  const school = catalog.programs.find((p) => p.slug === child.schoolSlug && p.kind === "school");
  if (!school) return "School not chosen yet";
  return child.grade ? `${school.name} · ${gradeLabel(child.grade)}` : school.name;
}

/** Where a designated child's school share (20%) goes; the foundation for a Student-only child or until a school is chosen. */
export function childShareLabel(
  catalog: CGCatalog,
  child: Pick<CGChildDTO, "schoolSlug" | "shareActivitySlug"> &
    Partial<Pick<CGChildDTO, "summerLeagueSlug" | "summerTeamSlug" | "summerUntil">>,
  /** Pass today's date and the storefront settings so a summer switch is shown while it lasts. */
  summer?: { today: string; settings: CGStoreSettings },
): string {
  const league = summer
    ? activeSummerLeague(
        {
          summerLeagueSlug: child.summerLeagueSlug ?? null,
          summerTeamSlug: child.summerTeamSlug ?? null,
          summerUntil: child.summerUntil ?? null,
        },
        summer.today,
        summer.settings,
      )
    : null;
  if (league) {
    return (
      teamLabel(catalog, league.leagueSlug, league.teamSlug) ??
      catalog.programs.find((p) => p.slug === league.leagueSlug)?.name ??
      summer?.settings.leagues.find((l) => l.slug === league.leagueSlug)?.name ??
      CGEF_NAME
    );
  }
  const school = catalog.programs.find((p) => p.slug === child.schoolSlug && p.kind === "school");
  if (!school || child.shareActivitySlug === CG_STUDENT_ONLY_SLUG) return CGEF_NAME;
  const own = programTeams(catalog, school.slug);
  const activity =
    own.find((t) => t.slug === (child.shareActivitySlug || CG_GENERAL_SLUG)) ??
    own.find((t) => t.slug === CG_GENERAL_SLUG) ??
    null;
  return schoolShareLabel(school, activity);
}

export function describeDesignation(
  designation: CGDesignationDTO | null,
  catalog: CGCatalog,
  children: CGChildDTO[],
  students: CGStudentDTO[] = [],
): string {
  if (!designation || designation.type === "alliance" || !designation.targetId) return CGEF_NAME;
  if (designation.type === "program") {
    if (designation.targetId === CGEF_SLUG) return CGEF_NAME;
    const program = catalog.programs.find((p) => p.slug === designation.targetId);
    if (!program) return CGEF_NAME;
    return program.kind === "school" ? schoolShareLabel(program, null) : program.name;
  }
  if (designation.type === "team") {
    const parts = splitTeamKey(designation.targetId);
    if (!parts) return CGEF_NAME;
    return teamLabel(catalog, parts.programSlug, parts.teamSlug) ?? CGEF_NAME;
  }
  const child = children.find((c) => c.id === designation.targetId);
  if (child) return `${child.firstName} ${child.lastName}`;
  return students.find((s) => s.id === designation.targetId)?.label ?? CGEF_NAME;
}
