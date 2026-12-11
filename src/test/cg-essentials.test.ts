import { describe, expect, it } from "vitest";
import { CG_ESSENTIALS_TILES, essentialsTileCells } from "../lib/cg-essentials";
import { PRODUCTS } from "../data/products";
import { CG_SCHOOLS, cgActivityDisplayName, cgGeneralFundName } from "../data/center-grove-schools";
import { CG_GENERAL_DESIGNATION, cgCurrentDesignation, cgSchoolDesignation } from "../lib/cg-designation";

const tile = CG_ESSENTIALS_TILES[0]!;
const p = (slug: string, subcategory = "laundry", name = slug) => ({ slug, name, category: "home-living", subcategory });

describe("Center Grove Everyday Essentials tiles", () => {
  it("shows the first 4 of the tile's products that have a photo, in order", () => {
    const products = [p("a"), p("no-photo"), p("other", "cleaning"), p("b"), p("c"), p("d"), p("e")];
    const cells = essentialsTileCells(tile, products, (x) => (x.slug === "no-photo" ? undefined : `/img/${x.slug}.jpg`));
    expect(cells.map((c) => c?.product.slug)).toEqual(["a", "b", "c", "d"]);
  });

  it("fills the empty cells when a tile has fewer than 4 photos", () => {
    const cells = essentialsTileCells(tile, [p("a"), p("b")], (x) => `/img/${x.slug}.jpg`);
    expect(cells).toHaveLength(4);
    expect(cells.map((c) => c?.product.slug ?? null)).toEqual(["a", "b", null, null]);
  });

  it("every tile has products in today's catalog", () => {
    for (const t of CG_ESSENTIALS_TILES) {
      const cells = essentialsTileCells(t, PRODUCTS, (x) => x.slug);
      expect(cells.filter(Boolean).length, t.label).toBe(4);
    }
  });
});

describe("Center Grove school General Funds", () => {
  it("names each school's General activity '[code] General Fund' and keeps the slug", () => {
    expect(CG_SCHOOLS.map((s) => s.activities[0]?.name)).toEqual([
      "CGHS General Fund",
      "CGMSC General Fund",
      "CGMSN General Fund",
      "CGE General Fund",
      "MGE General Fund",
      "NGE General Fund",
      "PGE General Fund",
      "SGE General Fund",
      "WGE General Fund",
    ]);
    for (const s of CG_SCHOOLS) {
      expect(s.activities[0]?.slug).toBe("general");
      expect(s.activities[0]?.designationCode).toBe(`${s.designationCode}-GENERAL`);
    }
  });

  it("shows the fund name whatever name was stored, and leaves other activities alone", () => {
    expect(cgActivityDisplayName("cghs", "general", "General")).toBe("CGHS General Fund");
    expect(cgActivityDisplayName("cghs", "football", "Football")).toBe("Football");
    expect(cgGeneralFundName("mge")).toBe("MGE General Fund");
  });

  it("a whole-school choice saved before the rename shows the fund name, with its code unchanged", () => {
    const cghs = CG_SCHOOLS[0]!;
    const old = { kind: "team" as const, name: "Center Grove High School", subtitle: "School", code: cghs.designationCode };
    expect(cgCurrentDesignation(old)).toEqual(cgSchoolDesignation(cghs));
    expect(cgCurrentDesignation({ ...old, code: "CGCA-CHILD:abc" })).toEqual(CG_GENERAL_DESIGNATION);
    expect(cgCurrentDesignation({ ...old, code: "UNKNOWN" })).toEqual(CG_GENERAL_DESIGNATION);
  });
});
