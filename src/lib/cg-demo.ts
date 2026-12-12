/**
 * Center Grove demo accounts — client-safe rules.
 * A demo account is any account whose email starts with CG_DEMO_EMAIL_PREFIX.
 * Demo accounts, their children and their orders are left out of reports,
 * contribution totals and payouts (the `is_demo` columns and the SQL function
 * `cg_is_demo_email` use the same prefix — keep them in step).
 *
 * "Reset demo data" runs through a store so the same steps run on the server
 * (real database) and in tests (in-memory store).
 */
export const CG_DEMO_EMAIL_PREFIX = "mikemcmillan2182+guardian";

export function isDemoEmail(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase().startsWith(CG_DEMO_EMAIL_PREFIX);
}

/**
 * What a reset removes, in the order it removes them. Logins are never removed.
 * "claimCodes": demo family codes are put back to unused (and any child still linked to one goes).
 */
export const CG_DEMO_KINDS = ["teamChanges", "savedStudents", "children", "claimCodes", "designations", "driveLists", "driveOrders"] as const;
export type CGDemoKind = (typeof CG_DEMO_KINDS)[number];

export const CG_DEMO_KIND_LABEL: Record<CGDemoKind, string> = {
  children: "Children",
  teamChanges: "Team changes",
  savedStudents: "Saved students",
  claimCodes: "Claimed demo family codes",
  designations: "Designations",
  driveLists: "Saved drive lists",
  driveOrders: "Drive orders",
};

export type CGDemoAccount = { id: string; email: string | null };
export type CGDemoCounts = Record<CGDemoKind, number>;
export type CGDemoSummary = { accounts: number; counts: CGDemoCounts; total: number };

export type CGDemoStore = {
  /** Every account, demo or not; the rule below picks the demo ones. */
  listAccounts(): Promise<CGDemoAccount[]>;
  /** How many records of this kind belong to these accounts. */
  count(kind: CGDemoKind, userIds: string[]): Promise<number>;
  /** Deletes the records of this kind that belong to these accounts; returns how many. */
  remove(kind: CGDemoKind, userIds: string[]): Promise<number>;
};

/** The only place that decides whose data a reset may touch. */
export function demoAccountIds(accounts: CGDemoAccount[]): string[] {
  return accounts.filter((a) => a.id && isDemoEmail(a.email)).map((a) => a.id);
}

async function tally(
  store: CGDemoStore,
  work: (kind: CGDemoKind, userIds: string[]) => Promise<number>,
): Promise<CGDemoSummary> {
  const userIds = demoAccountIds(await store.listAccounts());
  const counts = { teamChanges: 0, savedStudents: 0, children: 0, claimCodes: 0, designations: 0, driveLists: 0, driveOrders: 0 };
  // No demo accounts: never call the store with an empty list.
  if (userIds.length > 0) {
    for (const kind of CG_DEMO_KINDS) counts[kind] = await work(kind, [...userIds]);
  }
  const total = CG_DEMO_KINDS.reduce((sum, kind) => sum + counts[kind], 0);
  return { accounts: userIds.length, counts, total };
}

/** What a reset would remove right now. Changes nothing. */
export function summarizeDemoData(store: CGDemoStore): Promise<CGDemoSummary> {
  return tally(store, (kind, ids) => store.count(kind, ids));
}

/** Removes demo accounts' records (never their logins) and reports how many went. */
export function resetDemoData(store: CGDemoStore): Promise<CGDemoSummary> {
  return tally(store, (kind, ids) => store.remove(kind, ids));
}
