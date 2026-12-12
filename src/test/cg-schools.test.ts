import { describe, expect, it } from "vitest";
import { CGEF_NAME } from "../lib/cg-account-shared";
import { CG_SCHOOLS, cgSchoolRedirectTarget, getCGSchool } from "../data/center-grove-schools";
import { CG_ORGS } from "../data/center-grove-orgs";
import { driveContributionPerUnit } from "../lib/cg-drive-products";
import { driveTotals } from "../lib/cg-drive-list";
import type { CGDriveCatalogProduct } from "../lib/cg-drive-products";
import {
  driveDesigneeSnapshot,
  driveSchoolShare,
  needsSchoolConfirmation,
  remittanceCsv,
  remittanceReport,
  validateSchoolChoice,
  type CGProgramRow,
  type CGRemittanceOrder,
  type CGSnapshotChild,
  type CGTeamRow,
} from "../lib/cg-schools";

// The database rows as the migration seeded them: built from the same list the pages use.
const PROGRAMS: CGProgramRow[] = [
  ...CG_SCHOOLS.map((s) => ({
    slug: s.slug,
    name: s.name,
    short_name: s.shortName,
    kind: "school",
    level: s.level,
    payee_name: s.payeeName,
  })),
  ...CG_ORGS.map((o) => ({ slug: o.slug, name: o.name, short_name: o.shortName, kind: "league", level: null, payee_name: null })),
];
const TEAMS: CGTeamRow[] = [
  ...CG_SCHOOLS.flatMap((s) => s.activities.map((a) => ({ program_slug: s.slug, slug: a.slug, name: a.name }))),
  ...CG_ORGS.flatMap((o) => o.teams.map((t) => ({ program_slug: o.slug, slug: t.slug, name: t.name }))),
];

const product = (over: Partial<CGDriveCatalogProduct>): CGDriveCatalogProduct =>
  ({
    product_id: "P1",
    active: true,
    fanpact_price: 10,
    contribution_per_unit: 1.5,
    child_share_per_unit: 1.2,
    team_share_per_unit: 0.3,
    ...over,
  }) as CGDriveCatalogProduct;

const CHILD: CGSnapshotChild = {
  id: "child-1",
  first_name: "Avery",
  last_name: "Demo",
  status: "verified",
  school_slug: "cghs",
  share_activity_slug: "football",
};
const item = (qty: number) => [{ product_id: "P1", qty, suggested: false, touched: true }];

describe("Center Grove schools: the list", () => {
  it("has the 9 schools, each paid to its Extracurricular Account, each with General", () => {
    expect(CG_SCHOOLS.map((s) => s.slug)).toEqual(["cghs", "cgmsc", "cgmsn", "cge", "mge", "nge", "pge", "sge", "wge"]);
    for (const s of CG_SCHOOLS) {
      expect(s.payeeName).toBe(`${s.name} Extracurricular Account`);
      expect(s.activities[0]?.slug).toBe("general");
    }
    expect(getCGSchool("cghs")?.activities).toHaveLength(17);
    expect(getCGSchool("cgmsn")?.activities.map((a) => a.name)).toEqual(["CGMSN General Fund", "Athletics", "Band", "Choir", "Clubs"]);
    expect(getCGSchool("wge")?.activities.map((a) => a.name)).toEqual(["WGE General Fund", "Student Activities"]);
  });
});

describe("Center Grove schools: short links", () => {
  it("redirects each of the 9 short links to its school page", () => {
    for (const slug of ["cghs", "cgmsc", "cgmsn", "cge", "mge", "nge", "pge", "sge", "wge"]) {
      expect(cgSchoolRedirectTarget(slug)).toBe(`/center-grove/schools/${slug}`);
    }
    expect(cgSchoolRedirectTarget("CGHS")).toBe("/center-grove/schools/cghs");
  });

  it("does not redirect anything that is not a school", () => {
    for (const other of ["shop", "orgs", "cgyb-baseball", "", "cghs2"]) expect(cgSchoolRedirectTarget(other)).toBeNull();
  });
});

describe("Center Grove schools: a child's school choice", () => {
  const choice = { schoolSlug: "cghs", grade: "10", activities: ["band", "football"], shareActivitySlug: "football" };

  it("accepts a school, a grade it teaches and its own activities", () => {
    expect(validateSchoolChoice(choice, PROGRAMS, TEAMS)).toEqual({ ok: true, value: choice });
  });

  it("defaults the school share to General", () => {
    const result = validateSchoolChoice({ ...choice, shareActivitySlug: "" }, PROGRAMS, TEAMS);
    expect(result.ok && result.value.shareActivitySlug).toBe("general");
  });

  it("requires one of the 9 schools: a league is not a school", () => {
    expect(validateSchoolChoice({ ...choice, schoolSlug: "cgyb-baseball" }, PROGRAMS, TEAMS)).toEqual({ ok: false, reason: "school" });
    expect(validateSchoolChoice({ ...choice, schoolSlug: "" }, PROGRAMS, TEAMS)).toEqual({ ok: false, reason: "school" });
  });

  it("rejects a grade the school does not teach and another school's activity", () => {
    expect(validateSchoolChoice({ ...choice, grade: "3" }, PROGRAMS, TEAMS)).toEqual({ ok: false, reason: "grade" });
    expect(validateSchoolChoice({ ...choice, schoolSlug: "cge", grade: "3" }, PROGRAMS, TEAMS)).toEqual({ ok: false, reason: "activity" });
  });
});

describe("Center Grove schools: the 80/20 split", () => {
  it("a designated child: 80% to the guardian, 20% to the child's school", () => {
    const p = product({ contribution_per_unit: 5, child_share_per_unit: 4, team_share_per_unit: 1 });
    expect(driveContributionPerUnit(p, "child")).toEqual({ toChild: 4, toTeam: 1, toDesignee: 0 });
    const totals = driveTotals(item(3), [p], "child");
    expect(totals.toChild).toBe(12);
    expect(totals.toTeam).toBe(3);
    expect(totals.toChild / (totals.toChild + totals.toTeam)).toBeCloseTo(0.8);

    const snapshot = driveDesigneeSnapshot({ designation: { type: "child", target_id: "child-1" }, child: CHILD, programs: PROGRAMS, teams: TEAMS });
    expect(driveSchoolShare(snapshot, totals)).toBe(3);
  });

  it("a designated school or school activity: 100% there", () => {
    const p = product({ contribution_per_unit: 5, child_share_per_unit: 4, team_share_per_unit: 1 });
    const totals = driveTotals(item(3), [p], "program");
    expect(totals).toMatchObject({ toChild: 0, toTeam: 0, toDesignee: 15 });
    const school = driveDesigneeSnapshot({ designation: { type: "program", target_id: "cghs" }, child: null, programs: PROGRAMS, teams: TEAMS });
    expect(driveSchoolShare(school, totals)).toBe(15);
    const activity = driveDesigneeSnapshot({ designation: { type: "team", target_id: "cghs/band" }, child: null, programs: PROGRAMS, teams: TEAMS });
    expect(driveSchoolShare(activity, totals)).toBe(15);
  });

  it("a league, a league team or the foundation: nothing is credited to a school", () => {
    const totals = { toTeam: 0, toDesignee: 15 };
    for (const designation of [
      { type: "program", target_id: "cgyb-baseball" },
      { type: "team", target_id: "cgyb-baseball/majors" },
      { type: "alliance", target_id: null },
      null,
    ]) {
      const snapshot = driveDesigneeSnapshot({ designation, child: null, programs: PROGRAMS, teams: TEAMS });
      expect(snapshot.school).toBeNull();
      expect(driveSchoolShare(snapshot, totals)).toBe(0);
    }
  });
});

describe("Center Grove schools: the order snapshot", () => {
  const snap = (designation: { type: string; target_id: string | null } | null, child: CGSnapshotChild | null = null) =>
    driveDesigneeSnapshot({ designation, child, programs: PROGRAMS, teams: TEAMS });

  it("stores the child's school, payee and chosen activity", () => {
    const s = snap({ type: "child", target_id: "child-1" }, CHILD);
    expect(s).toMatchObject({
      designation: "child",
      designeeName: "Avery Demo",
      childId: "child-1",
      childFirstName: "Avery",
      childShareName: "CGHS · Football",
      leagueTeam: null,
      school: {
        slug: "cghs",
        name: "Center Grove High School",
        payeeName: "Center Grove High School Extracurricular Account",
        activitySlug: "football",
        activityName: "Football",
      },
    });
  });

  it("credits General by default, and when the chosen activity no longer exists", () => {
    for (const share of ["general", "", null, "gone"]) {
      const s = snap({ type: "child", target_id: "child-1" }, { ...CHILD, share_activity_slug: share });
      expect(s.school).toMatchObject({ slug: "cghs", activitySlug: "general", activityName: "CGHS General Fund" });
      expect(s.childShareName).toBe("CGHS General Fund");
    }
  });

  it("a child with no school yet sends the school share to the foundation", () => {
    const s = snap({ type: "child", target_id: "child-1" }, { ...CHILD, school_slug: null });
    expect(s.designation).toBe("child");
    expect(s.school).toBeNull();
    expect(s.childShareName).toBe(CGEF_NAME);
  });

  it("a rejected child, or someone else's child, falls back to the foundation", () => {
    expect(snap({ type: "child", target_id: "child-1" }, { ...CHILD, status: "rejected" }).designation).toBe("alliance");
    expect(snap({ type: "child", target_id: "child-2" }, CHILD).designation).toBe("alliance");
    expect(snap({ type: "child", target_id: "child-1" }, null).designeeName).toBe(CGEF_NAME);
  });

  it("a child whose family code was unlinked earns nothing new until the recheck is resolved", () => {
    const pending = { ...CHILD, status: "pending" };
    // Simply waiting for an admin: contributions are saved in the meantime.
    expect(snap({ type: "child", target_id: "child-1" }, pending).designation).toBe("child");
    const rechecked = snap({ type: "child", target_id: "child-1" }, { ...pending, recheck: true });
    expect(rechecked).toMatchObject({ designation: "alliance", childId: null, designeeName: CGEF_NAME, cgef: "undesignated" });
  });

  it("a school on its own is credited to General; an activity to itself", () => {
    expect(snap({ type: "program", target_id: "mge" })).toMatchObject({
      designation: "program",
      designeeName: "MGE General Fund",
      school: { slug: "mge", payeeName: "Maple Grove Elementary Extracurricular Account", activitySlug: "general", activityName: "MGE General Fund" },
    });
    expect(snap({ type: "team", target_id: "cgmsc/choir" })).toMatchObject({
      designation: "team",
      designeeName: "CGMS Central · Choir",
      school: { slug: "cgmsc", activitySlug: "choir", activityName: "Choir" },
    });
  });

  it("a league team keeps working as before, with no school", () => {
    expect(snap({ type: "team", target_id: "cgyb-baseball/majors" })).toMatchObject({
      designation: "team",
      designeeName: "Majors",
      leagueTeam: { programSlug: "cgyb-baseball", teamSlug: "majors" },
      school: null,
    });
  });

  it("an unknown school, activity or team falls back to the foundation", () => {
    for (const target of ["nope", "cghs/nope", "nope/general"]) {
      expect(snap({ type: "team", target_id: target }).designation).toBe("alliance");
    }
    expect(snap({ type: "program", target_id: "nope" }).designation).toBe("alliance");
  });
});

describe("Center Grove schools: remittance totals", () => {
  const SCHOOLS = CG_SCHOOLS.map((s) => ({ slug: s.slug, name: s.name, payeeName: s.payeeName }));
  const order = (over: Partial<CGRemittanceOrder>): CGRemittanceOrder => ({
    status: "paid",
    isDemo: false,
    driveQuarter: "2027-Q1",
    schoolSlug: "cghs",
    schoolName: "Center Grove High School",
    schoolPayeeName: "Center Grove High School Extracurricular Account",
    activitySlug: "football",
    activityName: "Football",
    schoolContribution: 3.1,
    cgefContribution: 0,
    cgefSource: null,
    ...over,
  });
  const ORDERS = [
    order({}),
    order({ schoolContribution: 2.2, status: "picked_up" }),
    order({ activitySlug: "band", activityName: "Band", schoolContribution: 10.05, status: "ready_for_pickup" }),
    order({ activitySlug: "general", activityName: "General", schoolContribution: 0.1 }),
    order({ schoolSlug: "mge", schoolName: "Maple Grove Elementary", schoolPayeeName: "Maple Grove Elementary Extracurricular Account", activitySlug: "general", activityName: "General", schoolContribution: 7 }),
    // Never counted:
    order({ isDemo: true, schoolContribution: 100 }),
    order({ isDemo: null, schoolContribution: 100 }),
    order({ status: "pending", schoolContribution: 100 }),
    order({ status: "cancelled", schoolContribution: 100 }),
    order({ schoolSlug: null, schoolContribution: 100 }),
    order({ schoolContribution: 0 }),
  ];
  const report = remittanceReport(ORDERS, SCHOOLS, ["2027-Q1"]);
  const cghs = report.find((g) => g.schoolSlug === "cghs");

  it("lists every school for the quarter, with $0 when nothing was raised", () => {
    expect(report).toHaveLength(9);
    expect(report.find((g) => g.schoolSlug === "wge")).toMatchObject({ total: 0, orders: 0, activities: [] });
  });

  it("totals the school share per school, split by activity", () => {
    expect(cghs).toMatchObject({ total: 15.45, orders: 4, payeeName: "Center Grove High School Extracurricular Account" });
    expect(cghs?.activities).toEqual([
      { slug: "band", name: "Band", total: 10.05, orders: 1 },
      { slug: "general", name: "CGHS General Fund", total: 0.1, orders: 1 },
      { slug: "football", name: "Football", total: 5.3, orders: 2 },
    ]);
    expect(report.find((g) => g.schoolSlug === "mge")?.total).toBe(7);
  });

  it("the activity totals always add up to the school total", () => {
    for (const g of report) {
      const cents = g.activities.reduce((sum, a) => sum + Math.round(a.total * 100), 0);
      expect(cents).toBe(Math.round(g.total * 100));
    }
  });

  it("leaves out demo accounts, unpaid orders and orders with no school", () => {
    const total = report.reduce((sum, g) => sum + g.total, 0);
    expect(total).toBeCloseTo(22.45);
    expect(remittanceReport(ORDERS.filter((o) => o.isDemo !== false), SCHOOLS, ["2027-Q1"]).every((g) => g.total === 0)).toBe(true);
  });

  it("keeps quarters apart", () => {
    const two = remittanceReport([...ORDERS, order({ driveQuarter: "2027-Q2", schoolContribution: 4 })], SCHOOLS, ["2027-Q1"]);
    expect(two).toHaveLength(18);
    expect(two.find((g) => g.schoolSlug === "cghs" && g.driveQuarter === "2027-Q2")?.total).toBe(4);
    expect(two.find((g) => g.schoolSlug === "cghs" && g.driveQuarter === "2027-Q1")?.total).toBe(15.45);
  });

  it("writes one school's CSV for its treasurer", () => {
    expect(cghs && remittanceCsv(cghs).split("\r\n")).toEqual([
      "School,Payee,Drive quarter,Activity,Orders,School share",
      "Center Grove High School,Center Grove High School Extracurricular Account,2027-Q1,Band,1,10.05",
      "Center Grove High School,Center Grove High School Extracurricular Account,2027-Q1,CGHS General Fund,1,0.10",
      "Center Grove High School,Center Grove High School Extracurricular Account,2027-Q1,Football,2,5.30",
      "Center Grove High School,Center Grove High School Extracurricular Account,2027-Q1,Total,4,15.45",
      "",
    ]);
  });
});

describe("Center Grove schools: the August reminder", () => {
  const child = { schoolSlug: "cghs", grade: "10", schoolConfirmedAt: "2026-09-02T15:00:00Z" };
  const at = (iso: string) => Date.parse(iso);

  it("asks when a child has no school or grade yet", () => {
    expect(needsSchoolConfirmation({ ...child, schoolSlug: null }, at("2026-12-11T12:00:00Z"))).toBe(true);
    expect(needsSchoolConfirmation({ ...child, grade: null }, at("2026-12-11T12:00:00Z"))).toBe(true);
    expect(needsSchoolConfirmation({ ...child, schoolConfirmedAt: null }, at("2026-12-11T12:00:00Z"))).toBe(true);
  });

  it("stays quiet through the school year, then asks again from August 1 (Central time)", () => {
    expect(needsSchoolConfirmation(child, at("2026-12-11T12:00:00Z"))).toBe(false);
    expect(needsSchoolConfirmation(child, at("2027-07-31T23:00:00-05:00"))).toBe(false);
    expect(needsSchoolConfirmation(child, at("2027-08-01T00:30:00-05:00"))).toBe(true);
    expect(needsSchoolConfirmation({ ...child, schoolConfirmedAt: "2027-08-03T12:00:00Z" }, at("2027-08-04T12:00:00Z"))).toBe(false);
  });

  it("never asks about a child whose link was not approved", () => {
    expect(needsSchoolConfirmation({ ...child, schoolSlug: null, status: "rejected" }, at("2027-08-04T12:00:00Z"))).toBe(false);
  });
});
