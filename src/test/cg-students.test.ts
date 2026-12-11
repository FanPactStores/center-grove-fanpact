import { describe, expect, it } from "vitest";
import { CGEF_NAME, type CGDesignationDTO } from "../lib/cg-account-shared";
import { CG_ORGS } from "../data/center-grove-orgs";
import { CG_SCHOOLS } from "../data/center-grove-schools";
import {
  CG_CGEF_DESIGNATION,
  CG_GENERAL_DESIGNATION,
  cgChoiceFromDesignation,
  cgClearsOnSignOut,
  cgDesignationFromChoice,
  cgStudentDesignation,
  cgSupportCodeOf,
  designateCG,
} from "../lib/cg-designation";
import { driveTotals } from "../lib/cg-drive-list";
import type { CGDriveCatalogProduct } from "../lib/cg-drive-products";
import {
  cgefRemittance,
  cgefRemittanceCsv,
  driveDesigneeSnapshot,
  driveShares,
  validateSchoolChoice,
  CG_STUDENT_ONLY_SLUG,
  type CGProgramRow,
  type CGRemittanceOrder,
  type CGSnapshotChild,
  type CGTeamRow,
} from "../lib/cg-schools";
import {
  CG_ANONYMOUS_SUPPORTER,
  CG_LOOKUP_LIMITS,
  CG_LOOKUP_WINDOW_MS,
  CG_SUPPORT_CODE_ALPHABET,
  consentText,
  findStudents,
  lookupAllowed,
  newSupportCode,
  studentAccess,
  studentByCode,
  studentLabel,
  studentLine,
  supportLink,
  supportersSummary,
  visibleStudents,
  withRegeneratedCode,
  type CGStudentRecord,
  type CGStudentVia,
} from "../lib/cg-students";
import type { Designation } from "../lib/designation";

const PROGRAMS: CGProgramRow[] = [
  ...CG_SCHOOLS.map((s) => ({ slug: s.slug, name: s.name, short_name: s.shortName, kind: "school", level: s.level, payee_name: s.payeeName })),
  ...CG_ORGS.map((o) => ({ slug: o.slug, name: o.name, short_name: o.shortName, kind: "league", level: null, payee_name: null })),
  { slug: "cgef", name: CGEF_NAME, short_name: "CGEF", kind: "foundation", level: null, payee_name: CGEF_NAME },
];
const TEAMS: CGTeamRow[] = [
  ...CG_SCHOOLS.flatMap((s) => s.activities.map((a) => ({ program_slug: s.slug, slug: a.slug, name: a.name }))),
  ...CG_ORGS.flatMap((o) => o.teams.map((t) => ({ program_slug: o.slug, slug: t.slug, name: t.name }))),
];

// One product whose contribution is $5.00 a unit: $4.00 child share, $1.00 school share.
const PRODUCT = {
  product_id: "P1",
  active: true,
  fanpact_price: 10,
  contribution_per_unit: 5,
  child_share_per_unit: 4,
  team_share_per_unit: 1,
} as CGDriveCatalogProduct;
const LIST = [{ product_id: "P1", qty: 3, suggested: false, touched: true }];

const ALEX: CGSnapshotChild = {
  id: "alex",
  first_name: "Alex",
  last_name: "Testerson",
  status: "verified",
  school_slug: "cghs",
  share_activity_slug: "football",
};

function shares(designation: { type: string; target_id: string | null } | null, child: CGSnapshotChild | null = null) {
  const snapshot = driveDesigneeSnapshot({ designation, child, programs: PROGRAMS, teams: TEAMS });
  return { snapshot, shares: driveShares(snapshot, driveTotals(LIST, [PRODUCT], snapshot.designation)) };
}

describe("Center Grove contribution rules", () => {
  it("child: 80% to the child (paid to the guardian), 20% to the school share", () => {
    const general = shares({ type: "child", target_id: "alex" }, { ...ALEX, share_activity_slug: "general" });
    expect(general.shares).toEqual({ guardian: 12, school: 3, cgef: 0, league: 0 });
    expect(general.snapshot.school).toMatchObject({ slug: "cghs", activitySlug: "general" });

    const activity = shares({ type: "child", target_id: "alex" }, ALEX);
    expect(activity.shares).toEqual({ guardian: 12, school: 3, cgef: 0, league: 0 });
    expect(activity.snapshot.school).toMatchObject({ slug: "cghs", activitySlug: "football" });
  });

  it("Student only: the child's 20% goes to the foundation, nothing to the school", () => {
    const { snapshot, shares: s } = shares({ type: "child", target_id: "alex" }, { ...ALEX, share_activity_slug: CG_STUDENT_ONLY_SLUG });
    expect(s).toEqual({ guardian: 12, school: 0, cgef: 3, league: 0 });
    expect(snapshot).toMatchObject({ designation: "child", school: null, cgef: "student_only", childShareName: CGEF_NAME });
    // A child with no school yet is treated the same way.
    expect(shares({ type: "child", target_id: "alex" }, { ...ALEX, school_slug: null }).shares).toEqual({ guardian: 12, school: 0, cgef: 3, league: 0 });
  });

  it("school, activity, league or the foundation: 100% there", () => {
    expect(shares({ type: "program", target_id: "cghs" }).shares).toEqual({ guardian: 0, school: 15, cgef: 0, league: 0 });
    expect(shares({ type: "team", target_id: "cghs/band" }).shares).toEqual({ guardian: 0, school: 15, cgef: 0, league: 0 });
    expect(shares({ type: "program", target_id: "cgyb-baseball" }).shares).toEqual({ guardian: 0, school: 0, cgef: 0, league: 15 });
    expect(shares({ type: "team", target_id: "cgyb-baseball/majors" }).shares).toEqual({ guardian: 0, school: 0, cgef: 0, league: 15 });
    const chosen = shares({ type: "program", target_id: "cgef" });
    expect(chosen.shares).toEqual({ guardian: 0, school: 0, cgef: 15, league: 0 });
    expect(chosen.snapshot).toMatchObject({ designation: "program", designeeName: CGEF_NAME, cgef: "chosen", school: null });
  });

  it("no designation: everything goes to the Center Grove Education Foundation", () => {
    for (const designation of [null, { type: "alliance", target_id: null }, { type: "program", target_id: "gone" }]) {
      const { snapshot, shares: s } = shares(designation);
      expect(s).toEqual({ guardian: 0, school: 0, cgef: 15, league: 0 });
      expect(snapshot).toMatchObject({ designation: "alliance", designeeName: CGEF_NAME, cgef: "undesignated" });
    }
    expect(CG_GENERAL_DESIGNATION.name).toBe("Center Grove Education Foundation");
  });

  it("choosing the foundation from a school page designates the foundation, not the school", () => {
    expect(cgChoiceFromDesignation(CG_CGEF_DESIGNATION)).toEqual({ type: "program", targetId: "cgef" });
    expect(cgDesignationFromChoice({ type: "program", targetId: "cgef" }, [])).toEqual(CG_CGEF_DESIGNATION);
  });

  it("a child's school share may be Student only", () => {
    const choice = { schoolSlug: "cghs", grade: "10", activities: [], shareActivitySlug: CG_STUDENT_ONLY_SLUG };
    const result = validateSchoolChoice(choice, PROGRAMS, TEAMS);
    expect(result.ok && result.value.shareActivitySlug).toBe("cgef");
  });
});

describe("Center Grove foundation remittance", () => {
  const order = (over: Partial<CGRemittanceOrder>): CGRemittanceOrder => ({
    status: "paid",
    isDemo: false,
    driveQuarter: "2027-Q1",
    schoolSlug: null,
    schoolName: null,
    schoolPayeeName: null,
    activitySlug: null,
    activityName: null,
    schoolContribution: 0,
    cgefContribution: 0,
    cgefSource: null,
    ...over,
  });

  it("totals the foundation's share by where it came from, leaving out demo, unpaid and older orders", () => {
    const [q] = cgefRemittance(
      [
        order({ cgefContribution: 10, cgefSource: "undesignated" }),
        order({ cgefContribution: 4.5, cgefSource: "chosen" }),
        order({ cgefContribution: 1.25, cgefSource: "student_only" }),
        order({ cgefContribution: 2, cgefSource: "student_only", status: "picked_up" }),
        order({ cgefContribution: 99, cgefSource: "chosen", isDemo: true }),
        order({ cgefContribution: 99, cgefSource: "chosen", isDemo: null }),
        order({ cgefContribution: 99, cgefSource: "chosen", status: "pending" }),
        // An order from before the foundation: its saved designee stays as recorded.
        order({ cgefContribution: 0, cgefSource: null }),
      ],
      ["2027-Q1"],
    );
    expect(q).toEqual({
      driveQuarter: "2027-Q1",
      payeeName: CGEF_NAME,
      total: 17.75,
      orders: 4,
      undesignated: 10,
      chosen: 4.5,
      studentOnly: 3.25,
    });
    expect(cgefRemittanceCsv(q!)).toContain("Center Grove Education Foundation,2027-Q1,Student-only children (20% share),3.25");
  });
});

const child = (over: Partial<CGStudentRecord>): CGStudentRecord => ({
  id: "alex",
  firstName: "Alex",
  lastName: "Testerson",
  status: "verified",
  searchConsent: true,
  supportCode: "AX7K2P",
  schoolSlug: "cghs",
  grade: "10",
  ...over,
});

describe("Center Grove: Find a student", () => {
  const roster = [
    child({}),
    child({ id: "jordan", firstName: "Jordan", supportCode: "JD4444", searchConsent: false }),
    child({ id: "riley", firstName: "Riley", lastName: "Sample", supportCode: "RS5555", status: "pending" }),
    child({ id: "mary", firstName: "Mary Ann", lastName: "Van Dyke", supportCode: "MA6666" }),
  ];

  it("finds a verified, shared student on the exact full name, ignoring case and extra spaces", () => {
    expect(findStudents(roster, "alex", "TESTERSON").map((c) => c.id)).toEqual(["alex"]);
    expect(findStudents(roster, "  Alex ", " Testerson  ").map((c) => c.id)).toEqual(["alex"]);
    expect(findStudents(roster, "mary   ann", "van  dyke").map((c) => c.id)).toEqual(["mary"]);
  });

  it("partial names return nothing", () => {
    for (const [first, last] of [
      ["Al", "Testerson"],
      ["Alex", "Test"],
      ["Alex", ""],
      ["", "Testerson"],
      ["Alex", "T"],
      ["A", "T"],
      ["Alexander", "Testerson"],
      ["Mary", "Van Dyke"],
      ["%", "%"],
    ] as const) {
      expect(findStudents(roster, first, last)).toEqual([]);
    }
  });

  it("no consent = not findable by search, but the link still works", () => {
    expect(findStudents(roster, "Jordan", "Testerson")).toEqual([]);
    expect(studentByCode(roster, "JD4444")?.id).toBe("jordan");
    expect(studentByCode(roster, " jd-4444 ")?.id).toBe("jordan");
    expect(studentAccess({ child: roster[1]!, saved: null, code: "JD4444" })).toEqual({ allowed: true, via: "code", changed: true });
    expect(studentAccess({ child: roster[1]!, saved: null, code: null })).toEqual({ allowed: false });
  });

  it("a pending or rejected child is never found, by name or by code", () => {
    expect(findStudents(roster, "Riley", "Sample")).toEqual([]);
    expect(studentByCode(roster, "RS5555")).toBeNull();
    expect(studentAccess({ child: child({ status: "rejected" }), saved: "code", code: "AX7K2P" })).toEqual({ allowed: false });
    expect(studentAccess({ child: null, saved: "code", code: null })).toEqual({ allowed: false });
  });

  it("shows only first name, last initial, school and grade", () => {
    expect(studentLabel("Alex", "Testerson")).toBe("Alex T.");
    expect(studentLine(child({}), "Center Grove High School", true)).toBe("Alex T. - Center Grove High School - Grade 10");
    expect(studentLine(child({ grade: "K" }), "Pleasant Grove Elementary", true)).toBe("Alex T. - Pleasant Grove Elementary - Kindergarten");
    // Without the guardian's consent a link holder sees the name alone.
    expect(studentLine(child({}), "Center Grove High School", false)).toBe("Alex T.");
    expect(cgStudentDesignation({ id: "alex", label: "Alex T.", firstName: "Alex" }).name).toBe("Alex T.");
  });

  it("uses the child's first name instead of a pronoun in the consent wording", () => {
    expect(consentText("Alex")).toBe(
      "Let family and friends find Alex on the Center Grove storefront so they can direct their contributions to Alex. Only Alex's first name, last initial, school and grade will be shown, and only to people who search Alex's full name. You can turn this off at any time.",
    );
  });

  it("limits lookups per visitor", () => {
    const now = 1_800_000_000_000;
    const recent = (n: number) => Array.from({ length: n }, (_, i) => now - i * 1000);
    expect(lookupAllowed(recent(CG_LOOKUP_LIMITS.search - 1), now, "search")).toBe(true);
    expect(lookupAllowed(recent(CG_LOOKUP_LIMITS.search), now, "search")).toBe(false);
    expect(lookupAllowed(recent(CG_LOOKUP_LIMITS.search), now, "code")).toBe(true);
    // Older lookups fall out of the window.
    const old = Array.from({ length: 50 }, () => now - CG_LOOKUP_WINDOW_MS - 1);
    expect(lookupAllowed(old, now, "search")).toBe(true);
  });
});

describe("Center Grove: family codes", () => {
  it("makes 6-character codes without look-alike characters", () => {
    const code = newSupportCode([0, 31, 32, 255, 7, 100, 9, 9]);
    expect(code).toHaveLength(6);
    for (const ch of code) expect(CG_SUPPORT_CODE_ALPHABET).toContain(ch);
    expect(CG_SUPPORT_CODE_ALPHABET).toHaveLength(32);
    expect(CG_SUPPORT_CODE_ALPHABET).not.toMatch(/[IO01]/);
    expect(supportLink("AX7K2P")).toBe("https://centergrove-fanpact-hub.lovable.app/center-grove/s/AX7K2P");
  });

  it("regenerating a code retires only the old one", () => {
    const before = [child({}), child({ id: "jordan", firstName: "Jordan", supportCode: "JD4444" })];
    const after = withRegeneratedCode(before, "alex", "NEW999");
    expect(studentByCode(after, "AX7K2P")).toBeNull();
    expect(studentByCode(after, "NEW999")?.id).toBe("alex");
    // The sibling's code is untouched.
    expect(studentByCode(after, "JD4444")?.id).toBe("jordan");
    // Someone who joined with the old code stays connected; the old code lets nobody new in.
    expect(studentAccess({ child: after[0]!, saved: "code", code: null }).allowed).toBe(true);
    expect(studentAccess({ child: { ...after[0]!, searchConsent: false }, saved: null, code: "AX7K2P" })).toEqual({ allowed: false });
  });
});

describe("Center Grove: My students", () => {
  const saved: Array<{ childId: string; via: CGStudentVia }> = [
    { childId: "alex", via: "search" },
    { childId: "jordan", via: "code" },
    { childId: "riley", via: "search" },
  ];
  const all = [
    child({}),
    child({ id: "jordan", firstName: "Jordan", supportCode: "JD4444" }),
    child({ id: "riley", firstName: "Riley", lastName: "Sample", supportCode: "RS5555" }),
  ];
  const ids = (children: CGStudentRecord[]) => visibleStudents(saved, children).map((v) => v.child.id);

  it("turning consent off hides search-found students but keeps code-joined ones", () => {
    expect(ids(all)).toEqual(["alex", "jordan", "riley"]);
    const off = all.map((c) => ({ ...c, searchConsent: false }));
    expect(ids(off)).toEqual(["jordan"]);
    // Turned back on: the search-found students return.
    expect(ids(off.map((c) => ({ ...c, searchConsent: true })))).toEqual(["alex", "jordan", "riley"]);
  });

  it("rejected or removed children disappear for everyone", () => {
    expect(ids(all.map((c) => (c.id === "jordan" ? { ...c, status: "rejected" } : c)))).toEqual(["alex", "riley"]);
    expect(ids(all.filter((c) => c.id !== "jordan"))).toEqual(["alex", "riley"]);
  });

  it("saved students switch correctly and orders snapshot the selected student", async () => {
    const people = [
      { id: "alex", firstName: "Alex", status: "verified", label: "Alex T." },
      { id: "jordan", firstName: "Jordan", status: "verified", label: "Jordan T." },
    ];
    const records: Record<string, CGSnapshotChild> = {
      alex: { ...ALEX, supporter: true },
      jordan: { ...ALEX, id: "jordan", first_name: "Jordan", school_slug: "mge", share_activity_slug: "general", supporter: true },
    };
    const state: { account: CGDesignationDTO | null; browser: Designation | null; codes: Array<string | undefined> } = {
      account: null,
      browser: null,
      codes: [],
    };
    const deps = {
      signedIn: true,
      saveAccount: async (choice: CGDesignationDTO, code?: string) => {
        state.account = choice;
        state.codes.push(code);
        return { ok: true };
      },
      setBrowser: (d: Designation) => {
        state.browser = d;
      },
    };
    const orderFor = () =>
      driveDesigneeSnapshot({
        designation: state.account ? { type: state.account.type, target_id: state.account.targetId } : null,
        child: state.account?.targetId ? (records[state.account.targetId] ?? null) : null,
        programs: PROGRAMS,
        teams: TEAMS,
      });

    await designateCG(cgStudentDesignation(people[0]!), deps);
    expect(state.account).toEqual({ type: "child", targetId: "alex" });
    expect(state.browser?.name).toBe("Alex T.");
    expect(orderFor()).toMatchObject({ designation: "child", childId: "alex", childFirstName: "Alex", designeeName: "Alex T.", childShareName: "Alex's school" });

    // Switch: one designee at a time, and the next order follows the new choice.
    await designateCG(cgStudentDesignation(people[1]!, "JD4444"), deps);
    expect(state.account).toEqual({ type: "child", targetId: "jordan" });
    expect(state.codes).toEqual([undefined, "JD4444"]);
    const next = orderFor();
    expect(next).toMatchObject({ designation: "child", childId: "jordan", childFirstName: "Jordan", designeeName: "Jordan T." });
    expect(next.school).toMatchObject({ slug: "mge", activitySlug: "general" });
    // The account's choice shows in the green bar as "Jordan T.", never the full name.
    expect(cgDesignationFromChoice(state.account, people).name).toBe("Jordan T.");
    // A student this account may no longer support falls back to no designation.
    expect(driveDesigneeSnapshot({ designation: { type: "child", target_id: "alex" }, child: null, programs: PROGRAMS, teams: TEAMS })).toMatchObject({
      designation: "alliance",
      designeeName: CGEF_NAME,
    });
  });

  it("keeps a link-joined student after sign-out, but not a child or a search-found student", () => {
    const viaLink = cgStudentDesignation({ id: "alex", label: "Alex T.", firstName: "Alex" }, "AX7K2P");
    const viaSearch = cgStudentDesignation({ id: "alex", label: "Alex T.", firstName: "Alex" });
    expect(cgSupportCodeOf(viaLink)).toBe("AX7K2P");
    expect(cgChoiceFromDesignation(viaLink)).toEqual({ type: "child", targetId: "alex" });
    expect(cgClearsOnSignOut(viaLink)).toBe(false);
    expect(cgClearsOnSignOut(viaSearch)).toBe(true);
  });

  it("shows a supporter's name to the guardian only when the supporter allows it", () => {
    const summary = supportersSummary(
      [
        { userId: "u1", showName: true, name: "Grandma Rose" },
        { userId: "u2", showName: false, name: "Uncle Hidden" },
      ],
      [
        { userId: "u1", contribution: 4.1 },
        { userId: "u1", contribution: 1.2 },
        { userId: "u2", contribution: 9 },
      ],
    );
    expect(summary.count).toBe(2);
    expect(summary.total).toBe(14.3);
    expect(summary.supporters).toEqual([
      { name: CG_ANONYMOUS_SUPPORTER, total: 9 },
      { name: "Grandma Rose", total: 5.3 },
    ]);
    expect(JSON.stringify(summary)).not.toContain("Uncle Hidden");
  });
});
