// Center Grove Pantry Drive: the public "raised this drive" counter. Pure rules,
// run on the server only; the browser receives the finished line, never the orders.
import type { CGDrivePhase } from "./cg-drive-phase";

export const CG_DRIVE_COUNTER_DEFAULT_THRESHOLD = 500;
/** An order counts once it is paid; pending and cancelled orders never do. */
export const CG_DRIVE_COUNTED_STATUSES: readonly string[] = ["paid", "ready_for_pickup", "picked_up"];

export type CGCounterOrder = {
  status: string;
  /** Anything but false is treated as a demo account's order. */
  isDemo: boolean | null;
  contributionTotal: number;
  userId: string;
};

export type CGCounterSettings = { threshold: number; includeDemo: boolean };
export type CGCounterTotals = { total: number; families: number };

/** Paid, non-cancelled orders of real families; demo orders only when the admin switched them in for a demo. */
export function driveCounterTotals(orders: CGCounterOrder[], includeDemo: boolean): CGCounterTotals {
  let cents = 0;
  const families = new Set<string>();
  for (const order of orders) {
    if (!CG_DRIVE_COUNTED_STATUSES.includes(order.status)) continue;
    if (order.isDemo !== false && !includeDemo) continue;
    cents += Math.round(order.contributionTotal * 100);
    families.add(order.userId);
  }
  return { total: cents / 100, families: families.size };
}

const dollars = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

export const CG_DRIVE_COUNTER_FIRST = "Be one of the first families to join this drive.";

export function driveCounterAmountText(totals: CGCounterTotals): string {
  return `${dollars(totals.total)} raised for Center Grove youth and their programs this drive - ${totals.families} ${
    totals.families === 1 ? "family" : "families"
  }`;
}

export type CGDriveCounterLine = { kind: "amount" | "first"; text: string };

/**
 * The line families see. The amount stays hidden until it reaches the admin's
 * threshold; below it, an invitation while families can still join, and nothing
 * once the drive has closed.
 */
export function driveCounterLine(input: {
  orders: CGCounterOrder[];
  settings: CGCounterSettings;
  phase: CGDrivePhase;
}): CGDriveCounterLine | null {
  const totals = driveCounterTotals(input.orders, input.settings.includeDemo);
  if (totals.families > 0 && totals.total >= input.settings.threshold) {
    return { kind: "amount", text: driveCounterAmountText(totals) };
  }
  return input.phase === "closed" ? null : { kind: "first", text: CG_DRIVE_COUNTER_FIRST };
}
