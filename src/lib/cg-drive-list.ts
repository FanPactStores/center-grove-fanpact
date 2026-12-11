// Pantry Drive checklist rules shared by the browser and the tests:
// household answers, the starter list, quantities, cases and totals.
// No database or browser APIs in here.
import type { CGDesignationType } from "./cg-account-shared";
import { driveContributionPerUnit, type CGDriveCatalogProduct } from "./cg-drive-products";

/** The checklist steps, in the owner's order. */
export const CG_DRIVE_SECTIONS = [
  "Body Care",
  "Hair Care",
  "Face & Skin",
  "Baby",
  "Health Care",
  "Household",
  "Coffee & Tea",
] as const;

/** "Skip sections we don't need": each key is a section or a subcategory name. */
export const CG_DRIVE_SKIP_OPTIONS = ["Baby", "Coffee & Tea", "Hair Color", "Cosmetics"] as const;

/** A family must reach this subtotal before ordering. */
export const CG_DRIVE_MINIMUM = 50;
export const CG_DRIVE_MAX_QTY = 99;
const MAX_PEOPLE = 12;

export type CGDriveHousehold = {
  adults: number;
  children: number;
  baby: boolean;
  teen: boolean;
  skip: string[];
};

export type CGDriveItem = {
  product_id: string;
  qty: number;
  /** Put on the list by the starter list and not changed by the family yet. */
  suggested: boolean;
  /** The family added or changed this line themselves. */
  touched: boolean;
};

export const CG_DRIVE_DEFAULT_HOUSEHOLD: CGDriveHousehold = {
  adults: 2,
  children: 1,
  baby: false,
  teen: false,
  skip: [],
};

function wholeNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Reads saved household answers; null when the family has not answered yet. */
export function parseHousehold(raw: unknown): CGDriveHousehold | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r["adults"] !== "number") return null;
  const skip = Array.isArray(r["skip"]) ? r["skip"] : [];
  const allowed: readonly string[] = CG_DRIVE_SKIP_OPTIONS;
  return {
    adults: wholeNumber(r["adults"], 1, MAX_PEOPLE, 1),
    children: wholeNumber(r["children"], 0, MAX_PEOPLE, 0),
    baby: r["baby"] === true,
    teen: r["teen"] === true,
    skip: skip.filter((s): s is string => typeof s === "string" && allowed.includes(s)),
  };
}

/** Reads saved list lines, dropping anything malformed and repeated products. */
export function parseItems(raw: unknown): CGDriveItem[] {
  if (!Array.isArray(raw)) return [];
  const items: CGDriveItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const r = entry as Record<string, unknown>;
    const id = r["product_id"];
    if (typeof id !== "string" || id === "" || seen.has(id)) continue;
    seen.add(id);
    items.push({
      product_id: id,
      qty: wholeNumber(r["qty"], 1, CG_DRIVE_MAX_QTY, 1),
      suggested: r["suggested"] === true,
      touched: r["touched"] === true,
    });
  }
  return items;
}

export function clampHousehold(h: CGDriveHousehold): CGDriveHousehold {
  return {
    ...h,
    adults: wholeNumber(h.adults, 1, MAX_PEOPLE, 1),
    children: wholeNumber(h.children, 0, MAX_PEOPLE, 0),
  };
}

export type CGDriveHouseholdHint = { adults?: number; children?: number };

/**
 * The adults and kids chosen with "Build my list", read back from a link or from the
 * account created on the way. Anything that is not a sensible whole number is dropped.
 */
export function parseHouseholdHint(raw: unknown): CGDriveHouseholdHint | null {
  if (typeof raw !== "object" || raw === null) return null;
  const source = raw as Record<string, unknown>;
  const read = (key: string, min: number) => {
    const value = source[key];
    const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    return typeof n === "number" && Number.isInteger(n) && n >= min && n <= MAX_PEOPLE ? n : undefined;
  };
  const adults = read("adults", 1);
  const children = read("children", 0);
  if (adults === undefined && children === undefined) return null;
  return { ...(adults !== undefined ? { adults } : {}), ...(children !== undefined ? { children } : {}) };
}

type Skippable = Pick<CGDriveCatalogProduct, "drive_section" | "drive_subcategory">;

/** True when the family chose to skip the product's section or subcategory. */
export function isDriveSkipped(product: Skippable, household: CGDriveHousehold): boolean {
  return household.skip.includes(product.drive_section) || household.skip.includes(product.drive_subcategory);
}

/** How many household members a "per person" recommendation counts for. */
export function audienceCount(audience: string, household: CGDriveHousehold): number {
  switch (audience.trim().toLowerCase()) {
    case "all":
      return household.adults + household.children;
    case "adult":
    case "men":
    case "women":
      return household.adults;
    case "child":
      return household.children;
    case "teen":
      return household.teen ? 1 : 0;
    case "baby":
      return household.baby ? 1 : 0;
    default:
      return 0;
  }
}

type Recommendable = Pick<CGDriveCatalogProduct, "rec_qty" | "rec_qty_basis" | "audience" | "min_qty">;

/**
 * The quantity we recommend for a full quarter. 0 means "nothing for this
 * household"; anything above 0 is never below the product's minimum.
 */
export function recommendedQty(product: Recommendable, household: CGDriveHousehold): number {
  const basis = product.rec_qty_basis.trim().toLowerCase();
  let qty = 0;
  if (basis === "per household") qty = product.rec_qty;
  else if (basis === "per person") qty = product.rec_qty * audienceCount(product.audience, household);
  else if (basis === "per baby") qty = household.baby ? product.rec_qty : 0;
  if (qty <= 0) return 0;
  return Math.min(CG_DRIVE_MAX_QTY, Math.max(qty, product.min_qty));
}

function clampQty(product: Pick<CGDriveCatalogProduct, "min_qty">, qty: number): number {
  const min = Math.max(1, product.min_qty);
  return Math.min(CG_DRIVE_MAX_QTY, Math.max(min, Math.round(qty)));
}

/**
 * How many units of a starter product go on the list automatically.
 * per household = the recommended quantity; per person = 1 for each matching
 * member (Men and Women count 1 each, since the household step has no
 * men/women count); per baby products are never prefilled.
 */
export function starterQty(product: Recommendable, household: CGDriveHousehold): number {
  const basis = product.rec_qty_basis.trim().toLowerCase();
  let qty = 0;
  if (basis === "per household") qty = product.rec_qty;
  else if (basis === "per person") {
    const audience = product.audience.trim().toLowerCase();
    if (audience === "men" || audience === "women") qty = 1;
    else if (audience === "baby") qty = 0;
    else qty = audienceCount(product.audience, household);
  }
  if (qty <= 0) return 0;
  return Math.min(CG_DRIVE_MAX_QTY, Math.max(qty, product.min_qty));
}

/**
 * The starter list: only products marked starter, at their starter quantity.
 * Skipped sections, zero quantities and size-choice products are left out.
 * Everything else is added only when the family taps Add.
 */
export function buildStarterList(products: CGDriveCatalogProduct[], household: CGDriveHousehold): CGDriveItem[] {
  const items: CGDriveItem[] = [];
  for (const p of products) {
    if (!p.active || !p.starter || p.size_variant || isDriveSkipped(p, household)) continue;
    const qty = starterQty(p, household);
    if (qty <= 0) continue;
    items.push({ product_id: p.product_id, qty, suggested: true, touched: false });
  }
  return items;
}

/**
 * Applies new household answers: everything the family chose themselves stays
 * (unless its section is now skipped) and the suggestions are rebuilt around it.
 */
export function applyHousehold(
  items: CGDriveItem[],
  products: CGDriveCatalogProduct[],
  household: CGDriveHousehold,
): CGDriveItem[] {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const kept = items.filter((i) => {
    const p = byId.get(i.product_id);
    return !i.suggested && p !== undefined && p.active && !isDriveSkipped(p, household);
  });
  const keptIds = new Set(kept.map((i) => i.product_id));
  return [...kept, ...buildStarterList(products, household).filter((i) => !keptIds.has(i.product_id))];
}

/** "Start with an empty list": removes every suggestion the family has not changed. */
export function clearSuggested(items: CGDriveItem[]): CGDriveItem[] {
  return items.filter((i) => !i.suggested);
}

/** Adds a product at the recommended quantity (or its minimum when nothing is recommended). */
export function addDriveItem(
  items: CGDriveItem[],
  product: CGDriveCatalogProduct,
  household: CGDriveHousehold,
  qty?: number,
): CGDriveItem[] {
  if (items.some((i) => i.product_id === product.product_id)) {
    return qty === undefined ? items : setDriveItemQty(items, product, qty);
  }
  const start = qty ?? recommendedQty(product, household);
  return [
    ...items,
    { product_id: product.product_id, qty: clampQty(product, start), suggested: false, touched: true },
  ];
}

/** Changes a quantity; never below the product's minimum. The line stops being a suggestion. */
export function setDriveItemQty(items: CGDriveItem[], product: CGDriveCatalogProduct, qty: number): CGDriveItem[] {
  return items.map((i) =>
    i.product_id === product.product_id
      ? { ...i, qty: clampQty(product, qty), suggested: false, touched: true }
      : i,
  );
}

export function removeDriveItem(items: CGDriveItem[], productId: string): CGDriveItem[] {
  return items.filter((i) => i.product_id !== productId);
}

/** Replaces one product with another in the same place, keeping the quantity. */
export function swapDriveItem(
  items: CGDriveItem[],
  fromId: string,
  to: CGDriveCatalogProduct,
): CGDriveItem[] {
  if (items.some((i) => i.product_id === to.product_id)) return removeDriveItem(items, fromId);
  return items.map((i) =>
    i.product_id === fromId
      ? { product_id: to.product_id, qty: clampQty(to, i.qty), suggested: false, touched: true }
      : i,
  );
}

type CaseFields = Pick<CGDriveCatalogProduct, "units_per_case" | "case_price" | "case_option_enabled" | "fanpact_price">;

/** The "buy the full case" offer: only for cases of 2 to 24 units, and only while the admin leaves it on. */
export function driveCaseOffer(product: CaseFields): { units: number; price: number } | null {
  if (!product.case_option_enabled) return null;
  const units = product.units_per_case;
  if (!Number.isInteger(units) || units < 2 || units > 24) return null;
  const price = product.case_price > 0 ? product.case_price : Math.round(units * product.fanpact_price * 100) / 100;
  return { units, price };
}

/** How many full cases a quantity is (0 when it is not a whole number of cases). */
export function driveFullCases(product: CaseFields, qty: number): number {
  const offer = driveCaseOffer(product);
  if (!offer || qty <= 0 || qty % offer.units !== 0) return 0;
  return qty / offer.units;
}

export type CGDriveTotals = {
  /** Units on the list. */
  count: number;
  subtotal: number;
  toChild: number;
  toTeam: number;
  toDesignee: number;
};

const cents = (amount: number) => Math.round(amount * 100);

/** Item count, subtotal and the running contribution: each per-unit amount times the quantity. */
export function driveTotals(
  items: CGDriveItem[],
  products: CGDriveCatalogProduct[],
  designation: CGDesignationType,
): CGDriveTotals {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  let count = 0;
  let subtotal = 0;
  let toChild = 0;
  let toTeam = 0;
  let toDesignee = 0;
  for (const item of items) {
    const p = byId.get(item.product_id);
    if (!p || !p.active) continue;
    const per = driveContributionPerUnit(p, designation);
    count += item.qty;
    subtotal += cents(p.fanpact_price) * item.qty;
    toChild += cents(per.toChild) * item.qty;
    toTeam += cents(per.toTeam) * item.qty;
    toDesignee += cents(per.toDesignee) * item.qty;
  }
  return {
    count,
    subtotal: subtotal / 100,
    toChild: toChild / 100,
    toTeam: toTeam / 100,
    toDesignee: toDesignee / 100,
  };
}

/** Progress to the minimum order. */
export function driveMinimumProgress(subtotal: number): { reached: boolean; remaining: number; fraction: number } {
  const remaining = Math.max(0, (cents(CG_DRIVE_MINIMUM) - cents(subtotal)) / 100);
  return {
    reached: remaining === 0,
    remaining,
    fraction: Math.min(1, Math.max(0, subtotal / CG_DRIVE_MINIMUM)),
  };
}

export type CGDriveSegment = { name: string; products: CGDriveCatalogProduct[] };
export type CGDriveSubcategory = { name: string; segments: CGDriveSegment[] };
export type CGDriveSection = { name: string; subcategories: CGDriveSubcategory[] };

/**
 * The checklist steps for a household: sections in the fixed order, each
 * grouped by subcategory then segment, recommended picks first, then best value. Skipped and inactive
 * products are left out, and so are sections with nothing left.
 */
export function groupDriveCatalog(products: CGDriveCatalogProduct[], household: CGDriveHousehold): CGDriveSection[] {
  const visible = products
    .filter((p) => p.active && !isDriveSkipped(p, household))
    .sort((a, b) => a.product_id.localeCompare(b.product_id));
  const sections: CGDriveSection[] = [];
  for (const name of CG_DRIVE_SECTIONS) {
    const subcategories: CGDriveSubcategory[] = [];
    for (const p of visible) {
      if (p.drive_section !== name) continue;
      let sub = subcategories.find((s) => s.name === p.drive_subcategory);
      if (!sub) {
        sub = { name: p.drive_subcategory, segments: [] };
        subcategories.push(sub);
      }
      let segment = sub.segments.find((s) => s.name === p.drive_segment);
      if (!segment) {
        segment = { name: p.drive_segment, products: [] };
        sub.segments.push(segment);
      }
      segment.products.push(p);
    }
    for (const sub of subcategories) {
      for (const segment of sub.segments) {
        segment.products.sort(
          (a, b) =>
            Number(b.is_recommended_pick) - Number(a.is_recommended_pick) ||
            (a.best_value_rank || 999) - (b.best_value_rank || 999) ||
            a.product_id.localeCompare(b.product_id),
        );
      }
    }
    if (subcategories.length > 0) sections.push({ name, subcategories });
  }
  return sections;
}

/** The household recommendation for a subcategory: its recommended picks added together. */
export function subcategorySuggestedQty(sub: CGDriveSubcategory, household: CGDriveHousehold): number {
  let total = 0;
  for (const segment of sub.segments) {
    for (const p of segment.products) {
      if (p.is_recommended_pick) total += recommendedQty(p, household);
    }
  }
  return total;
}

/** "2 adults and 2 kids" */
export function describeHousehold(household: CGDriveHousehold): string {
  const adults = `${household.adults} ${household.adults === 1 ? "adult" : "adults"}`;
  if (household.children === 0) return adults;
  return `${adults} and ${household.children} ${household.children === 1 ? "kid" : "kids"}`;
}

/** The size a size-choice product stands for, read from its name ("Size 4", "Large"). */
export function driveSizeLabel(product: Pick<CGDriveCatalogProduct, "product_name" | "unit_size">): string {
  const numbered = /\bSize\s+([A-Za-z0-9]+)\b/i.exec(product.product_name);
  if (numbered?.[1]) return `Size ${numbered[1]}`;
  const named = /\b(XX-?Large|X-?Large|XXL|XL|S\/M|L\/XL|Small|Medium|Large)\b/i.exec(product.product_name);
  if (named?.[1]) return named[1];
  return product.unit_size || product.product_name;
}
