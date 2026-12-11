import { describe, expect, it } from "vitest";
import { CG_ORGS } from "../data/center-grove-orgs";
import { CG_SCHOOLS } from "../data/center-grove-schools";
import {
  CG_GENERAL_DESIGNATION, CG_CGEF_DESIGNATION, cgCurrentDesignation,
  cgSchoolDesignation, cgActivityDesignation, cgLeagueDesignation,
  cgTeamDesignation, cgChildDesignation, cgStudentDesignation,
} from "../lib/cg-designation";

describe("current Center Grove designation data, never browser display names", () => {
  it("maps an old Alliance Fund choice to Center Grove Education Foundation", () => {
    expect(cgCurrentDesignation({ kind: "general", code: "CENTER-GROVE-GENERAL", name: "Alliance Fund" }))
      .toEqual(CG_GENERAL_DESIGNATION);
    expect(CG_GENERAL_DESIGNATION.name).toBe("Center Grove Education Foundation");
  });

  it("rebuilds an explicitly chosen foundation and an unrecognized legacy fund", () => {
    expect(cgCurrentDesignation({ ...CG_CGEF_DESIGNATION, name: "Alliance Fund", subtitle: "Old fund" }))
      .toEqual(CG_CGEF_DESIGNATION);
    expect(cgCurrentDesignation({ kind: "team", code: "OLD-ALLIANCE-FUND", name: "Alliance Fund" }))
      .toEqual(CG_GENERAL_DESIGNATION);
  });

  it("resolves every public choice by its code rather than its saved name", () => {
    const current = [
      ...CG_SCHOOLS.flatMap((s) => [cgSchoolDesignation(s), ...s.activities.map((a) => cgActivityDesignation(s, a))]),
      ...CG_ORGS.flatMap((o) => [cgLeagueDesignation(o), ...o.teams.map((t) => cgTeamDesignation(o, t))]),
    ];
    for (const d of current) expect(cgCurrentDesignation({ ...d, name: "Old browser name", subtitle: "Old subtitle" })).toEqual(d);
  });

  it("uses current catalog names for a renamed school activity and league", () => {
    const catalog = {
      programs: [
        { slug: "cghs", name: "Current school", shortName: "CGHS", kind: "school" as const },
        { slug: "cgyb-baseball", name: "Current league", shortName: "CGYB", kind: "league" as const },
      ],
      teams: [{ programSlug: "cghs", slug: "football", name: "Current activity", ageGroup: "" }],
    };
    expect(cgCurrentDesignation({ kind: "team", code: "CGCA-CGHS-FOOTBALL", name: "Old" }, [], catalog))
      .toMatchObject({ name: "CGHS · Current activity", subtitle: "Current school" });
    const league = CG_ORGS.find((o) => o.slug === "cgyb-baseball");
    if (!league) throw new Error("Missing baseball fixture");
    expect(cgCurrentDesignation({ ...cgLeagueDesignation(league), name: "Old" }, [], catalog).name).toBe("Current league");
  });

  it("rebuilds an own child's name from current authorized account data", () => {
    const d = cgChildDesignation({ id: "child", firstName: "Old" });
    expect(cgCurrentDesignation(d, [{ id: "child", firstName: "Alex", status: "verified" }]))
      .toEqual(cgChildDesignation({ id: "child", firstName: "Alex" }));
  });

  it("rebuilds a supported student's privacy-safe label and preserves the family code", () => {
    const d = cgStudentDesignation({ id: "child", firstName: "Old", label: "Old Z." }, "AX7K2P");
    expect(cgCurrentDesignation(d, [{ id: "child", firstName: "Alex", label: "Alex T.", status: "verified" }]))
      .toEqual(cgStudentDesignation({ id: "child", firstName: "Alex", label: "Alex T." }, "AX7K2P"));
  });

  it("never displays a browser's student name without current authorized data", () => {
    const d = cgStudentDesignation({ id: "child", firstName: "Old", label: "Old Z." }, "AX7K2P");
    expect(cgCurrentDesignation(d)).toEqual(CG_GENERAL_DESIGNATION);
    expect(cgCurrentDesignation(d, [{ id: "child", firstName: "Alex", label: "Alex T.", status: "rejected" }]))
      .toEqual(CG_GENERAL_DESIGNATION);
  });

  it("does not fall back to a browser name when a catalog target is removed", () => {
    expect(cgCurrentDesignation({ kind: "team", code: "CGCA-CGHS", name: "Old school" }, [], { programs: [], teams: [] }))
      .toEqual(CG_GENERAL_DESIGNATION);
  });
});