import { describe, expect, it } from "vitest";
import type { CGDriveCatalogProduct } from "../lib/cg-drive-products";
import {
  addDriveItem,
  applyHousehold,
  buildStarterList,
  clearSuggested,
  describeHousehold,
  driveCaseOffer,
  driveFullCases,
  driveMinimumProgress,
  driveSizeLabel,
  driveTotals,
  groupDriveCatalog,
  parseHousehold,
  recommendedQty,
  setDriveItemQty,
  swapDriveItem,
  type CGDriveHousehold,
} from "../lib/cg-drive-list";

function product(over: Partial<CGDriveCatalogProduct>): CGDriveCatalogProduct {
  return {
    product_id: "P1",
    supplier: "",
    supplier_sku: "",
    upc: "",
    store_category: "",
    store_subcategory: "",
    drive_section: "Body Care",
    drive_subcategory: "Deodorants & Antiperspirants",
    drive_segment: "Men",
    best_value_rank: 1,
    is_recommended_pick: true,
    brand: "Old Spice",
    product_name: "Deodorant",
    unit_size: "3 oz",
    product_url: "",
    fanpact_price: 6.56,
    retail_price: 6.76,
    savings_per_unit: 0.2,
    show_savings: true,
    contribution_per_unit: 1.63,
    child_share_per_unit: 1.3,
    team_share_per_unit: 0.33,
    rec_qty: 2,
    rec_qty_basis: "per person",
    audience: "Men",
    seasonal: false,
    size_variant: false,
    price_status: "Active",
    campaign_only: true,
    active: true,
    units_per_case: 12,
    case_price: 78.72,
    image_url: null,
    min_qty: 1,
    case_option_enabled: true,
    gallery_urls: [],
    ...over,
  };
}

const family: CGDriveHousehold = { adults: 2, children: 3, baby: false, teen: false, skip: [] };

describe("Pantry Drive recommended quantity", () => {
  it("per household is the recommended quantity as it is", () => {
    expect(recommendedQty(product({ rec_qty: 3, rec_qty_basis: "per household", audience: "All" }), family)).toBe(3);
  });

  it("per person multiplies by the household members matching the audience", () => {
    const per = (audience: string, h = family) =>
      recommendedQty(product({ rec_qty: 2, rec_qty_basis: "per person", audience }), h);
    expect(per("All")).toBe(10); // 2 adults + 3 children
    expect(per("Adult")).toBe(4);
    expect(per("Men")).toBe(4);
    expect(per("Women")).toBe(4);
    expect(per("Child")).toBe(6);
    expect(per("Teen")).toBe(0);
    expect(per("Teen", { ...family, teen: true })).toBe(2);
  });

  it("per baby applies only when a baby in diapers is checked", () => {
    const wipes = product({ rec_qty: 3, rec_qty_basis: "per baby", audience: "Baby" });
    expect(recommendedQty(wipes, family)).toBe(0);
    expect(recommendedQty(wipes, { ...family, baby: true })).toBe(3);
  });
});

describe("Pantry Drive starter list", () => {
  const catalog = [
    product({ product_id: "PICK" }),
    product({ product_id: "OTHER", is_recommended_pick: false, best_value_rank: 2 }),
    product({ product_id: "TEEN", drive_segment: "Teens", audience: "Teen" }),
    product({ product_id: "DIAPER", drive_section: "Baby", drive_subcategory: "Baby", size_variant: true, rec_qty_basis: "per baby" }),
    product({ product_id: "WIPES", drive_section: "Baby", drive_subcategory: "Baby", rec_qty_basis: "per baby", rec_qty: 3 }),
    product({ product_id: "COLOR", drive_section: "Hair Care", drive_subcategory: "Hair Color", rec_qty_basis: "per household", rec_qty: 1 }),
    product({ product_id: "OFF", active: false }),
  ];

  it("prefills each recommended pick at the recommended quantity, marked as suggested", () => {
    const list = buildStarterList(catalog, family);
    expect(list).toEqual([
      { product_id: "PICK", qty: 4, suggested: true, touched: false },
      { product_id: "COLOR", qty: 1, suggested: true, touched: false },
    ]);
  });

  it("leaves out segments whose quantity is 0, skipped sections and size-choice products", () => {
    const withBaby = { ...family, baby: true, teen: true, skip: ["Hair Color"] };
    const ids = buildStarterList(catalog, withBaby).map((i) => i.product_id);
    expect(ids).toEqual(["PICK", "TEEN", "WIPES"]); // DIAPER needs a size, COLOR is skipped
    expect(buildStarterList(catalog, { ...withBaby, skip: ["Baby"] }).map((i) => i.product_id)).toEqual([
      "PICK",
      "TEEN",
      "COLOR",
    ]);
  });

  it("'Start with an empty list' removes every suggested item and keeps the family's own", () => {
    const pick = catalog[0];
    const other = catalog[1];
    if (!pick || !other) throw new Error("fixture");
    let list = buildStarterList(catalog, family);
    list = addDriveItem(list, other, family);
    expect(clearSuggested(list).map((i) => i.product_id)).toEqual(["OTHER"]);
    // A suggestion the family changed is theirs now.
    list = setDriveItemQty(buildStarterList(catalog, family), pick, 2);
    expect(clearSuggested(list)).toEqual([{ product_id: "PICK", qty: 2, suggested: false, touched: true }]);
  });

  it("new household answers rebuild suggestions around what the family chose", () => {
    const other = catalog[1];
    if (!other) throw new Error("fixture");
    const list = addDriveItem(buildStarterList(catalog, family), other, family, 1);
    const next = applyHousehold(list, catalog, { ...family, adults: 1 });
    expect(next).toEqual([
      { product_id: "OTHER", qty: 1, suggested: false, touched: true },
      { product_id: "PICK", qty: 2, suggested: true, touched: false },
      { product_id: "COLOR", qty: 1, suggested: true, touched: false },
    ]);
  });
});

describe("Pantry Drive quantities and cases", () => {
  it("never allows a quantity below the product's minimum (1 unless an admin raises it)", () => {
    const p = product({});
    const list = [{ product_id: "P1", qty: 4, suggested: true, touched: false }];
    expect(setDriveItemQty(list, p, 0)[0]?.qty).toBe(1);
    expect(setDriveItemQty(list, product({ min_qty: 3 }), 1)[0]?.qty).toBe(3);
    expect(addDriveItem([], product({ min_qty: 3, rec_qty_basis: "per baby" }), family)[0]?.qty).toBe(3);
    expect(recommendedQty(product({ min_qty: 6, rec_qty_basis: "per household", rec_qty: 1 }), family)).toBe(6);
  });

  it("offers the full case only for cases of 2 to 24 units", () => {
    expect(driveCaseOffer(product({ units_per_case: 12, case_price: 78.72 }))).toEqual({ units: 12, price: 78.72 });
    expect(driveCaseOffer(product({ units_per_case: 2, case_price: 10 }))).toEqual({ units: 2, price: 10 });
    expect(driveCaseOffer(product({ units_per_case: 24, case_price: 10 }))).toEqual({ units: 24, price: 10 });
    expect(driveCaseOffer(product({ units_per_case: 1 }))).toBeNull();
    expect(driveCaseOffer(product({ units_per_case: 36 }))).toBeNull();
  });

  it("drops the case offer when an admin turns it off", () => {
    expect(driveCaseOffer(product({ case_option_enabled: false }))).toBeNull();
    expect(driveFullCases(product({ case_option_enabled: false }), 12)).toBe(0);
  });

  it("marks quantities that are a full case", () => {
    expect(driveFullCases(product({}), 12)).toBe(1);
    expect(driveFullCases(product({}), 24)).toBe(2);
    expect(driveFullCases(product({}), 11)).toBe(0);
  });

  it("swapping keeps the place and the quantity", () => {
    const to = product({ product_id: "P2", min_qty: 1 });
    const list = [
      { product_id: "A", qty: 1, suggested: true, touched: false },
      { product_id: "P1", qty: 4, suggested: true, touched: false },
    ];
    expect(swapDriveItem(list, "P1", to)).toEqual([
      { product_id: "A", qty: 1, suggested: true, touched: false },
      { product_id: "P2", qty: 4, suggested: false, touched: true },
    ]);
  });
});

describe("Pantry Drive bottom bar", () => {
  const catalog = [product({}), product({ product_id: "P2", fanpact_price: 4.38, contribution_per_unit: 0.5, child_share_per_unit: 0.4, team_share_per_unit: 0.1 })];
  const list = [
    { product_id: "P1", qty: 4, suggested: true, touched: false },
    { product_id: "P2", qty: 3, suggested: false, touched: true },
  ];

  it("adds up units and the subtotal", () => {
    const totals = driveTotals(list, catalog, "alliance");
    expect(totals.count).toBe(7);
    expect(totals.subtotal).toBe(39.38); // 4 x 6.56 + 3 x 4.38
  });

  it("splits the contribution between the child and the team when a child is designated", () => {
    const totals = driveTotals(list, catalog, "child");
    expect(totals.toChild).toBe(6.4); // 4 x 1.30 + 3 x 0.40
    expect(totals.toTeam).toBe(1.62); // 4 x 0.33 + 3 x 0.10
    expect(totals.toDesignee).toBe(0);
  });

  it("gives the full contribution to a designated team, program or the Alliance", () => {
    for (const designation of ["team", "program", "alliance"] as const) {
      const totals = driveTotals(list, catalog, designation);
      expect(totals.toDesignee).toBe(8.02); // 4 x 1.63 + 3 x 0.50
      expect(totals.toChild).toBe(0);
    }
  });

  it("tracks progress to the $50 minimum", () => {
    expect(driveMinimumProgress(37.6)).toEqual({ reached: false, remaining: 12.4, fraction: 0.752 });
    expect(driveMinimumProgress(50).reached).toBe(true);
    expect(driveMinimumProgress(81.2)).toEqual({ reached: true, remaining: 0, fraction: 1 });
  });
});

describe("Pantry Drive sections", () => {
  it("lists sections in the fixed order, best value first, without skipped ones", () => {
    const catalog = [
      product({ product_id: "C1", drive_section: "Coffee & Tea", drive_subcategory: "Coffee, Tea & Sweeteners", drive_segment: "Tea" }),
      product({ product_id: "B2", best_value_rank: 2 }),
      product({ product_id: "B1", best_value_rank: 1 }),
      product({ product_id: "H1", drive_section: "Hair Care", drive_subcategory: "Hair Color", drive_segment: "Men" }),
      product({ product_id: "H2", drive_section: "Hair Care", drive_subcategory: "Shampoo & Conditioner", drive_segment: "Kids" }),
    ];
    const all = groupDriveCatalog(catalog, family);
    expect(all.map((s) => s.name)).toEqual(["Body Care", "Hair Care", "Coffee & Tea"]);
    expect(all[0]?.subcategories[0]?.segments[0]?.products.map((p) => p.product_id)).toEqual(["B1", "B2"]);
    const skipping = groupDriveCatalog(catalog, { ...family, skip: ["Coffee & Tea", "Hair Color"] });
    expect(skipping.map((s) => s.name)).toEqual(["Body Care", "Hair Care"]);
    expect(skipping[1]?.subcategories.map((s) => s.name)).toEqual(["Shampoo & Conditioner"]);
  });

  it("describes the household and reads sizes from product names", () => {
    expect(describeHousehold({ ...family, adults: 2, children: 2 })).toBe("2 adults and 2 kids");
    expect(describeHousehold({ ...family, adults: 1, children: 0 })).toBe("1 adult");
    expect(driveSizeLabel({ product_name: "Little Movers Diapers, Size 4", unit_size: "58 ct" })).toBe("Size 4");
    expect(driveSizeLabel({ product_name: "Fresh Protection Men's Underwear, Large", unit_size: "17 ct" })).toBe("Large");
  });

  it("treats an unanswered household as not started", () => {
    expect(parseHousehold({})).toBeNull();
    expect(parseHousehold({ adults: 2, children: 1, baby: true, teen: false, skip: ["Baby", "Nope"] })).toEqual({
      adults: 2,
      children: 1,
      baby: true,
      teen: false,
      skip: ["Baby"],
    });
  });
});
