/**
 * Center Grove: one designation everywhere.
 *
 * A shopper's choice exists in two shapes: the browser's everyday designation
 * (shown in the green bar, used by everyday orders) and the account's saved
 * choice (cg_designations, used by Pantry Drive orders). These pure rules
 * translate between the two, decide what happens on sign-in, and make a
 * signed-in Designate change both. No database or browser APIs in here.
 */
import { CG_ORGS, type CGOrg, type CGTeam } from "../data/center-grove-orgs";
import { CG_SCHOOLS, cgGeneralFundName, type CGActivity, type CGSchool } from "../data/center-grove-schools";
import { ALLIANCE_FUND_NAME, splitTeamKey, teamKey, type CGDesignationDTO } from "./cg-account-shared";
import type { Designation } from "./designation";

const GENERAL_SLUG = "general";
const CHILD_CODE_PREFIX = "CGCA-CHILD:";

export const CG_GENERAL_DESIGNATION: Designation = {
  kind: "general",
  name: ALLIANCE_FUND_NAME,
  code: "CENTER-GROVE-GENERAL",
};

/** Everyday designation for a whole school: its General Fund. */
export function cgSchoolDesignation(school: CGSchool): Designation {
  return { kind: "team", name: cgGeneralFundName(school.slug), subtitle: school.name, code: school.designationCode };
}

/** Everyday designation for one activity of a school. */
export function cgActivityDesignation(school: CGSchool, activity: CGActivity): Designation {
  if (activity.slug === GENERAL_SLUG) return { ...cgSchoolDesignation(school), code: activity.designationCode };
  return { kind: "team", name: `${school.shortName} · ${activity.name}`, subtitle: school.name, code: activity.designationCode };
}

/** Everyday designation for a whole summer youth league. */
export function cgLeagueDesignation(org: CGOrg): Designation {
  return { kind: "team", name: org.name, subtitle: "Summer youth league", code: org.designationCode };
}

/** Everyday designation for one league team. */
export function cgTeamDesignation(org: CGOrg, team: CGTeam): Designation {
  return { kind: "team", name: `${team.name} (${team.ageGroup})`, subtitle: org.shortName, code: team.designationCode };
}

export function cgChildSplitLabel(firstName: string): string {
  return `80% to ${firstName}, 20% to ${firstName}'s school`;
}

/** The child option in the Designate dialog. */
export function cgChildSupportLabel(firstName: string): string {
  return `Support ${firstName} - ${cgChildSplitLabel(firstName)}`;
}

/** A family's own child, as shown in their own green bar (never to anyone else). */
export function cgChildDesignation(child: { id: string; firstName: string }): Designation {
  return {
    kind: "team",
    name: child.firstName,
    subtitle: cgChildSplitLabel(child.firstName),
    code: `${CHILD_CODE_PREFIX}${child.id}`,
  };
}

export function isCGChildDesignation(d: Designation): boolean {
  return d.code.startsWith(CHILD_CODE_PREFIX);
}

let codeIndex: Map<string, CGDesignationDTO> | null = null;
function choicesByCode(): Map<string, CGDesignationDTO> {
  if (codeIndex) return codeIndex;
  const index = new Map<string, CGDesignationDTO>();
  for (const school of CG_SCHOOLS) {
    index.set(school.designationCode, { type: "program", targetId: school.slug });
    for (const activity of school.activities) {
      // "General" is the whole school.
      index.set(
        activity.designationCode,
        activity.slug === GENERAL_SLUG
          ? { type: "program", targetId: school.slug }
          : { type: "team", targetId: teamKey(school.slug, activity.slug) },
      );
    }
  }
  for (const org of CG_ORGS) {
    index.set(org.designationCode, { type: "program", targetId: org.slug });
    for (const team of org.teams) index.set(team.designationCode, { type: "team", targetId: teamKey(org.slug, team.slug) });
  }
  codeIndex = index;
  return index;
}

/** The account choice a browser designation stands for; null when it is not a Center Grove choice we know. */
export function cgChoiceFromDesignation(d: Designation): CGDesignationDTO | null {
  if (d.kind === "general") return { type: "alliance", targetId: null };
  if (isCGChildDesignation(d)) {
    const id = d.code.slice(CHILD_CODE_PREFIX.length);
    return id ? { type: "child", targetId: id } : null;
  }
  return choicesByCode().get(d.code) ?? null;
}

type ChildLike = { id: string; firstName: string; status: string };

/** The browser designation for an account choice; anything unknown reads as the Alliance fund. */
export function cgDesignationFromChoice(choice: CGDesignationDTO | null, children: ChildLike[]): Designation {
  if (!choice || choice.type === "alliance" || !choice.targetId) return CG_GENERAL_DESIGNATION;
  if (choice.type === "child") {
    const child = children.find((c) => c.id === choice.targetId && c.status !== "rejected");
    return child ? cgChildDesignation(child) : CG_GENERAL_DESIGNATION;
  }
  if (choice.type === "program") {
    const school = CG_SCHOOLS.find((s) => s.slug === choice.targetId);
    if (school) return cgSchoolDesignation(school);
    const org = CG_ORGS.find((o) => o.slug === choice.targetId);
    return org ? cgLeagueDesignation(org) : CG_GENERAL_DESIGNATION;
  }
  const parts = splitTeamKey(choice.targetId);
  if (!parts) return CG_GENERAL_DESIGNATION;
  const school = CG_SCHOOLS.find((s) => s.slug === parts.programSlug);
  if (school) {
    const activity = school.activities.find((a) => a.slug === parts.teamSlug);
    return activity ? cgActivityDesignation(school, activity) : CG_GENERAL_DESIGNATION;
  }
  const org = CG_ORGS.find((o) => o.slug === parts.programSlug);
  const team = org?.teams.find((t) => t.slug === parts.teamSlug);
  return org && team ? cgTeamDesignation(org, team) : CG_GENERAL_DESIGNATION;
}

/**
 * A designation as it should be shown today: a choice saved in a browser before a
 * rename keeps its code, so its name is rebuilt from the current list. A family's
 * child and anything unknown are returned untouched.
 */
export function cgCurrentDesignation(d: Designation): Designation {
  if (d.kind === "general" || isCGChildDesignation(d)) return d;
  const choice = cgChoiceFromDesignation(d);
  if (!choice) return d;
  const fresh = cgDesignationFromChoice(choice, []);
  return fresh.kind === "general" ? d : { ...fresh, code: d.code };
}

/** No saved choice and the Alliance fund are the same choice. */
export function sameCGChoice(a: CGDesignationDTO | null, b: CGDesignationDTO | null): boolean {
  const norm = (c: CGDesignationDTO | null) =>
    !c || c.type === "alliance" || !c.targetId ? "alliance" : `${c.type}:${c.targetId}`;
  return norm(a) === norm(b);
}

export type CGReconcile = "account" | "browser" | "ask";

/**
 * What to do with the two choices once a family is signed in.
 * - Already settled on this browser for this login: the account always wins.
 * - Fresh sign-in, browser holds no choice of its own: the account wins.
 * - Fresh sign-in, the account has never chosen: the browser's choice is saved to the account.
 * - Fresh sign-in, both chose and they differ: ask once.
 */
export function reconcileCGDesignation(input: {
  /** The browser's own choice; null when it only holds the default fund. */
  browser: CGDesignationDTO | null;
  /** The account's saved row; null when the family never chose. */
  account: CGDesignationDTO | null;
  synced: boolean;
}): CGReconcile {
  const { browser, account, synced } = input;
  if (synced || !browser || sameCGChoice(browser, { type: "alliance", targetId: null })) return "account";
  if (!account) return "browser";
  return sameCGChoice(browser, account) ? "account" : "ask";
}

export type CGDesignateResult =
  | { ok: true; saved: "account-and-browser" | "browser" }
  | { ok: false; reason: "unknown" | "invalid_target" };

/**
 * One Designate click. Signed in: the account is saved first and, only when
 * that worked, the everyday (browser) designation follows, so the two never
 * disagree. Signed out: the browser only.
 */
export async function designateCG(
  designation: Designation,
  deps: {
    signedIn: boolean;
    saveAccount: (choice: CGDesignationDTO) => Promise<{ ok: boolean }>;
    setBrowser: (designation: Designation) => void;
  },
): Promise<CGDesignateResult> {
  if (!deps.signedIn) {
    deps.setBrowser(designation);
    return { ok: true, saved: "browser" };
  }
  const choice = cgChoiceFromDesignation(designation);
  if (!choice) return { ok: false, reason: "unknown" };
  const result = await deps.saveAccount(choice);
  if (!result.ok) return { ok: false, reason: "invalid_target" };
  deps.setBrowser(designation);
  return { ok: true, saved: "account-and-browser" };
}
