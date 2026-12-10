import { describe, expect, it } from "vitest";
import {
  CG_DRIVE_CSV_COLUMNS,
  driveContributionPerUnit,
  parseDriveCsv,
} from "../lib/cg-drive-products";

const HEADER = CG_DRIVE_CSV_COLUMNS.join(",");
const OLD_SPICE =
  'CM-HB-0001,ContarMarket,10490,012044038918,Beauty & Personal Care,Deodorant,Body Care,Deodorants & Antiperspirants,Men,1,TRUE,Old Spice,"High Endurance Deodorant, Pure Sport",3 oz,https://www.contarmarket.com/products/old-spice,6.56,6.76,0.20,TRUE,1.63,1.30,0.33,2,per person,Men,FALSE,FALSE,Active,TRUE,TRUE,12,78.72,TRUE';
const TOMS =
  'CM-HB-0010,ContarMarket,14728,827854005902,Beauty & Personal Care,Deodorant,Body Care,Deodorants & Antiperspirants,Kids / Tweens (8–12),2,FALSE,Tom\'s of Maine,"Aluminum-Free Deodorant, Unscented",3.25 oz,https://www.contarmarket.com/products/toms,8.33,7.97,-0.36,FALSE,0.23,0.18,0.05,2,per person,Child,FALSE,FALSE,Price raised,TRUE,TRUE,6,49.98,FALSE';

function parsed(csv: string) {
  const result = parseDriveCsv(csv);
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result.products;
}

describe("Pantry Drive CSV", () => {
  it("keeps one product per row with every column under its own name", () => {
    const products = parsed(`${HEADER}\n${OLD_SPICE}\n${TOMS}\n`);
    expect(products).toHaveLength(2);
    expect(Object.keys(products[0] ?? {}).sort()).toEqual([...CG_DRIVE_CSV_COLUMNS, "image_url"].sort());
    expect(products[0]?.product_id).toBe("CM-HB-0001");
    expect(products[0]?.product_name).toBe("High Endurance Deodorant, Pure Sport");
    expect(products[0]?.upc).toBe("012044038918");
  });

  it("stores prices and contributions as numbers with 2 decimals", () => {
    const [oldSpice, toms] = parsed(`${HEADER}\n${OLD_SPICE}\n${TOMS}`);
    expect(oldSpice?.fanpact_price).toBe(6.56);
    expect(oldSpice?.savings_per_unit).toBe(0.2);
    expect(oldSpice?.contribution_per_unit).toBe(1.63);
    expect(toms?.savings_per_unit).toBe(-0.36);
    const rounded = parsed(`${HEADER}\n${OLD_SPICE.replace(",6.56,", ",6.5649,")}`);
    expect(rounded[0]?.fanpact_price).toBe(6.56);
  });

  it("turns TRUE/FALSE columns into booleans", () => {
    const [oldSpice, toms] = parsed(`${HEADER}\n${OLD_SPICE}\n${TOMS}`);
    expect(oldSpice?.is_recommended_pick).toBe(true);
    expect(oldSpice?.seasonal).toBe(false);
    expect(toms?.show_savings).toBe(false);
    expect(toms?.active).toBe(true);
  });

  it("rejects a file that is missing a column or has an unknown one", () => {
    const withoutBrand = `${HEADER.replace(",brand,", ",")}\n${OLD_SPICE}`;
    expect(parseDriveCsv(withoutBrand)).toEqual({ ok: false, errors: ["Missing column: brand."] });
    const extra = parseDriveCsv(`${HEADER},notes\n${OLD_SPICE},hello`);
    expect(extra).toEqual({ ok: false, errors: ["Unexpected column: notes."] });
  });

  it("rejects the whole file when a value is not a price, a TRUE/FALSE or a unique product_id", () => {
    const badPrice = parseDriveCsv(`${HEADER}\n${OLD_SPICE.replace(",6.56,", ",$6.56,")}`);
    expect(badPrice.ok).toBe(false);
    const badFlag = parseDriveCsv(`${HEADER}\n${OLD_SPICE.replace(",TRUE,12,", ",yes,12,")}`);
    expect(badFlag.ok).toBe(false);
    const duplicate = parseDriveCsv(`${HEADER}\n${OLD_SPICE}\n${OLD_SPICE}`);
    expect(duplicate).toEqual({ ok: false, errors: ["Row 3: product_id CM-HB-0001 appears more than once."] });
  });

  it("reads the case size and case price", () => {
    const [oldSpice] = parsed(`${HEADER}\n${OLD_SPICE}`);
    expect(oldSpice?.units_per_case).toBe(12);
    expect(oldSpice?.case_price).toBe(78.72);
  });

  it("reads the starter mark", () => {
    const [oldSpice, toms] = parsed(`${HEADER}\n${OLD_SPICE}\n${TOMS}`);
    expect(oldSpice?.starter).toBe(true);
    expect(toms?.starter).toBe(false);
  });

  it("accepts a stored image but never a link to another site", () => {
    const stored = parsed(`${HEADER},image_url\n${OLD_SPICE},/__l5e/assets-v1/abc/old-spice.jpg`);
    expect(stored[0]?.image_url).toBe("/__l5e/assets-v1/abc/old-spice.jpg");
    const none = parsed(`${HEADER},image_url\n${OLD_SPICE},`);
    expect(none[0]?.image_url).toBeNull();
    const hotlink = parseDriveCsv(`${HEADER},image_url\n${OLD_SPICE},https://cdn.shopify.com/x.jpg`);
    expect(hotlink.ok).toBe(false);
  });

  it("accepts stored extra photos but never links to another site", () => {
    const stored = parsed(`${HEADER},gallery_urls\n${OLD_SPICE},/a/1.jpg|/a/2.jpg`);
    expect(stored[0]?.gallery_urls).toEqual(["/a/1.jpg", "/a/2.jpg"]);
    expect(parseDriveCsv(`${HEADER},gallery_urls\n${OLD_SPICE},/a/1.jpg|https://cdn.shopify.com/x.jpg`).ok).toBe(false);
  });
});

describe("Pantry Drive contribution per unit", () => {
  const oldSpice = { contribution_per_unit: 1.63, child_share_per_unit: 1.3, team_share_per_unit: 0.33 };

  it("splits between the child (80%) and their team (20%) when a child is designated", () => {
    expect(driveContributionPerUnit(oldSpice, "child")).toEqual({ toChild: 1.3, toTeam: 0.33, toDesignee: 0 });
  });

  it("gives the full contribution to a designated team, program or the Alliance", () => {
    for (const designation of ["team", "program", "alliance"] as const) {
      expect(driveContributionPerUnit(oldSpice, designation)).toEqual({ toChild: 0, toTeam: 0, toDesignee: 1.63 });
    }
  });
});
