import { describe, expect, it } from "vitest";
import {
  CG_DEMO_KINDS,
  demoAccountIds,
  isDemoEmail,
  resetDemoData,
  summarizeDemoData,
  type CGDemoAccount,
  type CGDemoKind,
  type CGDemoStore,
} from "../lib/cg-demo";

const DEMO5 = "mikemcmillan2182+guardian5@gmail.com";
const DEMO13 = "MikeMcMillan2182+Guardian13@gmail.com";
const ACCOUNTS: CGDemoAccount[] = [
  { id: "demo-5", email: DEMO5 },
  { id: "demo-13", email: DEMO13 },
  { id: "real-1", email: "parent@example.com" },
  { id: "real-2", email: "mikemcmillan2182@gmail.com" },
  { id: "real-3", email: "mike@fanpact.net" },
  { id: "real-4", email: "someone+mikemcmillan2182+guardian5@gmail.com" },
  { id: "real-5", email: null },
];

type Row = { id: string; owner: string };

/** An in-memory database: every kind holds rows owned by one account. */
function memoryStore(accounts = ACCOUNTS) {
  const tables = {} as Record<CGDemoKind, Row[]>;
  for (const kind of CG_DEMO_KINDS) {
    tables[kind] = accounts.flatMap((a) => [
      { id: `${kind}-${a.id}-1`, owner: a.id },
      { id: `${kind}-${a.id}-2`, owner: a.id },
    ]);
  }
  const calls: { kind: CGDemoKind; userIds: string[] }[] = [];
  const logins = accounts.map((a) => a.id);
  const store: CGDemoStore = {
    listAccounts: async () => accounts,
    count: async (kind, userIds) => tables[kind].filter((r) => userIds.includes(r.owner)).length,
    remove: async (kind, userIds) => {
      calls.push({ kind, userIds });
      const before = tables[kind].length;
      tables[kind] = tables[kind].filter((r) => !userIds.includes(r.owner));
      return before - tables[kind].length;
    },
  };
  return { store, tables, calls, logins };
}

describe("Center Grove demo accounts", () => {
  it("treats emails that start with mikemcmillan2182+guardian as demo, and nothing else", () => {
    expect(isDemoEmail(DEMO5)).toBe(true);
    expect(isDemoEmail(DEMO13)).toBe(true);
    expect(isDemoEmail("  mikemcmillan2182+guardian14@gmail.com ")).toBe(true);
    expect(isDemoEmail("mikemcmillan2182@gmail.com")).toBe(false);
    expect(isDemoEmail("mikemcmillan2182+other@gmail.com")).toBe(false);
    expect(isDemoEmail("someone+mikemcmillan2182+guardian5@gmail.com")).toBe(false);
    expect(isDemoEmail("mike@fanpact.net")).toBe(false);
    expect(isDemoEmail("")).toBe(false);
    expect(isDemoEmail(null)).toBe(false);
  });

  it("picks only demo accounts", () => {
    expect(demoAccountIds(ACCOUNTS)).toEqual(["demo-5", "demo-13"]);
  });
});

describe("Center Grove: Reset demo data", () => {
  it("removes every kind of record for demo accounts and reports how many", async () => {
    const { store, tables } = memoryStore();
    const result = await resetDemoData(store);
    expect(result.accounts).toBe(2);
    expect(result.counts).toEqual({ teamChanges: 4, savedStudents: 4, children: 4, claimCodes: 4, designations: 4, driveLists: 4, driveOrders: 4 });
    expect(result.total).toBe(28);
    for (const kind of CG_DEMO_KINDS) {
      expect(tables[kind].some((r) => r.owner.startsWith("demo-"))).toBe(false);
    }
  });

  it("never touches a non-demo account", async () => {
    const { store, tables, calls } = memoryStore();
    const before = structuredClone(tables);
    await resetDemoData(store);
    for (const kind of CG_DEMO_KINDS) {
      const realBefore = before[kind].filter((r) => r.owner.startsWith("real-"));
      expect(realBefore).toHaveLength(10);
      expect(tables[kind]).toEqual(realBefore);
    }
    // Every delete was asked for demo accounts only.
    expect(calls).toHaveLength(CG_DEMO_KINDS.length);
    for (const call of calls) expect(call.userIds).toEqual(["demo-5", "demo-13"]);
  });

  it("keeps the demo accounts' logins", async () => {
    const { store, logins } = memoryStore();
    await resetDemoData(store);
    expect(logins).toEqual(ACCOUNTS.map((a) => a.id));
    expect(Object.keys(store)).toEqual(["listAccounts", "count", "remove"]);
  });

  it("deletes nothing at all when there are no demo accounts", async () => {
    const real = ACCOUNTS.filter((a) => a.id.startsWith("real-"));
    const { store, tables, calls } = memoryStore(real);
    const result = await resetDemoData(store);
    expect(result).toEqual({
      accounts: 0,
      counts: { teamChanges: 0, savedStudents: 0, children: 0, claimCodes: 0, designations: 0, driveLists: 0, driveOrders: 0 },
      total: 0,
    });
    expect(calls).toHaveLength(0);
    for (const kind of CG_DEMO_KINDS) expect(tables[kind]).toHaveLength(10);
  });

  it("removes team changes before children", async () => {
    const { store, calls } = memoryStore();
    await resetDemoData(store);
    const order = calls.map((c) => c.kind);
    expect(order.indexOf("teamChanges")).toBeLessThan(order.indexOf("children"));
  });

  it("un-claims demo family codes after their children are removed", async () => {
    const { store, tables, calls } = memoryStore();
    const result = await resetDemoData(store);
    expect(result.counts.claimCodes).toBe(4);
    expect(tables.claimCodes.some((r) => r.owner.startsWith("demo-"))).toBe(false);
    // Codes used by real accounts are never touched.
    expect(tables.claimCodes.filter((r) => r.owner.startsWith("real-"))).toHaveLength(10);
    const order = calls.map((c) => c.kind);
    expect(order.indexOf("children")).toBeLessThan(order.indexOf("claimCodes"));
  });

  it("a second reset removes nothing", async () => {
    const { store } = memoryStore();
    await resetDemoData(store);
    expect((await resetDemoData(store)).total).toBe(0);
  });

  it("the count shown before confirming matches what a reset removes, and changes nothing", async () => {
    const { store, tables } = memoryStore();
    const before = structuredClone(tables);
    const preview = await summarizeDemoData(store);
    expect(tables).toEqual(before);
    expect(await resetDemoData(store)).toEqual(preview);
  });
});
