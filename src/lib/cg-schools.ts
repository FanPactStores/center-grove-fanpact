/**
 * Center Grove schools — client-safe rules shared by the browser, the server
 * and the tests: grades, a child's school choice, the August confirmation,
 * who a drive order's contributions go to, and the school remittance report.
 * No database or browser APIs in here.
 */
import { CGEF_NAME, CGEF_SLUG, splitTeamKey, studentLabel, type CGDesignationType, cgChildCanEarn } from "./cg-account-shared";
import { cgActivityDisplayName, cgGeneralFundName } from "../data/center-grove-schools";
import { activeSummerLeague, designationPointsToLeague, leagueElements, type CGStoreSettings } from "./cg-summer";

export const CG_GRADES = ["K", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"] as const;
export type CGGrade = (typeof CG_GRADES)[number];

export const CG_LEVEL_GRADES: Record<string, readonly CGGrade[]> = {
  elementary: ["K", "1", "2", "3", "4", "5"],
  middle: ["6", "7", "8"],
  high: ["9", "10", "11", "12"],
};

export const CG_GENERAL_SLUG = "general";

/** A child's school share choice for students not in an extracurricular: the 20% goes to the foundation. */
export const CG_STUDENT_ONLY_SLUG = CGEF_SLUG;
export const CG_STUDENT_ONLY_LABEL = `Student only - ${CGEF_NAME}`;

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
  if (share !== CG_STUDENT_ONLY_SLUG && !own.has(share)) return { ok: false, reason: "activity" };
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
  /** Set when a designated child's 20% is credited to a summer league (a summer switch). */
  childLeague: { programSlug: string; programName: string; teamSlug: string | null; teamName: string | null } | null;
  /** Set when any part of the contribution is credited to a school. */
  school: CGDriveSchoolSnapshot | null;
  /** Why part of this order goes to the foundation; null when none of it does. */
  cgef: CGCgefSource | null;
};

/** No designation at all, the foundation chosen on purpose, or a Student-only child's 20%. */
export type CGCgefSource = "undesignated" | "chosen" | "student_only";

export type CGSnapshotChild = {
  id: string;
  first_name: string;
  last_name: string;
  status: string;
  school_slug: string | null;
  share_activity_slug: string | null;
  /** True while the school has asked for this link to be rechecked: nothing new is earned. */
  recheck?: boolean;
  /** A summer switch: the league, the team if known and its last day (rules in cg-summer.ts). */
  summer_league_slug?: string | null;
  summer_team_slug?: string | null;
  summer_until?: string | null;
  /** True when the shopper is family or a friend, not the guardian: they only ever see "Alex T.". */
  supporter?: boolean;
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
 *   A Student-only child (or one with no school yet) sends the 20% to the foundation.
 *   During a summer switch (leagues on, before the league's season ends) the 20% goes to the league.
 * - School or school activity: 100% there (a school on its own is credited to its General Fund).
 * - League, league team or the foundation: 100% there.
 * - No designation, anything unknown, a rejected child or a child under recheck: the Center Grove Education Foundation.
 */
export function driveDesigneeSnapshot(input: {
  designation: { type: string; target_id: string | null } | null;
  /** The designated child, already checked: this family's own, or a student this account may support. */
  child: CGSnapshotChild | null;
  programs: CGProgramRow[];
  teams: CGTeamRow[];
  /** The purchase date (Central) and the storefront settings: together they decide whether a summer switch applies. */
  summer?: { today: string; settings: CGStoreSettings };
}): CGDriveSnapshot {
  const fallback: CGDriveSnapshot = {
    designation: "alliance",
    designeeId: null,
    designeeName: CGEF_NAME,
    childId: null,
    childFirstName: null,
    childShareName: null,
    leagueTeam: null,
    childLeague: null,
    school: null,
    cgef: "undesignated",
  };
  const { designation, child, programs, teams } = input;
  if (!designation || !designation.target_id) return fallback;
  // Summer leagues switched off: a choice still pointing to a league or league team counts as the foundation.
  if (
    input.summer &&
    !leagueElements(input.summer.settings).designationOption &&
    designationPointsToLeague(
      { type: designation.type, targetId: designation.target_id },
      programs.filter((p) => p.kind === "league").map((p) => p.slug),
    )
  ) {
    return fallback;
  }

  if (designation.type === "program") {
    const program = programs.find((p) => p.slug === designation.target_id);
    if (!program) return fallback;
    if (program.kind === "foundation") {
      return { ...fallback, designation: "program", designeeId: program.slug, designeeName: CGEF_NAME, cgef: "chosen" };
    }
    const base = { ...fallback, designation: "program" as const, designeeId: program.slug, designeeName: program.name, cgef: null };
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
    const base = { ...fallback, designation: "team" as const, designeeId: designation.target_id, cgef: null };
    if (program.kind === "school") {
      const { snapshot, label } = schoolSnapshot(program, teams, team.slug);
      return { ...base, designeeName: label, school: snapshot };
    }
    return { ...base, designeeName: team.name, leagueTeam: parts };
  }

  if (designation.type !== "child" || !child || child.id !== designation.target_id || !cgChildCanEarn(child)) {
    return fallback;
  }
  const base = {
    ...fallback,
    designation: "child" as const,
    designeeId: child.id,
    // A supporter never sees more than "Alex T.".
    designeeName: child.supporter ? studentLabel(child.first_name, child.last_name) : `${child.first_name} ${child.last_name}`,
    childId: child.id,
    childFirstName: child.first_name,
    cgef: null,
  };
  // A summer switch: the 20% is credited to the league on the day of the purchase.
  const summer = input.summer
    ? activeSummerLeague(
        {
          summerLeagueSlug: child.summer_league_slug ?? null,
          summerTeamSlug: child.summer_team_slug ?? null,
          summerUntil: child.summer_until ?? null,
        },
        input.summer.today,
        input.summer.settings,
      )
    : null;
  const league = summer ? programs.find((p) => p.slug === summer.leagueSlug && p.kind === "league") : undefined;
  if (summer && league) {
    const team = summer.teamSlug
      ? teams.find((t) => t.program_slug === league.slug && t.slug === summer.teamSlug)
      : undefined;
    return {
      ...base,
      // A supporter is not told which league.
      childShareName: child.supporter
        ? `${child.first_name}'s summer league`
        : team
          ? `${team.name} · ${league.short_name}`
          : league.name,
      childLeague: {
        programSlug: league.slug,
        programName: league.name,
        teamSlug: team?.slug ?? null,
        teamName: team?.name ?? null,
      },
    };
  }
  const school = programs.find((p) => p.slug === child.school_slug && p.kind === "school");
  // Student only, or no school yet: the 20% goes to the foundation.
  if (!school || child.share_activity_slug === CG_STUDENT_ONLY_SLUG) {
    return { ...base, childShareName: CGEF_NAME, cgef: "student_only" };
  }
  const { snapshot, label } = schoolSnapshot(school, teams, child.share_activity_slug);
  // The school is credited either way; a supporter is not told which activity.
  return { ...base, childShareName: child.supporter ? `${child.first_name}'s school` : label, school: snapshot };
}

/** The amount that goes to the foundation on this order: a Student-only child's 20%, or the whole contribution. */
export function driveCgefShare(
  snapshot: Pick<CGDriveSnapshot, "designation" | "cgef">,
  totals: { toTeam: number; toDesignee: number },
): number {
  if (!snapshot.cgef) return 0;
  return snapshot.designation === "child" ? totals.toTeam : totals.toDesignee;
}

/** Where every cent of an order's contribution goes. */
export function driveShares(
  snapshot: Pick<CGDriveSnapshot, "designation" | "school" | "cgef">,
  totals: { toChild: number; toTeam: number; toDesignee: number },
): { guardian: number; school: number; cgef: number; league: number } {
  const school = driveSchoolShare(snapshot, totals);
  const cgef = driveCgefShare(snapshot, totals);
  const league = Math.round((totals.toTeam + totals.toDesignee - school - cgef) * 100) / 100;
  return { guardian: totals.toChild, school, cgef, league };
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
  cgefContribution: number;
  cgefSource: string | null;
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

// ---------------------------------------------------------------------------
// Center Grove Education Foundation remittance (admin).
// ---------------------------------------------------------------------------

export type CGCgefRemittance = {
  driveQuarter: string;
  payeeName: string;
  total: number;
  orders: number;
  /** From shoppers who designated nothing. */
  undesignated: number;
  /** From families who chose the foundation. */
  chosen: number;
  /** The 20% of Student-only children. */
  studentOnly: number;
};

/** Per drive quarter: what goes to the foundation and where it came from. Paid orders of real accounts only. */
export function cgefRemittance(orders: CGRemittanceOrder[], quarters: string[]): CGCgefRemittance[] {
  const counted = orders.filter(
    (o) =>
      o.isDemo === false &&
      (CG_PAID_ORDER_STATUSES as readonly string[]).includes(o.status) &&
      toCents(o.cgefContribution) > 0,
  );
  const allQuarters = [...new Set([...quarters, ...counted.map((o) => o.driveQuarter)])].sort().reverse();
  return allQuarters.map((quarter) => {
    const own = counted.filter((o) => o.driveQuarter === quarter);
    const sum = (source: CGCgefSource) =>
      own.filter((o) => o.cgefSource === source).reduce((cents, o) => cents + toCents(o.cgefContribution), 0);
    const chosen = sum("chosen");
    const studentOnly = sum("student_only");
    const total = own.reduce((cents, o) => cents + toCents(o.cgefContribution), 0);
    return {
      driveQuarter: quarter,
      payeeName: CGEF_NAME,
      total: total / 100,
      orders: own.length,
      // Anything without a recorded reason counts as undesignated.
      undesignated: (total - chosen - studentOnly) / 100,
      chosen: chosen / 100,
      studentOnly: studentOnly / 100,
    };
  });
}

/** The foundation's remittance for one quarter as a CSV. */
export function cgefRemittanceCsv(group: CGCgefRemittance): string {
  const rows: string[][] = [["Payee", "Drive quarter", "Source", "Amount"]];
  rows.push([group.payeeName, group.driveQuarter, "Shoppers with no designation", group.undesignated.toFixed(2)]);
  rows.push([group.payeeName, group.driveQuarter, "Families who chose the foundation", group.chosen.toFixed(2)]);
  rows.push([group.payeeName, group.driveQuarter, "Student-only children (20% share)", group.studentOnly.toFixed(2)]);
  rows.push([group.payeeName, group.driveQuarter, `Total (${group.orders} ${group.orders === 1 ? "order" : "orders"})`, group.total.toFixed(2)]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function cgefRemittanceFileName(group: Pick<CGCgefRemittance, "driveQuarter">): string {
  return `center-grove-remittance-cgef-${group.driveQuarter}.csv`;
}
