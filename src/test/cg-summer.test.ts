import { describe, expect, it } from "vitest";
import { driveDesigneeSnapshot, driveShares, type CGProgramRow, type CGSnapshotChild, type CGTeamRow } from "../lib/cg-schools";
import { adminScope, withinScope } from "../lib/cg-claim";
import { CG_ORGS } from "../data/center-grove-orgs";
import { CG_SCHOOLS } from "../data/center-grove-schools";
import {
  CG_GENERAL_DESIGNATION,
  cgCurrentDesignation,
  cgLeagueDesignation,
  cgSchoolDesignation,
  cgTeamDesignation,
  isCGLeagueDesignation,
} from "../lib/cg-designation";
import {
  CG_LEAGUES_OFF_BROWSER_NOTICE,
  CG_LEAGUES_OFF_NOTE,
  CG_NO_SUMMER,
  CG_SETTINGS_UNKNOWN,
  activeSummerLeague,
  automaticSummerChange,
  centralDate,
  cgNavItems,
  cgShareChoiceLabel,
  changeLogFilter,
  changeSourceLabel,
  designationValueLabel,
  designationPointsToLeague,
  leaguesOffChildChange,
  leaguesOffNotice,
  runLeaguesOff,
  childChangeEntries,
  currentShareOption,
  endSummerSwitch,
  leagueElements,
  leagueShareKey,
  leagueSwitchCounts,
  nextSeasonEnd,
  parseLeagueShareKey,
  runAutomaticSummerChanges,
  schoolFromCode,
  schoolFromCodeLabel,
  schoolMoveCounts,
  summerNoThanks,
  summerReminderDue,
  summerReminderTitle,
  summerSwitch,
  type CGChangeEntry,
  type CGChildShare,
  type CGLeaguesOffStore,
  type CGLoggedChange,
  type CGStoreSettings,
} from "../lib/cg-summer";

const ON: CGStoreSettings = {
  leaguesEnabled: true,
  summerReminderDate: "2027-05-28",
  leagues: [
    { slug: "cgyb-baseball", name: "Center Grove Youth Baseball (CGYB)", shortName: "CGYB", seasonStart: "2027-05-15", seasonEnd: "2027-07-31" },
    { slug: "scsa-soccer", name: "South Central Soccer Academy (SCSA)", shortName: "SCSA", seasonStart: "2027-05-15", seasonEnd: "2027-07-31" },
  ],
};
const OFF: CGStoreSettings = { ...ON, leaguesEnabled: false };

const ALEX: CGChildShare = { schoolSlug: "cghs", grade: "10", shareActivitySlug: "band", ...CG_NO_SUMMER };
const guardian = { status: "verified", payoutGuardian: true };

const PROGRAMS: CGProgramRow[] = [
  { slug: "cghs", name: "Center Grove High School", short_name: "CGHS", kind: "school", level: "high", payee_name: null },
  { slug: "cgyb-baseball", name: "Center Grove Youth Baseball (CGYB)", short_name: "CGYB", kind: "league", level: null, payee_name: null },
];
const TEAMS: CGTeamRow[] = [
  { program_slug: "cghs", slug: "general", name: "General" },
  { program_slug: "cghs", slug: "band", name: "Band" },
  { program_slug: "cgyb-baseball", slug: "majors", name: "Majors" },
];
const snapshotChild = (share: CGChildShare): CGSnapshotChild => ({
  id: "alex",
  first_name: "Alex",
  last_name: "Testerson",
  status: "verified",
  school_slug: share.schoolSlug,
  share_activity_slug: share.shareActivitySlug,
  summer_league_slug: share.summerLeagueSlug,
  summer_team_slug: share.summerTeamSlug,
  summer_until: share.summerUntil,
});
const orderOn = (share: CGChildShare, today: string, settings = ON) =>
  driveDesigneeSnapshot({
    designation: { type: "child", target_id: "alex" },
    child: snapshotChild(share),
    programs: PROGRAMS,
    teams: TEAMS,
    summer: { today, settings },
  });

describe("school from a family code", () => {
  const coded = { verifiedVia: "claim_code", schoolSlug: "cghs", codeSchoolSlug: "cghs" };
  it("is shown as from the family code while the child is at that school", () => {
    expect(schoolFromCode(coded)).toBe(true);
    expect(schoolFromCodeLabel("Center Grove High School")).toBe("Center Grove High School - from your family code");
  });
  it("is still chosen by families without a code", () => {
    expect(schoolFromCode({ verifiedVia: "roster", schoolSlug: "cghs", codeSchoolSlug: null })).toBe(false);
    expect(schoolFromCode({ verifiedVia: "approval", schoolSlug: "cghs", codeSchoolSlug: null })).toBe(false);
    expect(schoolFromCode({ verifiedVia: null, schoolSlug: null, codeSchoolSlug: null })).toBe(false);
  });
  it("no longer says so once the guardian has changed the school", () => {
    expect(schoolFromCode({ ...coded, schoolSlug: "cgms-central" })).toBe(false);
  });
  it("a guardian's change of school is logged as usual", () => {
    const before: CGChildShare = { schoolSlug: "cghs", grade: "9", shareActivitySlug: "general", ...CG_NO_SUMMER };
    const after: CGChildShare = { ...before, schoolSlug: "cgms-central", grade: "8" };
    expect(childChangeEntries(before, after, "guardian", "user-1")).toEqual([
      { field: "school", oldValue: "cghs", newValue: "cgms-central", source: "guardian", actorUserId: "user-1" },
      { field: "grade", oldValue: "9", newValue: "8", source: "guardian", actorUserId: "user-1" },
      { field: "share", oldValue: "cghs/general", newValue: "cgms-central/general", source: "guardian", actorUserId: "user-1" },
    ]);
  });
});

describe("summer leagues switched off: league choices move to the default", () => {
  const LEAGUES = ["cgyb-baseball", "scsa-soccer"];
  const SUMMER: CGChildShare = {
    ...ALEX,
    summerLeagueSlug: "cgyb-baseball",
    summerTeamSlug: "majors",
    summerUntil: "2027-07-31",
    summerAuto: true,
    summerAnsweredYear: 2027,
  };
  it("knows which designations point to a league or a league team", () => {
    expect(designationPointsToLeague({ type: "program", targetId: "cgyb-baseball" }, LEAGUES)).toBe(true);
    expect(designationPointsToLeague({ type: "team", targetId: "scsa-soccer/u10" }, LEAGUES)).toBe(true);
    expect(designationPointsToLeague({ type: "program", targetId: "cghs" }, LEAGUES)).toBe(false);
    expect(designationPointsToLeague({ type: "team", targetId: "cghs/band" }, LEAGUES)).toBe(false);
    expect(designationPointsToLeague({ type: "program", targetId: "cgef" }, LEAGUES)).toBe(false);
    expect(designationPointsToLeague({ type: "child", targetId: "cgyb-baseball" }, LEAGUES)).toBe(false);
    expect(designationPointsToLeague({ type: "alliance", targetId: null }, LEAGUES)).toBe(false);
  });
  it("a child on a summer switch returns to the school choice saved before the switch", () => {
    const change = leaguesOffChildChange(SUMMER, "2027-06-10");
    expect(change).toEqual({ moved: true, patch: { summerLeagueSlug: null, summerTeamSlug: null, summerUntil: null, summerAuto: false } });
    const after = { ...SUMMER, ...change?.patch };
    expect(after.shareActivitySlug).toBe("band");
    expect(orderOn(after, "2027-06-10", OFF).school?.activitySlug).toBe("band");
  });
  it("only a child with no saved school choice goes to the General Fund", () => {
    const none: CGChildShare = { ...SUMMER, shareActivitySlug: "" };
    const change = leaguesOffChildChange(none, "2027-06-10");
    expect(change?.moved).toBe(true);
    expect(change?.patch.shareActivitySlug).toBe("general");
    expect(orderOn({ ...none, ...change?.patch }, "2027-06-10", OFF).school?.activitySlug).toBe("general");
  });
  it("a league only remembered for next summer is forgotten without moving the school choice", () => {
    const remembered: CGChildShare = { ...SUMMER, summerUntil: null };
    const change = leaguesOffChildChange(remembered, "2027-10-01");
    expect(change).toEqual({ moved: false, patch: { summerLeagueSlug: null, summerTeamSlug: null, summerUntil: null, summerAuto: false } });
    expect(leaguesOffChildChange(ALEX, "2027-10-01")).toBeNull();
  });
  it("moves and logs every league choice once, and leaves the rest alone", async () => {
    const designations = [
      { userId: "u1", type: "program", targetId: "cgyb-baseball" as string | null },
      { userId: "u2", type: "team", targetId: "scsa-soccer/u10" },
      { userId: "u3", type: "team", targetId: "cghs/band" },
      { userId: "u4", type: "child", targetId: "alex" },
      { userId: "u5", type: "alliance", targetId: null },
    ];
    const children: Array<CGChildShare & { id: string }> = [
      { id: "alex", ...SUMMER },
      { id: "sam", ...ALEX },
    ];
    const designationLog: Array<{ userId: string; old: string; note: string }> = [];
    const childLog: Array<{ childId: string; log: CGChangeEntry[] }> = [];
    const store: CGLeaguesOffStore = {
      designations: async () => designations.map((d) => ({ ...d })),
      moveDesignation: async (userId, old, note) => {
        const row = designations.find((d) => d.userId === userId && d.type === old.type && d.targetId === old.targetId);
        if (!row) return false;
        row.type = "alliance";
        row.targetId = null;
        designationLog.push({ userId, old: `${old.type}:${old.targetId}`, note });
        return true;
      },
      children: async () => children.map((c) => ({ ...c })),
      apply: async (childId, patch, log) => {
        Object.assign(children.find((c) => c.id === childId) ?? {}, patch);
        childLog.push({ childId, log });
      },
    };
    expect(await runLeaguesOff(store, "2027-06-10", LEAGUES)).toEqual({ designations: 2, children: 1 });
    // Designations -> the Center Grove Education Foundation (no designation), logged with the reason.
    expect(designations.map((d) => `${d.type}:${d.targetId}`)).toEqual([
      "alliance:null", "alliance:null", "team:cghs/band", "child:alex", "alliance:null",
    ]);
    expect(designationLog).toEqual([
      { userId: "u1", old: "program:cgyb-baseball", note: "leagues turned off" },
      { userId: "u2", old: "team:scsa-soccer/u10", note: "leagues turned off" },
    ]);
    // The child's share -> the school choice saved before the switch, logged as "automatic - leagues turned off".
    expect(childLog).toEqual([
      {
        childId: "alex",
        log: [{
          field: "share", oldValue: "league:cgyb-baseball/majors", newValue: "cghs/band",
          source: "automatic", actorUserId: null, note: "leagues turned off",
        }],
      },
    ]);
    expect(changeSourceLabel("automatic", CG_LEAGUES_OFF_NOTE)).toBe("Automatic - leagues turned off");
    // Running it again finds nothing left to move.
    expect(await runLeaguesOff(store, "2027-06-10", LEAGUES)).toEqual({ designations: 0, children: 0 });
  });
  it("words the one-time dashboard notice", () => {
    expect(leaguesOffNotice("Center Grove Education Foundation")).toBe(
      "Summer leagues are no longer on this storefront, so we've moved your choice to Center Grove Education Foundation. You can change it any time.",
    );
    expect(leaguesOffNotice("CGHS · Band")).toBe(
      "Summer leagues are no longer on this storefront, so we've moved your choice to CGHS · Band. You can change it any time.",
    );
    expect(CG_LEAGUES_OFF_BROWSER_NOTICE).toBe(
      "Summer leagues are no longer on this storefront, so we've switched your choice to the Center Grove Education Foundation.",
    );
  });
  it("an order already placed keeps its recorded designee; only later orders follow the move", () => {
    const placed = orderOn(SUMMER, "2027-06-10");
    const change = leaguesOffChildChange(SUMMER, "2027-06-10");
    const later = orderOn({ ...SUMMER, ...change?.patch }, "2027-06-11", OFF);
    expect(placed.childShareName).toBe("Majors · CGYB");
    expect(placed.childLeague?.programSlug).toBe("cgyb-baseball");
    expect(later.childLeague).toBeNull();
    expect(later.school?.activitySlug).toBe("band");
  });
  it("an order for a league designation placed while leagues are off goes to the foundation", () => {
    const order = (type: string, target_id: string, settings: CGStoreSettings) =>
      driveDesigneeSnapshot({ designation: { type, target_id }, child: null, programs: PROGRAMS, teams: TEAMS, summer: { today: "2027-06-10", settings } });
    expect(order("program", "cgyb-baseball", ON).designeeName).toBe("Center Grove Youth Baseball (CGYB)");
    expect(order("program", "cgyb-baseball", OFF)).toMatchObject({ designation: "alliance", designeeName: "Center Grove Education Foundation", cgef: "undesignated" });
    expect(order("team", "cgyb-baseball/majors", OFF)).toMatchObject({ designation: "alliance", leagueTeam: null });
    expect(order("team", "cghs/band", OFF).designeeName).toBe("CGHS · Band");
  });
  it("a signed-out browser's league choice reads as the foundation while leagues are off", () => {
    const league = cgLeagueDesignation(CG_ORGS[0]!);
    const team = cgTeamDesignation(CG_ORGS[0]!, CG_ORGS[0]!.teams[0]!);
    const school = cgSchoolDesignation(CG_SCHOOLS[0]!);
    expect(isCGLeagueDesignation(league)).toBe(true);
    expect(isCGLeagueDesignation(team)).toBe(true);
    expect(isCGLeagueDesignation(school)).toBe(false);
    expect(isCGLeagueDesignation(CG_GENERAL_DESIGNATION)).toBe(false);
    expect(cgCurrentDesignation(league, [], undefined, { leaguesOff: true })).toEqual(CG_GENERAL_DESIGNATION);
    expect(cgCurrentDesignation(team, [], undefined, { leaguesOff: true })).toEqual(CG_GENERAL_DESIGNATION);
    expect(cgCurrentDesignation(league, [], undefined, { leaguesOff: false })).toEqual(league);
    expect(cgCurrentDesignation(school, [], undefined, { leaguesOff: true })).toEqual(school);
  });
  it("words a family's designation move for the Change log, and reads its filter", () => {
    const names = {
      programs: [
        { slug: "cghs", name: "Center Grove High School", shortName: "CGHS", kind: "school" },
        { slug: "cgyb-baseball", name: "Center Grove Youth Baseball (CGYB)", shortName: "CGYB", kind: "league" },
      ],
      teams: [
        { programSlug: "cghs", slug: "band", name: "Band" },
        { programSlug: "cgyb-baseball", slug: "majors", name: "Majors" },
      ],
    };
    expect(designationValueLabel("program", "cgyb-baseball", names)).toBe("Center Grove Youth Baseball (CGYB)");
    expect(designationValueLabel("team", "cgyb-baseball/majors", names)).toBe("Majors · CGYB");
    expect(designationValueLabel("alliance", null, names)).toBe("Center Grove Education Foundation");
    expect(designationValueLabel("program", "cghs", names)).toBe("CGHS General Fund");
    expect(designationValueLabel("team", "cghs/band", names)).toBe("CGHS · Band");
    // A designated student is never named in the log.
    expect(designationValueLabel("child", "6841f62d-d8aa-47b7-8fc6-48b92d5b7670", names)).toBe("A student");
    expect(changeLogFilter("families")).toBe("families");
    expect(changeLogFilter("children")).toBe("children");
    expect(changeLogFilter(undefined)).toBe("all");
    expect(changeLogFilter("everything")).toBe("all");
  });
});

describe("summer youth leagues switch", () => {
  const nav = [
    { label: "SCHOOLS", to: "/center-grove/schools" },
    { label: "LEAGUES", to: "/center-grove/summer-youth-leagues" },
  ];
  it("on: every league element shows", () => {
    expect(Object.values(leagueElements(ON)).every((v) => v === true)).toBe(true);
    expect(cgNavItems(nav, ON).map((n) => n.label)).toEqual(["SCHOOLS", "LEAGUES"]);
  });
  it("off: hides the page, home card, header link, dialog tab, share options and the reminder", () => {
    expect(leagueElements(OFF)).toEqual({
      page: false,
      homeCard: false,
      headerLink: false,
      dialogTab: false,
      designationOption: false,
      shareOptions: false,
      reminder: false,
    });
    expect(cgNavItems(nav, OFF).map((n) => n.label)).toEqual(["SCHOOLS"]);
    expect(summerReminderDue({ ...ALEX, ...guardian }, "2027-06-01", OFF)).toBe(false);
    expect(summerSwitch(ALEX, { leagueSlug: "cgyb-baseball", teamSlug: null }, "2027-06-01", OFF)).toEqual({ ok: false, reason: "leagues_off" });
  });
  it("off: an earlier summer switch is kept but the 20% follows the school choice", () => {
    const switched: CGChildShare = { ...ALEX, summerLeagueSlug: "cgyb-baseball", summerUntil: "2027-07-31" };
    expect(activeSummerLeague(switched, "2027-06-10", OFF)).toBeNull();
    expect(currentShareOption(switched, "2027-06-10", OFF)).toBe("band");
    expect(orderOn(switched, "2027-06-10", OFF).school?.activitySlug).toBe("band");
    expect(switched.summerLeagueSlug).toBe("cgyb-baseball");
  });
  it("settings that can't be read show nothing about leagues", () => {
    expect(leagueElements(CG_SETTINGS_UNKNOWN).page).toBe(false);
  });
});

describe("summer reminder", () => {
  it("uses the child's first name, never a pronoun", () => {
    expect(summerReminderTitle("Alex")).toBe(
      "Is Alex playing in a summer youth league? You can send Alex's 20% to the league for the summer.",
    );
    expect(cgShareChoiceLabel("Alex")).toBe("Direct Alex's 20% to");
  });
  it("appears on the set date for the payout guardian of a verified child", () => {
    expect(summerReminderDue({ ...ALEX, ...guardian }, "2027-05-27", ON)).toBe(false);
    expect(summerReminderDue({ ...ALEX, ...guardian }, "2027-05-28", ON)).toBe(true);
    expect(summerReminderDue({ ...ALEX, ...guardian }, "2027-07-31", ON)).toBe(true);
    expect(summerReminderDue({ ...ALEX, ...guardian }, "2027-08-01", ON)).toBe(false);
  });
  it("follows the date an admin sets, and the same day the next year", () => {
    const moved = { ...ON, summerReminderDate: "2027-06-10" };
    expect(summerReminderDue({ ...ALEX, ...guardian }, "2027-06-09", moved)).toBe(false);
    expect(summerReminderDue({ ...ALEX, ...guardian }, "2027-06-10", moved)).toBe(true);
    expect(summerReminderDue({ ...ALEX, ...guardian }, "2028-05-28", ON)).toBe(true);
  });
  it("is not shown for pending, rejected or rechecked children, or to an additional guardian", () => {
    expect(summerReminderDue({ ...ALEX, status: "pending", payoutGuardian: true }, "2027-06-01", ON)).toBe(false);
    expect(summerReminderDue({ ...ALEX, status: "rejected", payoutGuardian: true }, "2027-06-01", ON)).toBe(false);
    expect(summerReminderDue({ ...ALEX, ...guardian, recheck: true }, "2027-06-01", ON)).toBe(false);
    expect(summerReminderDue({ ...ALEX, status: "verified", payoutGuardian: false }, "2027-06-01", ON)).toBe(false);
  });
  it("is answered once per year by switching or by No thanks", () => {
    const declined = { ...ALEX, ...summerNoThanks("2027-06-01") };
    expect(summerReminderDue({ ...declined, ...guardian }, "2027-06-02", ON)).toBe(false);
    expect(summerReminderDue({ ...declined, ...guardian }, "2028-06-02", ON)).toBe(true);
    const result = summerSwitch(ALEX, { leagueSlug: "cgyb-baseball", teamSlug: null }, "2027-06-01", ON);
    expect(result.ok && summerReminderDue({ ...ALEX, ...result.patch, ...guardian }, "2027-06-02", ON)).toBe(false);
  });
});

describe("switch for the summer", () => {
  const result = summerSwitch(ALEX, { leagueSlug: "cgyb-baseball", teamSlug: "majors" }, "2027-06-01", ON, ["majors"]);
  if (!result.ok) throw new Error("switch failed");
  const switched: CGChildShare = { ...ALEX, ...result.patch };

  it("sends the 20% to the league until the season ends and keeps the school choice", () => {
    expect(result.until).toBe("2027-07-31");
    expect(switched.shareActivitySlug).toBe("band");
    expect(currentShareOption(switched, "2027-07-31", ON)).toBe("league:cgyb-baseball/majors");
    expect(currentShareOption(switched, "2027-08-01", ON)).toBe("band");
  });
  it("rejects an unknown league or a team that isn't the league's", () => {
    expect(summerSwitch(ALEX, { leagueSlug: "nope", teamSlug: null }, "2027-06-01", ON)).toEqual({ ok: false, reason: "league" });
    expect(summerSwitch(ALEX, { leagueSlug: "cgyb-baseball", teamSlug: "band" }, "2027-06-01", ON, ["majors"])).toEqual({ ok: false, reason: "team" });
  });
  it("chosen after this year's season, runs to next year's season end", () => {
    expect(nextSeasonEnd(ON.leagues[0]!, "2027-09-01")).toBe("2028-07-31");
  });
  it("a summer order credits the league; a school-year order credits the school", () => {
    const summer = orderOn(switched, "2027-06-15");
    expect(summer.childShareName).toBe("Majors · CGYB");
    expect(summer.childLeague).toEqual({
      programSlug: "cgyb-baseball",
      programName: "Center Grove Youth Baseball (CGYB)",
      teamSlug: "majors",
      teamName: "Majors",
    });
    expect(summer.school).toBeNull();
    expect(driveShares(summer, { toChild: 8, toTeam: 2, toDesignee: 0 })).toEqual({ guardian: 8, school: 0, cgef: 0, league: 2 });

    // Not switched back by the daily run yet: the date alone decides.
    const fall = orderOn(switched, "2027-08-01");
    expect(fall.childLeague).toBeNull();
    expect(fall.school?.activitySlug).toBe("band");
    expect(fall.childShareName).toBe("CGHS · Band");
    expect(driveShares(fall, { toChild: 8, toTeam: 2, toDesignee: 0 })).toEqual({ guardian: 8, school: 2, cgef: 0, league: 0 });

    const spring = orderOn(ALEX, "2027-04-01");
    expect(spring.school?.activitySlug).toBe("band");
  });
  it("a supporter is not told which league", () => {
    const snapshot = driveDesigneeSnapshot({
      designation: { type: "child", target_id: "alex" },
      child: { ...snapshotChild(switched), supporter: true },
      programs: PROGRAMS,
      teams: TEAMS,
      summer: { today: "2027-06-15", settings: ON },
    });
    expect(snapshot.childShareName).toBe("Alex's summer league");
    expect(snapshot.designeeName).toBe("Alex T.");
  });
  it("reverts automatically after the season ends, logged as automatic", () => {
    expect(automaticSummerChange(switched, "2027-07-31", ON)).toBeNull();
    const patch = automaticSummerChange(switched, "2027-08-01", ON);
    expect(patch).toEqual({ summerUntil: null, summerLeagueSlug: null, summerTeamSlug: null });
    const after = { ...switched, ...patch };
    expect(childChangeEntries(switched, after, "automatic", "someone")).toEqual([
      { field: "share", oldValue: "league:cgyb-baseball/majors", newValue: "cghs/band", source: "automatic", actorUserId: null },
    ]);
    expect(automaticSummerChange(after, "2027-08-02", ON)).toBeNull();
  });
  it("choosing a school option again ends the switch at once", () => {
    expect(endSummerSwitch(switched)).toEqual({ summerUntil: null, summerLeagueSlug: null, summerTeamSlug: null });
    expect(endSummerSwitch(ALEX)).toEqual({});
  });
});

describe("do this automatically every summer", () => {
  const first = summerSwitch(ALEX, { leagueSlug: "cgyb-baseball", teamSlug: null, auto: true }, "2027-06-01", ON);
  if (!first.ok) throw new Error("switch failed");
  const summer2027: CGChildShare = { ...ALEX, ...first.patch };

  it("is off by default", () => {
    expect(ALEX.summerAuto).toBe(false);
    const plain = summerSwitch(ALEX, { leagueSlug: "cgyb-baseball", teamSlug: null }, "2027-06-01", ON);
    expect(plain.ok && "summerAuto" in plain.patch).toBe(false);
  });
  it("switches back after the season, then switches again on the next season's first day", async () => {
    const children = new Map([["alex", summer2027]]);
    const log: CGChangeEntry[] = [];
    const store = {
      children: async () => [...children.entries()].map(([id, c]) => ({ id, ...c })),
      apply: async (id: string, patch: Partial<CGChildShare>, entries: CGChangeEntry[]) => {
        children.set(id, { ...children.get(id)!, ...patch });
        log.push(...entries);
      },
    };
    expect(await runAutomaticSummerChanges(store, "2027-08-01", ON)).toEqual({ switchedBack: 1, switched: 0 });
    expect(children.get("alex")).toMatchObject({ summerUntil: null, summerLeagueSlug: "cgyb-baseball", summerAuto: true });
    expect(await runAutomaticSummerChanges(store, "2028-05-14", ON)).toEqual({ switchedBack: 0, switched: 0 });
    expect(await runAutomaticSummerChanges(store, "2028-05-15", ON)).toEqual({ switchedBack: 0, switched: 1 });
    expect(children.get("alex")).toMatchObject({ summerUntil: "2028-07-31", summerAnsweredYear: 2028 });
    // Running again the same day changes nothing.
    expect(await runAutomaticSummerChanges(store, "2028-05-15", ON)).toEqual({ switchedBack: 0, switched: 0 });
    expect(log.map((e) => [e.oldValue, e.newValue, e.source])).toEqual([
      ["league:cgyb-baseball", "cghs/band", "automatic"],
      ["cghs/band", "league:cgyb-baseball", "automatic"],
    ]);
  });
  it("does not switch while leagues are off, or after No thanks that year", () => {
    const between: CGChildShare = { ...summer2027, summerUntil: null };
    expect(automaticSummerChange(between, "2028-05-15", OFF)).toBeNull();
    expect(automaticSummerChange({ ...between, ...summerNoThanks("2028-05-01") }, "2028-05-15", ON)).toBeNull();
  });
});

describe("change log", () => {
  it("logs school, grade and share changes with who made them", () => {
    const after: CGChildShare = { ...ALEX, schoolSlug: "cgmsc", grade: "8", shareActivitySlug: "general" };
    expect(childChangeEntries(ALEX, after, "guardian", "user-1")).toEqual([
      { field: "school", oldValue: "cghs", newValue: "cgmsc", source: "guardian", actorUserId: "user-1" },
      { field: "grade", oldValue: "10", newValue: "8", source: "guardian", actorUserId: "user-1" },
      { field: "share", oldValue: "cghs/band", newValue: "cgmsc/general", source: "guardian", actorUserId: "user-1" },
    ]);
    expect(childChangeEntries(ALEX, { ...ALEX, shareActivitySlug: "cgef" }, "admin", "admin-1")).toEqual([
      { field: "share", oldValue: "cghs/band", newValue: "cgef", source: "admin", actorUserId: "admin-1" },
    ]);
  });
  it("logs a summer switch by the guardian", () => {
    const result = summerSwitch(ALEX, { leagueSlug: "scsa-soccer", teamSlug: null }, "2027-06-01", ON);
    if (!result.ok) throw new Error("switch failed");
    expect(childChangeEntries(ALEX, { ...ALEX, ...result.patch }, "guardian", "user-1")).toEqual([
      { field: "share", oldValue: "cghs/band", newValue: "league:scsa-soccer", source: "guardian", actorUserId: "user-1" },
    ]);
  });
  it("logs nothing when nothing tracked changed", () => {
    expect(childChangeEntries(ALEX, { ...ALEX, ...summerNoThanks("2027-06-01") }, "guardian", "user-1")).toEqual([]);
  });

  const at = "2027-06-10T15:00:00Z";
  const changes: CGLoggedChange[] = [
    { childId: "a", field: "school", oldValue: null, newValue: "cghs", changedAt: at, isDemo: false },
    { childId: "b", field: "school", oldValue: "cgmsc", newValue: "cghs", changedAt: at, isDemo: false },
    { childId: "c", field: "school", oldValue: "cghs", newValue: "cgmsn", changedAt: at, isDemo: false },
    { childId: "d", field: "school", oldValue: "cgmsc", newValue: "cghs", changedAt: at, isDemo: true },
    { childId: "a", field: "share", oldValue: "cghs/general", newValue: "league:cgyb-baseball/majors", changedAt: at, isDemo: false },
    { childId: "a", field: "share", oldValue: "cghs/general", newValue: "league:cgyb-baseball", changedAt: at, isDemo: false },
    { childId: "b", field: "share", oldValue: "cghs/general", newValue: "league:scsa-soccer", changedAt: "2026-06-10T15:00:00Z", isDemo: false },
    { childId: "d", field: "share", oldValue: "cghs/general", newValue: "league:scsa-soccer", changedAt: at, isDemo: null },
  ];
  it("school admins get counts for their own school only, never a name", () => {
    const scope = adminScope({ isAdmin: false, schools: ["cghs"] });
    const own = withinScope(scope, [{ schoolSlug: "cghs" }, { schoolSlug: "cgmsc" }]).map((s) => s.schoolSlug);
    const counts = schoolMoveCounts(changes, own);
    expect(counts).toEqual([{ schoolSlug: "cghs", movedIn: 1, movedOut: 1 }]);
    expect(Object.keys(counts[0]!).sort()).toEqual(["movedIn", "movedOut", "schoolSlug"]);
    expect(JSON.stringify(counts)).not.toMatch(/league|child|name/i);
  });
  it("FanPact admins get how many children switched to each league this year, counts only", () => {
    expect(leagueSwitchCounts(changes, ON.leagues, 2027)).toEqual([
      { slug: "cgyb-baseball", name: "Center Grove Youth Baseball (CGYB)", children: 1 },
      { slug: "scsa-soccer", name: "South Central Soccer Academy (SCSA)", children: 0 },
    ]);
  });
});

describe("helpers", () => {
  it("reads and writes league share options", () => {
    expect(parseLeagueShareKey(leagueShareKey("cgyb-baseball", "majors"))).toEqual({ leagueSlug: "cgyb-baseball", teamSlug: "majors" });
    expect(parseLeagueShareKey(leagueShareKey("cgyb-baseball", null))).toEqual({ leagueSlug: "cgyb-baseball", teamSlug: null });
    expect(parseLeagueShareKey("band")).toBeNull();
  });
  it("uses the Central calendar day", () => {
    expect(centralDate(Date.parse("2027-05-28T04:30:00Z"))).toBe("2027-05-27");
    expect(centralDate(Date.parse("2027-05-28T05:30:00Z"))).toBe("2027-05-28");
  });
});
