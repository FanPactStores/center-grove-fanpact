import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  splitTeamKey,
  teamKey,
  type CGChildDTO,
  type CGChildStatus,
  type CGDesignationDTO,
  type CGDesignationType,
} from "./cg-account-shared";
import { cgAdminRoleQuery } from "./cg-admin-role";

export type CGCatalog = {
  programs: Array<{ slug: string; name: string; shortName: string }>;
  teams: Array<{ programSlug: string; slug: string; name: string; ageGroup: string }>;
};

/** Active Center Grove programs and teams (signed-in users only). */
export const cgCatalogQuery = queryOptions({
  queryKey: ["cg", "catalog"],
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<CGCatalog> => {
    const [programs, teams] = await Promise.all([
      supabase.from("cg_programs").select("slug, name, short_name").eq("active", true).order("name"),
      supabase
        .from("cg_teams")
        .select("program_slug, slug, name, age_group")
        .eq("active", true)
        .order("name"),
    ]);
    if (programs.error) throw new Error(programs.error.message);
    if (teams.error) throw new Error(teams.error.message);
    const activePrograms = new Set(programs.data.map((p) => p.slug));
    return {
      programs: programs.data.map((p) => ({ slug: p.slug, name: p.name, shortName: p.short_name })),
      teams: teams.data
        .filter((t) => activePrograms.has(t.program_slug))
        .map((t) => ({ programSlug: t.program_slug, slug: t.slug, name: t.name, ageGroup: t.age_group })),
    };
  },
});

export type CGMe = {
  userId: string;
  email: string;
  firstName: string;
  children: CGChildDTO[];
  designation: CGDesignationDTO | null;
};

/** Live admin check for the signed-in account; see cgAdminRoleQuery for the freshness rules. */
export const cgMyAdminRoleQuery = (userId: string) =>
  cgAdminRoleQuery(userId, async (id) => {
    const { data, error } = await supabase.rpc("has_role", { _user_id: id, _role: "admin" });
    if (error) throw new Error("We couldn't check your access just now. Please try again.");
    return data === true;
  });

/** The signed-in guardian's own account data. */
export const cgMeQuery = queryOptions({
  queryKey: ["cg", "me"],
  queryFn: async (): Promise<CGMe> => {
    const { data: auth } = await supabase.auth.getUser();
    const user = auth.user;
    if (!user) throw new Error("Please sign in again.");
    const [children, designation] = await Promise.all([
      supabase
        .from("cg_children")
        .select("id, first_name, last_name, program_slug, team_slug, status")
        // Admins can read every child; the dashboard only ever shows the guardian's own.
        .eq("guardian_user_id", user.id)
        .order("created_at", { ascending: true }),
      supabase.from("cg_designations").select("type, target_id").eq("user_id", user.id).maybeSingle(),
    ]);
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
        programSlug: r.program_slug,
        teamSlug: r.team_slug,
        status: r.status as CGChildStatus,
      })),
      designation: designation.data
        ? { type: designation.data.type as CGDesignationType, targetId: designation.data.target_id }
        : null,
    };
  },
});

export const ALLIANCE_FUND_NAME = "Center Grove Community Alliance Fund";

export function teamLabel(
  catalog: CGCatalog,
  programSlug: string | null,
  teamSlug: string | null,
): string {
  if (!programSlug || !teamSlug) return "Student only";
  const team = catalog.teams.find((t) => t.programSlug === programSlug && t.slug === teamSlug);
  const program = catalog.programs.find((p) => p.slug === programSlug);
  if (!team) return "Student only";
  return program ? `${team.name} · ${program.shortName}` : team.name;
}

export function childTeamKey(child: CGChildDTO): string {
  return child.programSlug && child.teamSlug ? teamKey(child.programSlug, child.teamSlug) : "";
}

export function describeDesignation(
  designation: CGDesignationDTO | null,
  catalog: CGCatalog,
  children: CGChildDTO[],
): string {
  if (!designation || designation.type === "alliance" || !designation.targetId) return ALLIANCE_FUND_NAME;
  if (designation.type === "program") {
    return catalog.programs.find((p) => p.slug === designation.targetId)?.name ?? ALLIANCE_FUND_NAME;
  }
  if (designation.type === "team") {
    const parts = splitTeamKey(designation.targetId);
    if (!parts) return ALLIANCE_FUND_NAME;
    const label = teamLabel(catalog, parts.programSlug, parts.teamSlug);
    return label === "Student only" ? ALLIANCE_FUND_NAME : label;
  }
  const child = children.find((c) => c.id === designation.targetId);
  return child ? `${child.firstName} ${child.lastName}` : ALLIANCE_FUND_NAME;
}
