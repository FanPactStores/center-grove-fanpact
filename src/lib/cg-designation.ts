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
import {
  CGEF_DESIGNATION_CODE,
  CGEF_NAME,
  CGEF_SLUG,
  splitTeamKey,
  teamKey,
  cgChildCanEarn,
  type CGDesignationDTO,
} from "./cg-account-shared";
import type { Designation } from "./designation";
import { designationPointsToLeague } from "./cg-summer";

const GENERAL_SLUG = "general";
const CHILD_CODE_PREFIX = "CGCA-CHILD:";
const STUDENT_CODE_PREFIX = "CGCA-STUDENT:";

/** No designation: contributions go to the Center Grove Education Foundation. */
export const CG_GENERAL_DESIGNATION: Designation = {
  kind: "general",
  name: CGEF_NAME,
  code: "CENTER-GROVE-GENERAL",
};

/** The foundation chosen on purpose (100% there). */
export const CG_CGEF_DESIGNATION: Designation = {
  kind: "team",
  name: CGEF_NAME,
  subtitle: "Supports all Center Grove students",
  code: CGEF_DESIGNATION_CODE,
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

/**
 * A student someone else supports, shown only as "Alex T.". When the supporter
 * came through the family's link or code, the code travels with the choice so
 * the account can join the student on sign-in.
 */
export function cgStudentDesignation(
  student: { id: string; label: string; firstName: string },
  supportCode?: string,
): Designation {
  return {
    kind: "team",
    name: student.label,
    subtitle: cgChildSplitLabel(student.firstName),
    code: `${STUDENT_CODE_PREFIX}${student.id}${supportCode ? `:${supportCode}` : ""}`,
  };
}

export function isCGStudentDesignation(d: Designation): boolean {
  return d.code.startsWith(STUDENT_CODE_PREFIX);
}

function studentParts(d: Designation): { id: string; code: string | null } | null {
  if (!isCGStudentDesignation(d)) return null;
  const [id, code] = d.code.slice(STUDENT_CODE_PREFIX.length).split(":");
  return id ? { id, code: code || null } : null;
}

/** The family code a student choice was made with, if any. */
export function cgSupportCodeOf(d: Designation): string | null {
  return studentParts(d)?.code ?? null;
}

/**
 * Leaves the browser on sign-out: a family's own child, and a student found by
 * name (search is for signed-in accounts only). A student joined through the
 * family's link stays, exactly as it would for a visitor who never signed in.
 */
export function cgClearsOnSignOut(d: Designation): boolean {
  if (isCGChildDesignation(d)) return true;
  return isCGStudentDesignation(d) && cgSupportCodeOf(d) === null;
}

let codeIndex: Map<string, CGDesignationDTO> | null = null;
function choicesByCode(): Map<string, CGDesignationDTO> {
  if (codeIndex) return codeIndex;
  const index = new Map<string, CGDesignationDTO>();
  index.set(CGEF_DESIGNATION_CODE, { type: "program", targetId: CGEF_SLUG });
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
  const student = studentParts(d);
  if (student) return { type: "child", targetId: student.id };
  return choicesByCode().get(d.code) ?? null;
}

/** A family's own child, or (with a label such as "Alex T.") a student this account supports. */
export type CGPersonLike = { id: string; firstName: string; status: string; label?: string; recheck?: boolean };

/** The browser designation for an account choice; anything unknown reads as no designation (the foundation). */
export function cgDesignationFromChoice(choice: CGDesignationDTO | null, children: CGPersonLike[]): Designation {
  if (!choice || choice.type === "alliance" || !choice.targetId) return CG_GENERAL_DESIGNATION;
  if (choice.type === "child") {
    const child = children.find((c) => c.id === choice.targetId && cgChildCanEarn(c));
    if (!child) return CG_GENERAL_DESIGNATION;
    return child.label ? cgStudentDesignation({ ...child, label: child.label }) : cgChildDesignation(child);
  }
  if (choice.type === "program") {
    if (choice.targetId === CGEF_SLUG) return CG_CGEF_DESIGNATION;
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

/** Does this browser designation point to a summer league or a league team? */
export function isCGLeagueDesignation(d: Designation): boolean {
  if (d.kind === "general") return false;
  const choice = cgChoiceFromDesignation(d);
  return choice !== null && designationPointsToLeague(choice, CG_ORGS.map((o) => o.slug));
}

/**
 * Only current, authorized data may supply a display name; browser names are never a fallback.
 * While summer leagues are switched off (`leaguesOff`), a league or league team reads as the foundation.
 */
export function cgCurrentDesignation(
  d: Designation,
  people: CGPersonLike[] = [],
  catalog?: {
    programs: Array<{ slug: string; name: string; shortName: string; kind: "school" | "league" }>;
    teams: Array<{ programSlug: string; slug: string; name: string; ageGroup: string }>;
  },
  options: { leaguesOff?: boolean } = {},
): Designation {
  if (d.kind === "general") return CG_GENERAL_DESIGNATION;
  const choice = cgChoiceFromDesignation(d);
  if (!choice) return CG_GENERAL_DESIGNATION;
  if (options.leaguesOff === true && isCGLeagueDesignation(d)) return CG_GENERAL_DESIGNATION;
  if (choice.type === "child") {
    const person = people.find((p) => p.id === choice.targetId && cgChildCanEarn(p));
    if (!person) return CG_GENERAL_DESIGNATION;
    const fresh = isCGStudentDesignation(d)
      ? person.label ? cgStudentDesignation({ ...person, label: person.label }) : null
      : cgChildDesignation(person);
    return fresh ? { ...fresh, code: d.code } : CG_GENERAL_DESIGNATION;
  }
  if (choice.targetId === CGEF_SLUG) return { ...CG_CGEF_DESIGNATION, code: d.code };
  if (catalog) {
    const parts = choice.type === "team" && choice.targetId ? splitTeamKey(choice.targetId) : null;
    const program = catalog.programs.find((p) => p.slug === (parts?.programSlug ?? choice.targetId));
    if (!program) return CG_GENERAL_DESIGNATION;
    const team = parts ? catalog.teams.find((t) => t.programSlug === program.slug && t.slug === parts.teamSlug) : null;
    if (parts && !team) return CG_GENERAL_DESIGNATION;
    const name = program.kind === "school"
      ? !team || team.slug === GENERAL_SLUG ? cgGeneralFundName(program.slug) : `${program.shortName} · ${team.name}`
      : team ? `${team.name} (${team.ageGroup})` : program.name;
    return {
      kind: "team", name, code: d.code,
      subtitle: program.kind === "school" ? program.name : team ? program.shortName : "Summer youth league",
    };
  }
  const fresh = cgDesignationFromChoice(choice, []);
  return { ...fresh, code: fresh.kind === "general" ? fresh.code : d.code };
}

/** No saved choice and "no designation" are the same choice. */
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
    /** The family code goes along when the choice is a student joined by link or code. */
    saveAccount: (choice: CGDesignationDTO, supportCode?: string) => Promise<{ ok: boolean }>;
    setBrowser: (designation: Designation) => void;
  },
): Promise<CGDesignateResult> {
  if (!deps.signedIn) {
    deps.setBrowser(designation);
    return { ok: true, saved: "browser" };
  }
  const choice = cgChoiceFromDesignation(designation);
  if (!choice) return { ok: false, reason: "unknown" };
  const supportCode = cgSupportCodeOf(designation);
  const result = supportCode ? await deps.saveAccount(choice, supportCode) : await deps.saveAccount(choice);
  if (!result.ok) return { ok: false, reason: "invalid_target" };
  deps.setBrowser(designation);
  return { ok: true, saved: "account-and-browser" };
}
