/**
 * Center Grove schools — client-safe rules shared by the browser, the server
 * and the tests: grades, a child's school choice, the August confirmation,
 * who a drive order's contributions go to, and the school remittance report.
 * No database or browser APIs in here.
 */
import { ALLIANCE_FUND_NAME, splitTeamKey, type CGDesignationType } from "./cg-account-shared";
import { cgActivityDisplayName, cgGeneralFundName } from "../data/center-grove-schools";

export const CG_GRADES = ["K", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"] as const;
export type CGGrade = (typeof CG_GRADES)[number];

export const CG_LEVEL_GRADES: Record<string, readonly CGGrade[]> = {
  elementary: ["K", "1", "2", "3", "4", "5"],
  middle: ["6", "7", "8"],
  high: ["9", "10", "11", "12"],
};

export const CG_GENERAL_SLUG = "general";

export function gradeLabel(grade: string | null): string {
  if (!grade) return "";
  return grade === "K" ? "Kindergarten" : `Grade ${grade}`;
}

/** The grades a school of this level teaches (every grade when the level is unknown). */
export function gradesForLevel(level: string | null): readonly CGGrade[] {
  return (level ? CG_LEVEL_GRADES[level] : undefined) ?? CG_GRADES;
}

/** The rows of cg_programs / cg_teams these rules need (active rows only). */
export type CGProgramRow = {
  slug: string;
  name: string;
  short_name: string;
  kind: string;
  level: string | null;
  payee_name: string | null;
};
export type CGTeamRow = { program_slug: string; slug: string; name: string };

export type CGSchoolChoice = {
  schoolSlug: string;
  grade: string;
  /** Display only. */
  activities: string[];
  /** The activity that receives the school share. */
  shareActivitySlug: string;
};

export type CGSchoolChoiceResult =
  | { ok: true; value: CGSchoolChoice }
  | { ok: false; reason: "school" | "grade" | "activity" };

/** A child's school must be one of the schools, the grade one it teaches, the activities its own. */
export function validateSchoolChoice(
  choice: CGSchoolChoice,
  programs: CGProgramRow[],
  teams: CGTeamRow[],
): CGSchoolChoiceResult {
  const school = programs.find((p) => p.slug === choice.schoolSlug && p.kind === "school");
  if (!school) return { ok: false, reason: "school" };
  if (!gradesForLevel(school.level).some((g) => g === choice.grade)) return { ok: false, reason: "grade" };
  const own = new Set(teams.filter((t) => t.program_slug === school.slug).map((t) => t.slug));
  const share = choice.shareActivitySlug || CG_GENERAL_SLUG;
  if (!own.has(share)) return { ok: false, reason: "activity" };
  const activities = [...new Set(choice.activities)];
  if (activities.some((a) => !own.has(a))) return { ok: false, reason: "activity" };
  return {
    ok: true,
    value: { schoolSlug: school.slug, grade: choice.grade, activities, shareActivitySlug: share },
  };
}

/** "CGHS · Football", or "CGHS General Fund" for the school's General activity (the whole school). */
export function schoolShareLabel(
  school: { slug: string; shortName: string },
  activity: { slug: string; name: string } | null,
): string {
  if (!activity || activity.slug === CG_GENERAL_SLUG) return cgGeneralFundName(school.slug);
  return `${school.shortName} · ${activity.name}`;
}

const CHICAGO_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "numeric",
});

/** The school year a moment falls in, by the year it started (the year turns over on August 1, Central time). */
export function schoolYearStart(at: number): number {
  const parts = CHICAGO_PARTS.formatToParts(new Date(at));
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  return month >= 8 ? year : year - 1;
}

/**
 * The August reminder: a child needs "Confirm your child's school and grade"
 * when they have no school or grade yet, or when the family last confirmed
 * before the current school year began (August 1).
 */
export function needsSchoolConfirmation(
  child: { schoolSlug: string | null; grade: string | null; schoolConfirmedAt: string | null; status?: string },
  now: number,
): boolean {
  if (child.status === "rejected") return false;
  if (!child.schoolSlug || !child.grade || !child.schoolConfirmedAt) return true;
  const confirmed = Date.parse(child.schoolConfirmedAt);
  if (!Number.isFinite(confirmed)) return true;
  return schoolYearStart(confirmed) < schoolYearStart(now);
}

export const CG_SCHOOL_REMINDER = "Confirm your child's school and grade";

// ---------------------------------------------------------------------------
// Who a Pantry Drive order's contributions go to (stored on the order).
// ---------------------------------------------------------------------------

export type CGDriveSchoolSnapshot = {
  slug: string;
  name: string;
  payeeName: string;
  activitySlug: string;
  activityName: string;
};

export type CGDriveSnapshot = {
  designation: CGDesignationType;
  designeeId: string | null;
  designeeName: string;
  childId: string | null;
  childFirstName: string | null;
  /** Where the 20% goes when a child is designated, as shown to the family. */
  childShareName: string | null;
  /** Set only when a league team was designated directly. */
  leagueTeam: { programSlug: string; teamSlug: string } | null;
  /** Set when any part of the contribution is credited to a school. */
  school: CGDriveSchoolSnapshot | null;
};

export type CGSnapshotChild = {
  id: string;
  first_name: string;
  last_name: string;
  status: string;
  school_slug: string | null;
  share_activity_slug: string | null;
};

function schoolSnapshot(
  school: CGProgramRow,
  teams: CGTeamRow[],
  activitySlug: string | null,
): { snapshot: CGDriveSchoolSnapshot; label: string } {
  const own = teams.filter((t) => t.program_slug === school.slug);
  const activity =
    own.find((t) => t.slug === (activitySlug || CG_GENERAL_SLUG)) ??
    own.find((t) => t.slug === CG_GENERAL_SLUG) ?? { slug: CG_GENERAL_SLUG, name: cgGeneralFundName(school.slug) };
  return {
    snapshot: {
      slug: school.slug,
      name: school.name,
      payeeName: school.payee_name ?? `${school.name} Extracurricular Account`,
      activitySlug: activity.slug,
      activityName: cgActivityDisplayName(school.slug, activity.slug, activity.name),
    },
    label: schoolShareLabel({ slug: school.slug, shortName: school.short_name }, activity),
  };
}

/**
 * Builds the designee snapshot for an order from the family's saved choice.
 * - Child: 80% to the guardian, 20% to the child's school, credited to the chosen activity.
 * - School or school activity: 100% there (a school on its own is credited to its General Fund).
 * - League or league team: 100% there. Anything unknown falls back to the Alliance fund.
 */
export function driveDesigneeSnapshot(input: {
  designation: { type: string; target_id: string | null } | null;
  /** The designated child, already checked to belong to this family. */
  child: CGSnapshotChild | null;
  programs: CGProgramRow[];
  teams: CGTeamRow[];
}): CGDriveSnapshot {
  const fallback: CGDriveSnapshot = {
    designation: "alliance",
    designeeId: null,
    designeeName: ALLIANCE_FUND_NAME,
    childId: null,
    childFirstName: null,
    childShareName: null,
    leagueTeam: null,
    school: null,
  };
  const { designation, child, programs, teams } = input;
  if (!designation || !designation.target_id) return fallback;

  if (designation.type === "program") {
    const program = programs.find((p) => p.slug === designation.target_id);
    if (!program) return fallback;
    const base = { ...fallback, designation: "program" as const, designeeId: program.slug, designeeName: program.name };
    if (program.kind !== "school") return base;
    // A school on its own is its General Fund.
    const { snapshot, label } = schoolSnapshot(program, teams, null);
    return { ...base, designeeName: label, school: snapshot };
  }

  if (designation.type === "team") {
    const parts = splitTeamKey(designation.target_id);
    const program = parts ? programs.find((p) => p.slug === parts.programSlug) : undefined;
    const team = parts ? teams.find((t) => t.program_slug === parts.programSlug && t.slug === parts.teamSlug) : undefined;
    if (!parts || !program || !team) return fallback;
    const base = { ...fallback, designation: "team" as const, designeeId: designation.target_id };
    if (program.kind === "school") {
      const { snapshot, label } = schoolSnapshot(program, teams, team.slug);
      return { ...base, designeeName: label, school: snapshot };
    }
    return { ...base, designeeName: team.name, leagueTeam: parts };
  }

  if (designation.type !== "child" || !child || child.id !== designation.target_id || child.status === "rejected") {
    return fallback;
  }
  const base = {
    ...fallback,
    designation: "child" as const,
    designeeId: child.id,
    designeeName: `${child.first_name} ${child.last_name}`,
    childId: child.id,
    childFirstName: child.first_name,
  };
  const school = programs.find((p) => p.slug === child.school_slug && p.kind === "school");
  // A child with no school yet: the school share goes to the Alliance fund.
  if (!school) return { ...base, childShareName: ALLIANCE_FUND_NAME };
  const { snapshot, label } = schoolSnapshot(school, teams, child.share_activity_slug);
  return { ...base, childShareName: label, school: snapshot };
}

/** The amount credited to the school on this order: the 20% for a child, the whole contribution otherwise. */
export function driveSchoolShare(
  snapshot: Pick<CGDriveSnapshot, "designation" | "school">,
  totals: { toTeam: number; toDesignee: number },
): number {
  if (!snapshot.school) return 0;
  return snapshot.designation === "child" ? totals.toTeam : totals.toDesignee;
}

// ---------------------------------------------------------------------------
// School remittance report (admin).
// ---------------------------------------------------------------------------

export const CG_PAID_ORDER_STATUSES = ["paid", "ready_for_pickup", "picked_up"] as const;

export type CGRemittanceOrder = {
  status: string;
  /** Demo accounts never count. Unknown (null) is treated as demo. */
  isDemo: boolean | null;
  driveQuarter: string;
  schoolSlug: string | null;
  schoolName: string | null;
  schoolPayeeName: string | null;
  activitySlug: string | null;
  activityName: string | null;
  schoolContribution: number;
};

export type CGRemittanceActivity = { slug: string; name: string; total: number; orders: number };
export type CGRemittanceGroup = {
  schoolSlug: string;
  schoolName: string;
  payeeName: string;
  driveQuarter: string;
  total: number;
  orders: number;
  activities: CGRemittanceActivity[];
};

const toCents = (amount: number) => Math.round(amount * 100);

/**
 * Per school and drive quarter: the total school share, split by activity.
 * Only paid orders of real (non-demo) accounts count. Every listed school
 * appears for every quarter, with $0.00 when nothing was raised.
 */
export function remittanceReport(
  orders: CGRemittanceOrder[],
  schools: Array<{ slug: string; name: string; payeeName: string }>,
  quarters: string[],
): CGRemittanceGroup[] {
  const counted = orders.filter(
    (o) =>
      o.isDemo === false &&
      (CG_PAID_ORDER_STATUSES as readonly string[]).includes(o.status) &&
      !!o.schoolSlug &&
      toCents(o.schoolContribution) > 0,
  );
  const allQuarters = [...new Set([...quarters, ...counted.map((o) => o.driveQuarter)])].sort().reverse();
  const groups: CGRemittanceGroup[] = [];
  for (const quarter of allQuarters) {
    for (const school of schools) {
      const own = counted.filter((o) => o.driveQuarter === quarter && o.schoolSlug === school.slug);
      const byActivity = new Map<string, { name: string; cents: number; orders: number }>();
      for (const o of own) {
        const slug = o.activitySlug || CG_GENERAL_SLUG;
        const entry = byActivity.get(slug) ?? { name: cgActivityDisplayName(school.slug, slug, o.activityName || slug), cents: 0, orders: 0 };
        entry.cents += toCents(o.schoolContribution);
        entry.orders += 1;
        byActivity.set(slug, entry);
      }
      const activities = [...byActivity.entries()]
        .map(([slug, a]) => ({ slug, name: a.name, total: a.cents / 100, orders: a.orders }))
        .sort((a, b) => a.name.localeCompare(b.name));
      groups.push({
        schoolSlug: school.slug,
        schoolName: school.name,
        payeeName: own.find((o) => o.schoolPayeeName)?.schoolPayeeName ?? school.payeeName,
        driveQuarter: quarter,
        total: activities.reduce((sum, a) => sum + toCents(a.total), 0) / 100,
        orders: own.length,
        activities,
      });
    }
  }
  return groups;
}

const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** One school's remittance for one quarter as a CSV for its ECA treasurer. */
export function remittanceCsv(group: CGRemittanceGroup): string {
  const rows: string[][] = [["School", "Payee", "Drive quarter", "Activity", "Orders", "School share"]];
  for (const a of group.activities) {
    rows.push([group.schoolName, group.payeeName, group.driveQuarter, a.name, String(a.orders), a.total.toFixed(2)]);
  }
  rows.push([group.schoolName, group.payeeName, group.driveQuarter, "Total", String(group.orders), group.total.toFixed(2)]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function remittanceFileName(group: Pick<CGRemittanceGroup, "schoolSlug" | "driveQuarter">): string {
  return `center-grove-remittance-${group.schoolSlug}-${group.driveQuarter}.csv`;
}
