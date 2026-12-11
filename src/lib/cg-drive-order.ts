// Pantry Drive review, cart and order money rules shared by the browser, the
// server and the tests. No database or browser APIs in here.
import {
  CG_DRIVE_MAX_QTY,
  CG_DRIVE_MINIMUM,
  CG_DRIVE_SECTIONS,
  driveMinimumProgress,
  type CGDriveItem,
} from "./cg-drive-list";
import type { CGDriveCatalogProduct } from "./cg-drive-products";

/** The name of the drive cart everywhere it shows. */
export const CG_DRIVE_CART_LABEL = "Pantry Drive order - pickup around February 15";

/** Stripe's share and fixed charge: the only inputs to the card-fee gross-up. */
export const CG_DRIVE_FEE_RATE = 0.029;
export const CG_DRIVE_FEE_FIXED = 0.3;

const cents = (amount: number) => Math.round(amount * 100);

/** Stripe returns money as integer cents; order records and screens use dollars. */
export function stripeCentsToDollars(amount: number): number {
  return amount / 100;
}

export type StripeReceiptLine = { amountSubtotal: number; amountTax: number; isFee: boolean };
export type CGDriveReceipt = { subtotal: number; fee: number; tax: number; total: number; feeTax: number };

/**
 * The four receipt amounts exactly as Stripe charged them (Stripe amounts are in cents).
 * Subtotal is the product lines only; the card processing fee is its own line and
 * `feeTax` reports any tax Stripe put on it (it must be 0).
 */
export function driveReceiptFromStripe(
  lines: StripeReceiptLine[],
  session: { amountTax: number; amountTotal: number },
): CGDriveReceipt {
  let subtotal = 0;
  let fee = 0;
  let feeTax = 0;
  for (const line of lines) {
    if (line.isFee) {
      fee += line.amountSubtotal;
      feeTax += line.amountTax;
    } else {
      subtotal += line.amountSubtotal;
    }
  }
  return {
    subtotal: stripeCentsToDollars(subtotal),
    fee: stripeCentsToDollars(fee),
    tax: stripeCentsToDollars(session.amountTax),
    total: stripeCentsToDollars(session.amountTotal),
    feeTax: stripeCentsToDollars(feeTax),
  };
}

/**
 * Gross up the items subtotal so the remaining amount covers Stripe's whole charge.
 * Round UP to the cent; an empty order has no fee. Stripe marks this line non-taxable.
 */
export function driveProcessingFee(subtotal: number): number {
  const base = cents(subtotal);
  if (base <= 0) return 0;
  const feeCents = (base + cents(CG_DRIVE_FEE_FIXED)) / (1 - CG_DRIVE_FEE_RATE) - base;
  // The tiny tolerance prevents a mathematically exact cent from rounding up on floating-point error.
  return Math.ceil(feeCents - 1e-9) / 100;
}

/** A product and quantity in the drive cart. */
export type CGDriveCartLine = { product_id: string; qty: number };

/** Reads saved cart (or list) lines, dropping anything malformed and repeated products. */
export function parseDriveCart(raw: unknown): CGDriveCartLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: CGDriveCartLine[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const r = entry as Record<string, unknown>;
    const id = r["product_id"];
    const qty = r["qty"];
    if (typeof id !== "string" || id === "" || seen.has(id)) continue;
    if (typeof qty !== "number" || !Number.isFinite(qty)) continue;
    seen.add(id);
    lines.push({ product_id: id, qty: Math.min(CG_DRIVE_MAX_QTY, Math.max(1, Math.round(qty))) });
  }
  return lines;
}

type Sellable = Pick<CGDriveCatalogProduct, "product_id" | "active" | "min_qty">;

/** "Add to cart": the list's products that are still offered, never below a product's minimum. */
export function driveCartFromList(items: CGDriveCartLine[], products: Sellable[]): CGDriveCartLine[] {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const lines: CGDriveCartLine[] = [];
  for (const item of items) {
    const p = byId.get(item.product_id);
    if (!p || !p.active) continue;
    lines.push({ product_id: p.product_id, qty: Math.min(CG_DRIVE_MAX_QTY, Math.max(item.qty, p.min_qty, 1)) });
  }
  return lines;
}

/** Cart lines in the shape the list totals expect. */
export function driveCartAsItems(lines: CGDriveCartLine[]): CGDriveItem[] {
  return lines.map((l) => ({ product_id: l.product_id, qty: l.qty, suggested: false, touched: true }));
}

type Saving = Pick<CGDriveCatalogProduct, "product_id" | "active" | "savings_per_unit" | "show_savings">;

/** "You save $X vs. retail": savings per unit times quantity, only for products that show savings. */
export function driveSavings(lines: CGDriveCartLine[], products: Saving[]): number {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  let total = 0;
  for (const line of lines) {
    const p = byId.get(line.product_id);
    if (!p || !p.active || !p.show_savings || p.savings_per_unit <= 0) continue;
    total += cents(p.savings_per_unit) * line.qty;
  }
  return total / 100;
}

type Priced = Pick<CGDriveCatalogProduct, "product_id" | "active" | "fanpact_price">;

/** Items subtotal and processing fee from the catalog's own prices. */
export function driveOrderQuote(lines: CGDriveCartLine[], products: Priced[]): { subtotal: number; fee: number } {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  let subtotal = 0;
  for (const line of lines) {
    const p = byId.get(line.product_id);
    if (!p || !p.active) continue;
    subtotal += cents(p.fanpact_price) * line.qty;
  }
  return { subtotal: subtotal / 100, fee: driveProcessingFee(subtotal / 100) };
}

/** A suggested line the family never changed. */
export function isDriveUnreviewed(item: Pick<CGDriveItem, "suggested" | "touched">): boolean {
  return item.suggested && !item.touched;
}

export type CGDriveLineGroup<T> = { section: string; lines: Array<{ line: T; product: CGDriveCatalogProduct }> };

/** The list grouped by section in the checklist's order; products no longer offered are left out. */
export function groupDriveLines<T extends CGDriveCartLine>(
  lines: T[],
  products: CGDriveCatalogProduct[],
): CGDriveLineGroup<T>[] {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const order: string[] = [...CG_DRIVE_SECTIONS];
  const groups = new Map<string, CGDriveLineGroup<T>>();
  for (const line of lines) {
    const product = byId.get(line.product_id);
    if (!product || !product.active) continue;
    const section = product.drive_section;
    if (!order.includes(section)) order.push(section);
    const group = groups.get(section) ?? { section, lines: [] };
    group.lines.push({ line, product });
    groups.set(section, group);
  }
  return order.flatMap((section) => {
    const group = groups.get(section);
    return group ? [group] : [];
  });
}

const money = (amount: number) => `$${amount.toFixed(2)}`;

/** Shown under the disabled button, e.g. "$12.40 away from the $50 minimum"; null once reached. */
export function driveMinimumMessage(subtotal: number): string | null {
  const progress = driveMinimumProgress(subtotal);
  if (progress.reached) return null;
  return `${money(progress.remaining)} away from the $${CG_DRIVE_MINIMUM} minimum`;
}
