import { describe, expect, it } from "vitest";
import { CGEF_NAME, type CGDesignationDTO } from "../lib/cg-account-shared";
import { CG_ORGS } from "../data/center-grove-orgs";
import { CG_SCHOOLS, getCGSchool } from "../data/center-grove-schools";
import {
  CG_GENERAL_DESIGNATION,
  cgActivityDesignation,
  cgChildDesignation,
  cgChildSupportLabel,
  cgChoiceFromDesignation,
  cgDesignationFromChoice,
  cgLeagueDesignation,
  cgSchoolDesignation,
  cgTeamDesignation,
  designateCG,
  reconcileCGDesignation,
  sameCGChoice,
} from "../lib/cg-designation";
import { driveDesigneeSnapshot, type CGProgramRow, type CGSnapshotChild, type CGTeamRow } from "../lib/cg-schools";
import type { Designation } from "../lib/designation";

const PROGRAMS: CGProgramRow[] = [
  ...CG_SCHOOLS.map((s) => ({ slug: s.slug, name: s.name, short_name: s.shortName, kind: "school", level: s.level, payee_name: s.payeeName })),
  ...CG_ORGS.map((o) => ({ slug: o.slug, name: o.name, short_name: o.shortName, kind: "league", level: null, payee_name: null })),
];
const TEAMS: CGTeamRow[] = [
  ...CG_SCHOOLS.flatMap((s) => s.activities.map((a) => ({ program_slug: s.slug, slug: a.slug, name: a.name }))),
  ...CG_ORGS.flatMap((o) => o.teams.map((t) => ({ program_slug: o.slug, slug: t.slug, name: t.name }))),
];

const cghs = getCGSchool("cghs")!;
const football = cghs.activities.find((a) => a.slug === "football")!;
const general = cghs.activities.find((a) => a.slug === "general")!;
const baseball = CG_ORGS.find((o) => o.slug === "cgyb-baseball")!;
const majors = baseball.teams.find((t) => t.slug === "majors")!;
const ALEX_ID = "11111111-1111-4111-8111-111111111111";
const alex = { id: ALEX_ID, firstName: "Alex", status: "verified" };

/** Stand-ins for the two places a choice lives: the account row and the browser. */
function places(start: { account?: CGDesignationDTO | null; browser?: Designation | null } = {}) {
  const state = { account: start.account ?? null, browser: start.browser ?? null, accountSaves: 0 };
  return {
    state,
    deps: (signedIn: boolean, ok = true) => ({
      signedIn,
      saveAccount: async (choice: CGDesignationDTO) => {
        state.accountSaves += 1;
        if (ok) state.account = choice;
        return { ok };
      },
      setBrowser: (d: Designation) => {
        state.browser = d;
      },
    }),
  };
}

/** What a Pantry Drive order records, read the way checkout reads it: from the account row only. */
function orderSnapshot(account: CGDesignationDTO | null, child: CGSnapshotChild | null = null) {
  return driveDesigneeSnapshot({
    designation: account ? { type: account.type, target_id: account.targetId } : null,
    child,
    programs: PROGRAMS,
    teams: TEAMS,
  });
}

describe("browser designation <-> account choice", () => {
  it("maps every school, activity, league and team both ways", () => {
    const all: Designation[] = [
      ...CG_SCHOOLS.flatMap((s) => [cgSchoolDesignation(s), ...s.activities.map((a) => cgActivityDesignation(s, a))]),
      ...CG_ORGS.flatMap((o) => [cgLeagueDesignation(o), ...o.teams.map((t) => cgTeamDesignation(o, t))]),
    ];
    for (const d of all) {
      const choice = cgChoiceFromDesignation(d);
      expect(choice, d.code).not.toBeNull();
      expect(cgDesignationFromChoice(choice, []).name).toBe(d.name);
    }
  });

  it("treats a school's General activity as the whole school", () => {
    expect(cgChoiceFromDesignation(cgActivityDesignation(cghs, general))).toEqual({ type: "program", targetId: "cghs" });
    expect(cgChoiceFromDesignation(cgActivityDesignation(cghs, football))).toEqual({ type: "team", targetId: "cghs/football" });
    expect(cgChoiceFromDesignation(cgTeamDesignation(baseball, majors))).toEqual({ type: "team", targetId: "cgyb-baseball/majors" });
  });

  it("maps the foundation and a child", () => {
    expect(cgChoiceFromDesignation(CG_GENERAL_DESIGNATION)).toEqual({ type: "alliance", targetId: null });
    expect(cgChoiceFromDesignation(cgChildDesignation(alex))).toEqual({ type: "child", targetId: ALEX_ID });
    expect(cgDesignationFromChoice({ type: "child", targetId: ALEX_ID }, [alex]).name).toBe("Alex");
  });

  it("falls back to the foundation for anything unknown, and for a rejected or missing child", () => {
    expect(cgChoiceFromDesignation({ kind: "team", name: "Made up", code: "NOPE" })).toBeNull();
    expect(cgDesignationFromChoice({ type: "team", targetId: "cghs/nope" }, []).name).toBe(CGEF_NAME);
    expect(cgDesignationFromChoice({ type: "child", targetId: ALEX_ID }, []).name).toBe(CGEF_NAME);
    expect(cgDesignationFromChoice({ type: "child", targetId: ALEX_ID }, [{ ...alex, status: "rejected" }]).name).toBe(CGEF_NAME);
    // The school asked for a recheck: the green bar stops naming the child, like the order does.
    expect(cgDesignationFromChoice({ type: "child", targetId: ALEX_ID }, [{ ...alex, status: "pending", recheck: true }]).name).toBe(CGEF_NAME);
    expect(cgDesignationFromChoice(null, []).name).toBe(CGEF_NAME);
  });

  it("words the child option as the owner asked", () => {
    expect(cgChildSupportLabel("Alex")).toBe("Support Alex - 80% to Alex, 20% to Alex's school");
  });

  it("no saved choice and the foundation are the same choice", () => {
    expect(sameCGChoice(null, { type: "alliance", targetId: null })).toBe(true);
    expect(sameCGChoice({ type: "program", targetId: "cghs" }, { type: "program", targetId: "cgmsc" })).toBe(false);
  });
});

describe("a Designate click", () => {
  it("signed in: changes the account choice and the everyday choice together", async () => {
    const { state, deps } = places({ account: { type: "alliance", targetId: null } });
    const d = cgActivityDesignation(cghs, football);
    const result = await designateCG(d, deps(true));
    expect(result).toEqual({ ok: true, saved: "account-and-browser" });
    expect(state.account).toEqual({ type: "team", targetId: "cghs/football" });
    expect(state.browser).toEqual(d);
    // Both now name the same designee.
    expect(cgDesignationFromChoice(state.account, []).name).toBe(state.browser?.name);
  });

  it("signed in: works for a league, a team, a child and the foundation", async () => {
    for (const d of [cgLeagueDesignation(baseball), cgTeamDesignation(baseball, majors), cgChildDesignation(alex), CG_GENERAL_DESIGNATION]) {
      const { state, deps } = places();
      await designateCG(d, deps(true));
      expect(state.browser).toEqual(d);
      expect(sameCGChoice(state.account, cgChoiceFromDesignation(d))).toBe(true);
      expect(state.account).not.toBeNull();
    }
  });

  it("signed in: when the account can't be saved, the everyday choice is left alone too", async () => {
    const before = cgSchoolDesignation(cghs);
    const { state, deps } = places({ account: { type: "program", targetId: "cghs" }, browser: before });
    const result = await designateCG(cgTeamDesignation(baseball, majors), deps(true, false));
    expect(result.ok).toBe(false);
    expect(state.account).toEqual({ type: "program", targetId: "cghs" });
    expect(state.browser).toEqual(before);
  });

  it("signed in: an unknown choice changes nothing", async () => {
    const { state, deps } = places();
    const result = await designateCG({ kind: "team", name: "Made up", code: "NOPE" }, deps(true));
    expect(result).toEqual({ ok: false, reason: "unknown" });
    expect(state.accountSaves).toBe(0);
    expect(state.browser).toBeNull();
  });

  it("signed out: changes the browser only", async () => {
    const { state, deps } = places({ account: { type: "program", targetId: "cgmsc" } });
    const d = cgSchoolDesignation(cghs);
    expect(await designateCG(d, deps(false))).toEqual({ ok: true, saved: "browser" });
    expect(state.browser).toEqual(d);
    expect(state.accountSaves).toBe(0);
    expect(state.account).toEqual({ type: "program", targetId: "cgmsc" });
  });
});

describe("Pantry Drive order snapshots use the account designation", () => {
  it("records the designee a signed-in Designate click saved", async () => {
    const { state, deps } = places();
    await designateCG(cgActivityDesignation(cghs, football), deps(true));
    const snapshot = orderSnapshot(state.account);
    expect(snapshot.designation).toBe("team");
    expect(snapshot.designeeName).toBe(state.browser?.name);
    expect(snapshot.school).toMatchObject({ slug: "cghs", activitySlug: "football" });
  });

  it("records a league team chosen from a league page", async () => {
    const { state, deps } = places();
    await designateCG(cgTeamDesignation(baseball, majors), deps(true));
    const snapshot = orderSnapshot(state.account);
    expect(snapshot.leagueTeam).toEqual({ programSlug: "cgyb-baseball", teamSlug: "majors" });
    expect(snapshot.school).toBeNull();
  });

  it("records the child chosen in the Designate dialog, with the school share", async () => {
    const { state, deps } = places();
    await designateCG(cgChildDesignation(alex), deps(true));
    const snapshot = orderSnapshot(state.account, {
      id: ALEX_ID,
      first_name: "Alex",
      last_name: "Testerson",
      status: "verified",
      school_slug: "cghs",
      share_activity_slug: "football",
    });
    expect(snapshot.designation).toBe("child");
    expect(snapshot.childFirstName).toBe("Alex");
    expect(snapshot.school).toMatchObject({ slug: "cghs", activitySlug: "football" });
  });

  it("ignores a choice made in the browser while signed out", async () => {
    const { state, deps } = places({ account: { type: "program", targetId: "cgmsc" } });
    await designateCG(cgActivityDesignation(cghs, football), deps(false));
    const snapshot = orderSnapshot(state.account);
    expect(snapshot.designeeName).toBe("CGMSC General Fund");
    expect(snapshot.school?.slug).toBe("cgmsc");
  });

  it("falls back to the foundation when the account never chose", () => {
    expect(orderSnapshot(null).designeeName).toBe(CGEF_NAME);
  });
});

describe("signing in with a choice already in the browser", () => {
  const school: CGDesignationDTO = { type: "program", targetId: "cghs" };
  const league: CGDesignationDTO = { type: "program", targetId: "cgyb-baseball" };

  it("asks once when the browser and the account chose differently", () => {
    expect(reconcileCGDesignation({ browser: school, account: league, synced: false })).toBe("ask");
    expect(reconcileCGDesignation({ browser: school, account: { type: "alliance", targetId: null }, synced: false })).toBe("ask");
    // Once answered on this browser, the account simply wins.
    expect(reconcileCGDesignation({ browser: school, account: league, synced: true })).toBe("account");
  });

  it("does not ask when they already agree", () => {
    expect(reconcileCGDesignation({ browser: school, account: school, synced: false })).toBe("account");
  });

  it("uses the account when the browser holds no choice of its own", () => {
    expect(reconcileCGDesignation({ browser: null, account: league, synced: false })).toBe("account");
    expect(reconcileCGDesignation({ browser: { type: "alliance", targetId: null }, account: league, synced: false })).toBe("account");
  });

  it("saves the browser's choice when the account has never chosen", () => {
    expect(reconcileCGDesignation({ browser: school, account: null, synced: false })).toBe("browser");
  });
});
