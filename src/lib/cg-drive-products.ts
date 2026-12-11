// Pantry Drive catalog rules shared by the browser, the server and the tests.
// No database or browser APIs in here.
import type { CGDesignationType } from "./cg-account-shared";

const TEXT_COLUMNS = [
  "product_id",
  "supplier",
  "supplier_sku",
  "upc",
  "store_category",
  "store_subcategory",
  "drive_section",
  "drive_subcategory",
  "drive_segment",
  "brand",
  "product_name",
  "unit_size",
  "product_url",
  "rec_qty_basis",
  "audience",
  "price_status",
] as const;
const MONEY_COLUMNS = [
  "fanpact_price",
  "retail_price",
  "savings_per_unit",
  "contribution_per_unit",
  "child_share_per_unit",
  "team_share_per_unit",
  "case_price",
] as const;
const BOOLEAN_COLUMNS = [
  "is_recommended_pick",
  "show_savings",
  "seasonal",
  "size_variant",
  "campaign_only",
  "active",
  "starter",
] as const;
const INTEGER_COLUMNS = ["best_value_rank", "rec_qty", "units_per_case"] as const;

type TextColumn = (typeof TEXT_COLUMNS)[number];
type MoneyColumn = (typeof MONEY_COLUMNS)[number];
type BooleanColumn = (typeof BOOLEAN_COLUMNS)[number];
type IntegerColumn = (typeof INTEGER_COLUMNS)[number];

/** The columns every Pantry Drive CSV must have, in the owner's order. */
export const CG_DRIVE_CSV_COLUMNS = [
  "product_id",
  "supplier",
  "supplier_sku",
  "upc",
  "store_category",
  "store_subcategory",
  "drive_section",
  "drive_subcategory",
  "drive_segment",
  "best_value_rank",
  "is_recommended_pick",
  "brand",
  "product_name",
  "unit_size",
  "product_url",
  "fanpact_price",
  "retail_price",
  "savings_per_unit",
  "show_savings",
  "contribution_per_unit",
  "child_share_per_unit",
  "team_share_per_unit",
  "rec_qty",
  "rec_qty_basis",
  "audience",
  "seasonal",
  "size_variant",
  "price_status",
  "campaign_only",
  "active",
  "units_per_case",
  "case_price",
  "starter",
] as const;

/** Extra columns a CSV may carry: links to images that are already our own copies. */
const OPTIONAL_COLUMN = "image_url";
/** Stored photos of the product, separated by "|". */
const GALLERY_COLUMN = "gallery_urls";
const MAX_GALLERY = 12;

export type CGDriveProduct = Record<TextColumn, string> &
  Record<MoneyColumn, number> &
  Record<BooleanColumn, boolean> &
  Record<IntegerColumn, number> & { image_url: string | null; gallery_urls?: string[] };

/** A product as stored: the CSV columns plus what admins set on the products page. */
export type CGDriveCatalogProduct = CGDriveProduct & {
  /** The lowest quantity a family may order. */
  min_qty: number;
  /** Admins can turn the "buy the full case" offer off per product. */
  case_option_enabled: boolean;
  /** Every stored photo of the product; image_url is the one shown in the drive. */
  gallery_urls: string[];
};

export type CGDriveCsvResult =
  | { ok: true; products: CGDriveProduct[] }
  | { ok: false; errors: string[] };

export const CG_DRIVE_CSV_MAX_CHARS = 2_000_000;
const MAX_ERRORS = 12;

/** Splits CSV text into rows of cells: quoted cells, doubled quotes, commas and line breaks inside quotes. */
export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function money(raw: string): number | null {
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return null;
  return Math.round(Number(raw) * 100) / 100;
}

/**
 * Reads a Pantry Drive CSV. Every column must be present under its own name;
 * prices become numbers with 2 decimals and TRUE/FALSE become true/false.
 * Any problem rejects the whole file, so a bad upload never half-replaces the catalog.
 */
export function parseDriveCsv(text: string): CGDriveCsvResult {
  if (text.length > CG_DRIVE_CSV_MAX_CHARS) return { ok: false, errors: ["This file is too large."] };
  const table = parseCsvText(text);
  const header = (table[0] ?? []).map((h) => h.trim());
  const errors: string[] = [];

  const missing = CG_DRIVE_CSV_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) errors.push(`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`);
  const known: readonly string[] = [...CG_DRIVE_CSV_COLUMNS, OPTIONAL_COLUMN, GALLERY_COLUMN];
  const extra = header.filter((h) => !known.includes(h));
  if (extra.length > 0) errors.push(`Unexpected column${extra.length > 1 ? "s" : ""}: ${extra.join(", ")}.`);
  const repeated = header.filter((h, i) => header.indexOf(h) !== i);
  if (repeated.length > 0) errors.push(`Column listed twice: ${[...new Set(repeated)].join(", ")}.`);
  if (errors.length > 0) return { ok: false, errors };
  if (table.length < 2) return { ok: false, errors: ["The file has no products."] };

  const products: CGDriveProduct[] = [];
  const seen = new Set<string>();
  for (let r = 1; r < table.length; r++) {
    const cells = table[r] ?? [];
    const line = r + 1;
    const at = (name: string) => (cells[header.indexOf(name)] ?? "").trim();
    const fail = (message: string) => {
      if (errors.length < MAX_ERRORS) errors.push(`Row ${line}: ${message}`);
    };
    if (cells.length !== header.length) {
      fail(`has ${cells.length} values but the header has ${header.length} columns.`);
      continue;
    }

    const product = { image_url: null } as CGDriveProduct;
    for (const c of TEXT_COLUMNS) product[c] = at(c);
    for (const c of MONEY_COLUMNS) {
      const value = money(at(c));
      if (value === null) fail(`${c} must be a number, found "${at(c)}".`);
      else product[c] = value;
    }
    for (const c of BOOLEAN_COLUMNS) {
      const value = at(c).toUpperCase();
      if (value !== "TRUE" && value !== "FALSE") fail(`${c} must be TRUE or FALSE, found "${at(c)}".`);
      else product[c] = value === "TRUE";
    }
    for (const c of INTEGER_COLUMNS) {
      if (!/^\d+$/.test(at(c))) fail(`${c} must be a whole number, found "${at(c)}".`);
      else product[c] = Number(at(c));
    }
    if (header.includes(OPTIONAL_COLUMN)) {
      const image = at(OPTIONAL_COLUMN);
      // Only our own stored copies: never a link to another site.
      if (image !== "" && !image.startsWith("/")) fail("image_url must be a stored image, not a link to another site.");
      else product.image_url = image === "" ? null : image;
    }
    if (header.includes(GALLERY_COLUMN)) {
      const photos = at(GALLERY_COLUMN)
        .split("|")
        .map((u) => u.trim())
        .filter(Boolean);
      if (photos.some((u) => !u.startsWith("/"))) fail("gallery_urls must be stored images, not links to another site.");
      else if (photos.length > MAX_GALLERY) fail(`gallery_urls has more than ${MAX_GALLERY} photos.`);
      else product.gallery_urls = photos;
    }

    if (product.product_id === "") fail("product_id is empty.");
    else if (seen.has(product.product_id)) fail(`product_id ${product.product_id} appears more than once.`);
    seen.add(product.product_id);
    if (product.product_name === "") fail("product_name is empty.");
    if (product.fanpact_price < 0) fail("fanpact_price cannot be negative.");
    if (product.units_per_case < 1) fail("units_per_case must be at least 1.");
    products.push(product);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, products };
}

type ContributionAmounts = Pick<
  CGDriveProduct,
  "contribution_per_unit" | "child_share_per_unit" | "team_share_per_unit"
>;

/**
 * Where one unit's contribution goes. A designated child gets the child share
 * and their team the team share; a designated team, program or the foundation
 * gets the full contribution.
 */
export function driveContributionPerUnit(
  product: ContributionAmounts,
  designation: CGDesignationType,
): { toChild: number; toTeam: number; toDesignee: number } {
  if (designation === "child") {
    return { toChild: product.child_share_per_unit, toTeam: product.team_share_per_unit, toDesignee: 0 };
  }
  return { toChild: 0, toTeam: 0, toDesignee: product.contribution_per_unit };
}

/** Search across the fields an admin would type: id, brand, name, categories, UPC and SKU. */
export function matchesDriveSearch(product: CGDriveProduct, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [
    product.product_id,
    product.brand,
    product.product_name,
    product.drive_section,
    product.drive_subcategory,
    product.drive_segment,
    product.store_category,
    product.upc,
    product.supplier_sku,
  ]
    .join(" ")
    .toLowerCase();
  return words.every((w) => haystack.includes(w));
}
