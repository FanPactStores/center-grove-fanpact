import { describe, expect, it } from "vitest";
import { cgChildCanEarn } from "../lib/cg-account-shared";
import {
  CG_RECHECK_MESSAGE,
  adminScope,
  claimDisputeActions,
  issueDisputeReplacement,
  unlinkClaim,
  unlinkReason,
  type CGDisputeActor,
  type CGDisputeCodeRow,
  type CGDisputeStore,
} from "../lib/cg-claim";

type Code = CGDisputeCodeRow & { childId: string | null };
type Child = { id: string; status: string; recheck: boolean };
type Log = { code: string; action: "unlink" | "replacement"; reason: string; replacement: string | null; actor: CGDisputeActor };
/** A paid order made while the child was verified: what is "held" for the child. */
type Order = { id: string; childId: string; childContribution: number };

const FANPACT = adminScope({ isAdmin: true, schools: [] });
const CGHS_ADMIN = adminScope({ isAdmin: false, schools: ["cghs"] });
const CGE_ADMIN = adminScope({ isAdmin: false, schools: ["cge"] });
const OFFICE = { userId: "office", email: "office@cghs.example" };
const REASON = "The school confirmed this code went home with a different student.";

/** An in-memory stand-in for the database. */
function memory(options: { raceOnReplacement?: boolean } = {}) {
  const codes: Code[] = [
    { code: "ABCD2345", schoolSlug: "cghs", status: "claimed", isDemo: false, unlinked: false, replacedBy: null, childId: "child-1" },
    { code: "WXYZ6789", schoolSlug: "cghs", status: "unused", isDemo: false, unlinked: false, replacedBy: null, childId: null },
  ];
  const children: Child[] = [{ id: "child-1", status: "verified", recheck: false }];
  const orders: Order[] = [{ id: "order-1", childId: "child-1", childContribution: 12.4 }];
  const log: Log[] = [];
  const store: CGDisputeStore = {
    unlink: async ({ code, reason, actor }) => {
      const row = codes.find((c) => c.code === code && c.status === "claimed");
      if (!row) return false;
      row.status = "void";
      row.unlinked = true;
      const child = children.find((c) => c.id === row.childId && c.status === "verified");
      if (child) Object.assign(child, { status: "pending", recheck: true });
      log.push({ code, action: "unlink", reason, replacement: null, actor });
      return true;
    },
    addCode: async (like) => {
      const code = `NEWC${String(codes.length).padStart(4, "2")}`;
      codes.push({ ...like, code, status: "unused", unlinked: false, replacedBy: null, childId: null });
      return code;
    },
    recordReplacement: async ({ code, replacement, actor }) => {
      const row = codes.find((c) => c.code === code && c.status === "void" && c.unlinked && !c.replacedBy);
      if (!row || options.raceOnReplacement) return false;
      row.replacedBy = replacement;
      log.push({ code, action: "replacement", reason: "", replacement, actor });
      return true;
    },
    voidCode: async (code) => {
      const row = codes.find((c) => c.code === code && c.status === "unused");
      if (!row) return false;
      row.status = "void";
      return true;
    },
  };
  return { store, codes, children, orders, log };
}

describe("Center Grove family codes: unlink this claim", () => {
  it("requires a reason, and nothing changes without one", async () => {
    const { store, codes, children, log } = memory();
    for (const reason of ["", "   ", "x", undefined, 42]) {
      expect(await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, reason)).toEqual({ ok: false, reason: "reason" });
    }
    expect(unlinkReason("  wrong   family ")).toBe("wrong family");
    expect(codes[0]).toMatchObject({ status: "claimed", unlinked: false });
    expect(children[0]).toEqual({ id: "child-1", status: "verified", recheck: false });
    expect(log).toEqual([]);
  });

  it("moves the child to pending, and the child stops earning until resolved", async () => {
    const { store, codes, children } = memory();
    expect(cgChildCanEarn(children[0]!)).toBe(true);
    expect(await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, REASON)).toEqual({ ok: true });
    expect(codes[0]).toMatchObject({ status: "void", unlinked: true });
    expect(children[0]).toEqual({ id: "child-1", status: "pending", recheck: true });
    expect(cgChildCanEarn(children[0]!)).toBe(false);
    // Resolved: an admin approves the link again.
    expect(cgChildCanEarn({ status: "verified", recheck: false })).toBe(true);
  });

  it("a child simply waiting for an admin still earns; a rejected child never does", () => {
    expect(cgChildCanEarn({ status: "pending" })).toBe(true);
    expect(cgChildCanEarn({ status: "pending", recheck: false })).toBe(true);
    expect(cgChildCanEarn({ status: "rejected" })).toBe(false);
  });

  it("tells the guardian to contact the school office", () => {
    expect(CG_RECHECK_MESSAGE).toBe("Your school asked us to recheck this link - contact your school office.");
  });

  it("keeps a log of who did it and why", async () => {
    const { store, codes, log } = memory();
    await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, `  ${REASON}  `);
    expect(log).toEqual([
      {
        code: "ABCD2345",
        action: "unlink",
        reason: REASON,
        replacement: null,
        actor: { userId: "office", email: "office@cghs.example", role: "school_admin" },
      },
    ]);
    const other = memory();
    await unlinkClaim(other.store, FANPACT, { userId: "mike", email: "mike@fanpact.net" }, other.codes[0]!, REASON);
    expect(other.log[0]?.actor).toEqual({ userId: "mike", email: "mike@fanpact.net", role: "fanpact_admin" });
  });

  it("is for FanPact admins and that school's school admins only", async () => {
    const { store, codes, children, log } = memory();
    expect(await unlinkClaim(store, CGE_ADMIN, OFFICE, codes[0]!, REASON)).toEqual({ ok: false, reason: "forbidden" });
    expect(await unlinkClaim(store, null, OFFICE, codes[0]!, REASON)).toEqual({ ok: false, reason: "forbidden" });
    // An admin whose email is not confirmed cannot be named in the log, so cannot act.
    expect(await unlinkClaim(store, CGHS_ADMIN, { userId: "office", email: null }, codes[0]!, REASON)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(children[0]?.status).toBe("verified");
    expect(log).toEqual([]);
  });

  it("only a claimed code can be unlinked, and only once", async () => {
    const { store, codes, log } = memory();
    expect(await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[1]!, REASON)).toEqual({ ok: false, reason: "not_claimed" });
    expect(await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, REASON)).toEqual({ ok: true });
    expect(await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, REASON)).toEqual({ ok: false, reason: "not_claimed" });
    expect(log).toHaveLength(1);
  });

  it("leaves contributions already held for the child exactly as they were", async () => {
    const { store, codes, orders } = memory();
    const before = structuredClone(orders);
    await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, REASON);
    await issueDisputeReplacement(store, CGHS_ADMIN, OFFICE, codes[0]!);
    expect(orders).toEqual(before);
  });
});

describe("Center Grove family codes: replacement code for the rightful family", () => {
  it("is offered once the claim is unlinked, not before", async () => {
    const { store, codes } = memory();
    expect(claimDisputeActions(codes[0]!)).toEqual({ canUnlink: true, canIssueReplacement: false });
    expect(await issueDisputeReplacement(store, CGHS_ADMIN, OFFICE, codes[0]!)).toEqual({ ok: false, reason: "not_unlinked" });
    expect(codes).toHaveLength(2);
    await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, REASON);
    expect(claimDisputeActions(codes[0]!)).toEqual({ canUnlink: false, canIssueReplacement: true });
  });

  it("is a new unused code for the same school, issued once and logged", async () => {
    const { store, codes, log } = memory();
    await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, REASON);
    const issued = await issueDisputeReplacement(store, FANPACT, { userId: "mike", email: "mike@fanpact.net" }, codes[0]!);
    if (!issued.ok) throw new Error("expected a replacement code");
    expect(codes.find((c) => c.code === issued.code)).toMatchObject({ schoolSlug: "cghs", status: "unused", childId: null });
    expect(codes[0]).toMatchObject({ status: "void", replacedBy: issued.code });
    expect(log[1]).toEqual({
      code: "ABCD2345",
      action: "replacement",
      reason: "",
      replacement: issued.code,
      actor: { userId: "mike", email: "mike@fanpact.net", role: "fanpact_admin" },
    });
    expect(claimDisputeActions(codes[0]!).canIssueReplacement).toBe(false);
    expect(await issueDisputeReplacement(store, CGHS_ADMIN, OFFICE, codes[0]!)).toEqual({ ok: false, reason: "not_unlinked" });
    expect(codes).toHaveLength(3);
  });

  it("a code that was only voided, never claimed, gets no dispute replacement", () => {
    expect(claimDisputeActions({ status: "void", unlinked: false, replacedBy: null })).toEqual({
      canUnlink: false,
      canIssueReplacement: false,
    });
  });

  it("another school's admin cannot issue it", async () => {
    const { store, codes } = memory();
    await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, REASON);
    expect(await issueDisputeReplacement(store, CGE_ADMIN, OFFICE, codes[0]!)).toEqual({ ok: false, reason: "forbidden" });
    expect(codes).toHaveLength(2);
  });

  it("never leaves a second live code when two admins act at once", async () => {
    const { store, codes } = memory({ raceOnReplacement: true });
    await unlinkClaim(store, CGHS_ADMIN, OFFICE, codes[0]!, REASON);
    expect(await issueDisputeReplacement(store, CGHS_ADMIN, OFFICE, codes[0]!)).toEqual({ ok: false, reason: "not_unlinked" });
    expect(codes.filter((c) => c.status === "unused").map((c) => c.code)).toEqual(["WXYZ6789"]);
  });
});
