import { describe, expect, it } from "vitest";
import {
  CG_DRIVE_COUNTER_DEFAULT_THRESHOLD,
  CG_DRIVE_COUNTER_FIRST,
  driveCounterLine,
  driveCounterTotals,
  type CGCounterOrder,
} from "../lib/cg-drive-counter";

const order = (o: Partial<CGCounterOrder>): CGCounterOrder => ({
  status: "paid",
  isDemo: false,
  contributionTotal: 100,
  userId: "family-1",
  ...o,
});

const ORDERS: CGCounterOrder[] = [
  order({ contributionTotal: 210.1, userId: "family-1" }),
  order({ contributionTotal: 150.2, userId: "family-1", status: "ready_for_pickup" }),
  order({ contributionTotal: 200.05, userId: "family-2", status: "picked_up" }),
  order({ contributionTotal: 999, userId: "family-3", status: "pending" }),
  order({ contributionTotal: 999, userId: "family-4", status: "cancelled" }),
  order({ contributionTotal: 300, userId: "demo-1", isDemo: true }),
  order({ contributionTotal: 50, userId: "demo-2", isDemo: null }),
];
const real = { threshold: CG_DRIVE_COUNTER_DEFAULT_THRESHOLD, includeDemo: false };

describe("Pantry Drive contribution counter", () => {
  it("counts only paid orders of real families, and each family once", () => {
    expect(driveCounterTotals(ORDERS, false)).toEqual({ total: 560.35, families: 2 });
  });

  it("leaves out unpaid and cancelled orders even for demo accounts", () => {
    const unpaid = [order({ status: "pending", isDemo: true }), order({ status: "cancelled" })];
    expect(driveCounterTotals(unpaid, true)).toEqual({ total: 0, families: 0 });
  });

  it("counts demo orders only when the admin switched them in", () => {
    expect(driveCounterTotals(ORDERS, true)).toEqual({ total: 910.35, families: 4 });
  });

  it("shows the amount and the families once the threshold is reached", () => {
    expect(driveCounterLine({ orders: ORDERS, settings: real, phase: "open" })).toEqual({
      kind: "amount",
      text: "$560.35 raised for Center Grove youth and their programs this drive - 2 families",
    });
    const exact = [order({ contributionTotal: 500 })];
    expect(driveCounterLine({ orders: exact, settings: real, phase: "open" })?.text).toBe(
      "$500.00 raised for Center Grove youth and their programs this drive - 1 family",
    );
  });

  it("hides the amount below the threshold", () => {
    const line = driveCounterLine({ orders: ORDERS, settings: { threshold: 600, includeDemo: false }, phase: "open" });
    expect(line).toEqual({ kind: "first", text: CG_DRIVE_COUNTER_FIRST });
    expect(line?.text).not.toMatch(/\$|\d/);
    expect(driveCounterLine({ orders: [], settings: { threshold: 0, includeDemo: false }, phase: "before" })?.kind).toBe("first");
  });

  it("lets the demo switch carry the counter over the threshold", () => {
    const settings = { threshold: 600, includeDemo: true };
    expect(driveCounterLine({ orders: ORDERS, settings, phase: "open" })?.text).toBe(
      "$910.35 raised for Center Grove youth and their programs this drive - 4 families",
    );
  });

  it("does not invite families to join a drive that has closed", () => {
    expect(driveCounterLine({ orders: [], settings: real, phase: "closed" })).toBeNull();
    expect(driveCounterLine({ orders: ORDERS, settings: real, phase: "closed" })?.kind).toBe("amount");
  });
});
