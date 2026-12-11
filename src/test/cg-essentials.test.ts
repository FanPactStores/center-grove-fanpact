import { describe, expect, it } from "vitest";
import { CG_ESSENTIALS_TILES, essentialsTileCells, type CGEssentialsProduct } from "../lib/cg-essentials";
import { CG_SCHOOLS, cgActivityDisplayName, cgGeneralFundName } from "../data/center-grove-schools";
import { CG_GENERAL_DESIGNATION, cgCurrentDesignation, cgSchoolDesignation } from "../lib/cg-designation";

const tile = CG_ESSENTIALS_TILES[0];
if (!tile) throw new Error("Missing laundry tile");
const p = (product_id: string, brand = product_id, image_url: string | null = `/img/${product_id}.jpg`): CGEssentialsProduct => ({
  product_id, brand, image_url, product_name: product_id, drive_section: "Household", drive_subcategory: "Laundry",
  drive_segment: "Liquid detergent", is_recommended_pick: false, best_value_rank: 1,
});

describe("Center Grove Everyday Essentials tiles", () => {
  it("uses the four requested laundry products in order, not catalog order", () => {
    const products = [p("CM-HH-0018", "Downy"), p("CM-HH-0017", "Arm & Hammer"), p("CM-HH-0016", "Gain"), p("CM-HH-0014", "Tide")];
    expect(essentialsTileCells(tile, products).map((c) => c?.product.product_id))
      .toEqual(["CM-HH-0014", "CM-HH-0016", "CM-HH-0017", "CM-HH-0018"]);
  });

  it.each([
    { label: "Cleaning & Paper", ids: ["CM-HH-0001", "CM-HH-0003", "CM-HH-0006", "CM-HH-0007"] },
    { label: "Oral Care", ids: ["CM-HB-0036", "CM-HB-0040", "CM-HB-0043", "CM-HB-0046"] },
    { label: "Body Care", ids: ["CM-HB-0001", "CM-HB-0005", "CM-HB-0013", "CM-HB-0020"] },
    { label: "Hair Care", ids: ["CM-HB-0102", "CM-HB-0109", "CM-HB-0097", "CM-HB-0094"] },
    { label: "Skin Care", ids: ["CM-HB-0123", "CM-HB-0134", "CM-HB-0135", "CM-HB-0133"] },
    { label: "Vitamins & Wellness", ids: ["CM-HC-0012", "CM-HC-0014", "CM-HC-0017", "CM-HC-0019"] },
    { label: "First Aid & Medicine", ids: ["CM-HC-0001", "CM-HC-0004", "CM-HC-0006", "CM-HC-0005"] },
    { label: "Baby", ids: ["CM-HB-0170", "CM-HB-0175", "CM-HB-0176", "CM-HB-0178"] },
    { label: "Coffee & Tea", ids: ["CM-GR-0001", "CM-GR-0002", "CM-GR-0003", "CM-GR-0006"] },
  ])("selects the requested product IDs for $label", ({ label, ids }) => {
    const current = CG_ESSENTIALS_TILES.find((t) => t.label === label);
    if (!current) throw new Error(`Missing ${label} tile`);
    const products = [...ids].reverse().map((id) => p(id));
    expect(essentialsTileCells(current, products).map((c) => c?.product.product_id)).toEqual(ids);
  });

  it("fills the empty cells when a tile has fewer than 4 photos", () => {
    const cells = essentialsTileCells(tile, [p("a"), p("b")]);
    expect(cells).toHaveLength(4);
    expect(cells.map((c) => c?.product.product_id ?? null)).toEqual(["a", "b", null, null]);
  });

  it("uses the current main image, including an admin's chosen image", () => {
    const product = p("CM-HH-0014", "Tide", "/api/public/cg-drive-images/admin-chosen.jpg");
    expect(essentialsTileCells(tile, [product])[0]?.image).toBe("/api/public/cg-drive-images/admin-chosen.jpg");
    expect(essentialsTileCells(tile, [{ ...product, image_url: "/new-main.jpg" }])[0]?.image).toBe("/new-main.jpg");
  });

  it("fills missing or imageless picks with different brands from the same tile group", () => {
    const products = [p("CM-HH-0014", "Tide"), p("CM-HH-0016", "Gain", null), p("a", "Tide"), p("b", "Bounce"),
      p("c", "OxiClean"), p("d", "Downy"), { ...p("wrong", "Lysol"), drive_subcategory: "Cleaning Supplies" }];
    const cells = essentialsTileCells(tile, products);
    expect(cells.map((c) => c?.product.brand)).toEqual(["Tide", "Bounce", "OxiClean", "Downy"]);
    expect(new Set(cells.map((c) => c?.product.brand)).size).toBe(4);
  });

  it("does not let a fallback take a brand reserved by a later requested product", () => {
    const products = [p("CM-HH-0016", "Gain"), p("CM-HH-0017", "Arm & Hammer"), p("CM-HH-0018", "Downy"), p("a", "Gain"), p("b", "Bounce")];
    expect(essentialsTileCells(tile, products).map((c) => c?.product.brand)).toEqual(["Bounce", "Gain", "Arm & Hammer", "Downy"]);
  });

  it("uses the recommended food-storage product in Kitchen & Dish", () => {
    const kitchen = CG_ESSENTIALS_TILES.find((t) => t.label === "Kitchen & Dish");
    if (!kitchen) throw new Error("Missing kitchen tile");
    const products = [p("CM-HH-0009", "Palmolive"), p("CM-HH-0011", "Finish"), p("CM-HH-0010", "Ajax"),
      { ...p("CM-HH-0028", "Ziploc"), drive_segment: "Food storage", is_recommended_pick: false },
      { ...p("CM-HH-0027", "Ziploc"), drive_segment: "Food storage", is_recommended_pick: true }];
    expect(essentialsTileCells(kitchen, products).map((c) => c?.product.product_id))
      .toEqual(["CM-HH-0009", "CM-HH-0011", "CM-HH-0010", "CM-HH-0027"]);
  });

  it("uses another brand when an image fails, and rejects external images", () => {
    const products = [p("CM-HH-0014", "Tide"), p("CM-HH-0016", "Gain"), p("CM-HH-0017", "Arm & Hammer"), p("CM-HH-0018", "Downy"), p("b", "Bounce"), p("external", "Other", "https://supplier.test/photo.jpg")];
    expect(essentialsTileCells(tile, products, (product) => product.brand === "Tide" ? undefined : product.image_url ?? undefined)
      .map((c) => c?.product.brand)).toEqual(["Bounce", "Gain", "Arm & Hammer", "Downy"]);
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
