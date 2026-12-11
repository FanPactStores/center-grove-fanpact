import { describe, expect, it } from "vitest";
import type { CGDriveCatalogProduct } from "../lib/cg-drive-products";
import {
  CG_DRIVE_FEE_FIXED,
  CG_DRIVE_FEE_RATE,
  driveCartFromList,
  driveMinimumMessage,
  driveOrderQuote,
  driveProcessingFee,
  driveReceiptFromStripe,
  driveSavings,
  groupDriveLines,
  isDriveUnreviewed,
  parseDriveCart,
  stripeCentsToDollars,
} from "../lib/cg-drive-order";

function product(over: Partial<CGDriveCatalogProduct>): CGDriveCatalogProduct {
  return {
    product_id: "P1",
    supplier: "",
    supplier_sku: "",
    upc: "",
    store_category: "",
    store_subcategory: "",
    drive_section: "Body Care",
    drive_subcategory: "Deodorants",
    drive_segment: "Men",
    best_value_rank: 1,
    is_recommended_pick: true,
    brand: "Old Spice",
    product_name: "Deodorant",
    unit_size: "3 oz",
    product_url: "",
    fanpact_price: 10,
    retail_price: 12,
    savings_per_unit: 2,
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
    case_price: 120,
    image_url: null,
    min_qty: 1,
    case_option_enabled: true,
    starter: false,
    gallery_urls: [],
    ...over,
  };
}

describe("Pantry Drive review totals", () => {
  it("savings are savings per unit times quantity, only where savings are shown", () => {
    const products = [
      product({ product_id: "A", savings_per_unit: 0.2, show_savings: true }),
      product({ product_id: "B", savings_per_unit: 5, show_savings: false }),
      product({ product_id: "C", savings_per_unit: 1.15, show_savings: true }),
    ];
    const lines = [
      { product_id: "A", qty: 3 },
      { product_id: "B", qty: 4 },
      { product_id: "C", qty: 2 },
    ];
    expect(driveSavings(lines, products)).toBe(2.9);
  });

  it("marks only suggested lines the family never touched as not reviewed", () => {
    expect(isDriveUnreviewed({ suggested: true, touched: false })).toBe(true);
    expect(isDriveUnreviewed({ suggested: false, touched: true })).toBe(false);
    expect(isDriveUnreviewed({ suggested: false, touched: false })).toBe(false);
  });

  it("groups the list by section in the checklist order", () => {
    const products = [
      product({ product_id: "H", drive_section: "Household" }),
      product({ product_id: "B", drive_section: "Body Care" }),
      product({ product_id: "X", drive_section: "Household", active: false }),
    ];
    const groups = groupDriveLines(
      [
        { product_id: "H", qty: 1 },
        { product_id: "X", qty: 1 },
        { product_id: "B", qty: 2 },
      ],
      products,
    );
    expect(groups.map((g) => g.section)).toEqual(["Body Care", "Household"]);
    expect(groups[1]?.lines.map((l) => l.line.product_id)).toEqual(["H"]);
  });
});

describe("Pantry Drive $50 minimum on the review screen", () => {
  it("says how far away the list is while below $50", () => {
    expect(driveMinimumMessage(37.6)).toBe("$12.40 away from the $50 minimum");
    expect(driveMinimumMessage(0)).toBe("$50.00 away from the $50 minimum");
  });

  it("says nothing once the subtotal reaches $50", () => {
    expect(driveMinimumMessage(50)).toBeNull();
    expect(driveMinimumMessage(172.66)).toBeNull();
  });
});

describe("Pantry Drive cart and card processing fee", () => {
  it("converts Stripe's integer cents to dollars exactly once", () => {
    expect(stripeCentsToDollars(16368)).toBe(163.68);
    expect(stripeCentsToDollars(0)).toBe(0);
  });

  it("grosses up a $100 product subtotal to a $3.30 fee", () => {
    expect(driveProcessingFee(100)).toBe(3.3);
  });
  it("grosses up a $172.66 product subtotal to a $5.47 fee", () => {
    expect(driveProcessingFee(172.66)).toBe(5.47);
  });
  it("grosses up a $50 product subtotal to a $1.81 fee", () => {
    expect(driveProcessingFee(50)).toBe(1.81);
  });
  it("keeps the percentage and fixed charge in the named fee settings", () => {
    expect(CG_DRIVE_FEE_RATE).toBe(0.029);
    expect(CG_DRIVE_FEE_FIXED).toBe(0.3);
  });
  it.each([50, 100, 172.66])("covers the full $%s subtotal after Stripe's charge", (subtotal) => {
    const fee = driveProcessingFee(subtotal);
    const exactFee = (subtotal + 0.30) / (1 - 0.029) - subtotal;
    expect(fee).toBe(Math.ceil(exactFee * 100) / 100);
    expect((subtotal + fee) * (1 - 0.029) - 0.30).toBeGreaterThanOrEqual(subtotal);
  });
  it("charges nothing on an empty order", () => {
    expect(driveProcessingFee(0)).toBe(0);
  });

  it("the quote uses the catalog's prices and skips products no longer offered", () => {
    const products = [
      product({ product_id: "A", fanpact_price: 6.56 }),
      product({ product_id: "B", fanpact_price: 20, active: false }),
    ];
    const quote = driveOrderQuote(
      [
        { product_id: "A", qty: 10 },
        { product_id: "B", qty: 5 },
        { product_id: "GONE", qty: 5 },
      ],
      products,
    );
    expect(quote.subtotal).toBe(65.6);
    expect(quote.fee).toBe(2.27);
  });

  it("the cart takes the list's offered products and never goes below a minimum", () => {
    const products = [
      product({ product_id: "A", min_qty: 3 }),
      product({ product_id: "B", active: false }),
    ];
    expect(
      driveCartFromList(
        [
          { product_id: "A", qty: 1 },
          { product_id: "B", qty: 2 },
        ],
        products,
      ),
    ).toEqual([{ product_id: "A", qty: 3 }]);
  });

  it("reads a saved cart, dropping repeats and broken lines", () => {
    expect(
      parseDriveCart([{ product_id: "A", qty: 2 }, { product_id: "A", qty: 9 }, { qty: 1 }, "x", { product_id: "B" }]),
    ).toEqual([{ product_id: "A", qty: 2 }]);
  });
});

describe("Pantry Drive receipt as Stripe charged it", () => {
  it("splits products, card processing fee, tax and total from Stripe's cents", () => {
    const receipt = driveReceiptFromStripe(
      [
        { amountSubtotal: 10000, amountTax: 700, isFee: false },
        { amountSubtotal: 5863, amountTax: 410, isFee: false },
        { amountSubtotal: 505, amountTax: 0, isFee: true },
      ],
      { amountTax: 1110, amountTotal: 17478 },
    );
    expect(receipt).toEqual({ subtotal: 158.63, fee: 5.05, tax: 11.1, total: 174.78, feeTax: 0 });
  });
  it("reports any tax Stripe put on the card processing fee", () => {
    const receipt = driveReceiptFromStripe(
      [{ amountSubtotal: 505, amountTax: 35, isFee: true }],
      { amountTax: 35, amountTotal: 540 },
    );
    expect(receipt.feeTax).toBe(0.35);
  });
});
