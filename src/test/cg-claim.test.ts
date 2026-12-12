import { CG_NO_SUMMER } from "../lib/cg-summer";
import { describe, expect, it, vi } from "vitest";
import { matchRoster, normalizeName, tidyName, type CGChildDTO, type RosterRow } from "../lib/cg-account-shared";
import { checkChild, confirmChild, type CGAddChildStore } from "../lib/cg-add-child";
import {
  CG_CLAIM_ATTEMPT_LIMIT,
  CG_CLAIM_ATTEMPT_WINDOW_MS,
  CG_CLAIM_CODE_ALPHABET,
  adminScope,
  batchCounts,
  canManageSchool,
  claimAttemptAllowed,
  claimCardText,
  claimChild,
  claimCodesCsv,
  claimLink,
  formatClaimCode,
  isClaimCode,
  newClaimCode,
  parseClaimCode,
  pendingClaimCode,
  replaceClaimCode,
  voidClaimCode,
  withinScope,
  type CGAdminCodeStore,
  type CGClaimCodeRow,
  type CGClaimStore,
} from "../lib/cg-claim";

const REAL = "parent@example.com";
const DEMO = "mikemcmillan2182+guardian5@gmail.com";
const NOW = Date.UTC(2027, 7, 20, 15);

type Code = CGClaimCodeRow & { claimedBy: string | null; childId: string | null; replacedBy: string | null };
type Saved = CGChildDTO & { guardianUserId: string; via: string | null };

/** An in-memory stand-in for the database. */
function memory(options: { emails?: Record<string, string | null>; codes?: Array<Partial<Code> & { code: string }> } = {}) {
  const emails = options.emails ?? { g1: REAL, g2: "other@example.com", demo: DEMO };
  const codes: Code[] = (options.codes ?? [{ code: "ABCD2345" }, { code: "WXYZ6789", schoolSlug: "cge" }]).map((c) => ({
    schoolSlug: "cghs",
    status: "unused",
    isDemo: false,
    claimedBy: null,
    childId: null,
    replacedBy: null,
    ...c,
  }));
  const children: Saved[] = [];
  const failures: Array<{ userId: string; at: number }> = [];
  const grades: Record<string, string[]> = { cghs: ["9", "10", "11", "12"], cge: ["K", "1", "2", "3", "4", "5"] };
  const find = (userId: string, first: string, last: string) =>
    children.find(
      (c) =>
        c.guardianUserId === userId &&
        normalizeName(c.firstName) === normalizeName(first) &&
        normalizeName(c.lastName) === normalizeName(last),
    ) ?? null;
  const store: CGClaimStore = {
    confirmedEmail: async (userId) => emails[userId] ?? null,
    failedAttempts: async (userId, since) => failures.filter((f) => f.userId === userId && f.at >= since).map((f) => f.at),
    recordFailure: async (userId, at) => void failures.push({ userId, at }),
    findOwnChild: async (userId, first, last) => find(userId, first, last),
    findCode: async (code) => codes.find((c) => c.code === code) ?? null,
    gradeAllowed: async (school, grade) => (grades[school] ?? []).includes(grade),
    claimCode: async (code, userId) => {
      const row = codes.find((c) => c.code === code && c.status === "unused");
      if (!row) return false;
      row.status = "claimed";
      row.claimedBy = userId;
      return true;
    },
    releaseCode: async (code) => {
      const row = codes.find((c) => c.code === code && c.status === "claimed" && c.childId === null);
      if (row) {
        row.status = "unused";
        row.claimedBy = null;
      }
    },
    saveVerifiedChild: async (input) => {
      const existing = children.find((c) => c.id === input.existingChildId);
      if (existing) {
        Object.assign(existing, { status: "verified", via: "claim_code", verifiedVia: "claim_code", schoolSlug: input.schoolSlug, grade: input.grade });
        return existing;
      }
      const child: Saved = {
        id: `child-${children.length + 1}`,
        guardianUserId: input.userId,
        firstName: tidyName(input.firstName),
        lastName: tidyName(input.lastName),
        status: "verified",
        schoolSlug: input.schoolSlug,
        grade: input.grade,
        activities: [],
        shareActivitySlug: "general",
        schoolConfirmedAt: null,
        searchConsent: false,
        supportCode: `SUP${children.length + 1}`,
        payoutGuardian: true,
        codeSchoolSlug: input.schoolSlug,
        ...CG_NO_SUMMER,
        verifiedVia: "claim_code",
        via: "claim_code",
      };
      children.push(child);
      return child;
    },
    attachChild: async (code, childId) => {
      const row = codes.find((c) => c.code === code);
      if (row) row.childId = childId;
    },
  };
  const adminStore: CGAdminCodeStore = {
    voidCode: async (code, replacedBy) => {
      const row = codes.find((c) => c.code === code && c.status === "unused");
      if (!row) return false;
      row.status = "void";
      row.replacedBy = replacedBy;
      return true;
    },
    addCode: async (like) => {
      const code = `NEW${String(codes.length).padStart(5, "2")}`.replace(/[01]/g, "3");
      codes.push({ ...like, code, status: "unused", claimedBy: null, childId: null, replacedBy: null });
      return code;
    },
  };
  return { store, adminStore, codes, children, failures };
}

const alex = { code: "abcd-2345", firstName: "Alex", lastName: "Testerson", grade: "10" };

describe("Center Grove family codes: the code", () => {
  it("has 8 characters and never uses 0, O, 1 or I", () => {
    expect(CG_CLAIM_CODE_ALPHABET).toHaveLength(32);
    expect(CG_CLAIM_CODE_ALPHABET).not.toMatch(/[0O1I]/);
    const bytes = Uint8Array.from({ length: 8 }, (_, i) => i * 37 + 5);
    const code = newClaimCode(bytes);
    expect(code).toHaveLength(8);
    expect(isClaimCode(code)).toBe(true);
  });

  it("reads a code however it was typed, and rejects look-alikes", () => {
    expect(parseClaimCode(" abcd-2345 ")).toBe("ABCD2345");
    expect(formatClaimCode("abcd2345")).toBe("ABCD-2345");
    expect(parseClaimCode("ABCD234")).toBeNull();
    expect(parseClaimCode("ABCD2340")).toBeNull();
    expect(parseClaimCode("ABCDI345")).toBeNull();
    expect(parseClaimCode(42)).toBeNull();
  });

  it("links and cards carry the code, never a name", () => {
    expect(claimLink("abcd-2345")).toBe("https://centergrove-fanpact-hub.lovable.app/center-grove/claim/ABCD2345");
    expect(claimCardText("ABCD2345")).toBe(
      "Your FanPact family code: ABCD-2345. Go to https://centergrove-fanpact-hub.lovable.app/center-grove/claim/ABCD2345 or scan the QR code to link your student.",
    );
    expect(claimCodesCsv(["ABCD2345"], "Center Grove High School")).toBe(
      "code,school,claim link,school use\r\nABCD-2345,Center Grove High School,https://centergrove-fanpact-hub.lovable.app/center-grove/claim/ABCD2345,\r\n",
    );
  });
});

describe("Center Grove family codes: a guardian claims a code", () => {
  it("a valid, unused code verifies the child at once, sets the school and is used up", async () => {
    const { store, codes, children } = memory();
    const result = await claimChild(store, "g1", alex, NOW);
    expect(result).toMatchObject({
      outcome: "verified",
      child: { firstName: "Alex", status: "verified", schoolSlug: "cghs", grade: "10", verifiedVia: "claim_code" },
    });
    expect(codes[0]).toMatchObject({ status: "claimed", claimedBy: "g1", childId: children[0]?.id });
  });

  it("cannot be reused, by the same family or another", async () => {
    const { store, children } = memory();
    await claimChild(store, "g1", alex, NOW);
    const sibling = await claimChild(store, "g1", { ...alex, firstName: "Jordan" }, NOW);
    const other = await claimChild(store, "g2", { ...alex, firstName: "Riley", lastName: "Sample" }, NOW);
    expect(sibling).toMatchObject({ outcome: "invalid", reason: "used" });
    expect(other).toMatchObject({ outcome: "invalid", reason: "used" });
    expect(children).toHaveLength(1);
  });

  it("siblings use one code each, all on one account", async () => {
    const { store, children } = memory({ codes: [{ code: "ABCD2345" }, { code: "EFGH2345" }] });
    await claimChild(store, "g1", alex, NOW);
    const jordan = await claimChild(store, "g1", { ...alex, code: "EFGH2345", firstName: "Jordan", grade: "9" }, NOW);
    expect(jordan.outcome).toBe("verified");
    expect(children.map((c) => [c.firstName, c.guardianUserId, c.status])).toEqual([
      ["Alex", "g1", "verified"],
      ["Jordan", "g1", "verified"],
    ]);
  });

  it("an unknown or void code gives a clear answer and saves nothing", async () => {
    const { store, children } = memory({ codes: [{ code: "ABCD2345", status: "void" }] });
    expect(await claimChild(store, "g1", { ...alex, code: "ZZZZ9999" }, NOW)).toMatchObject({ outcome: "invalid", reason: "unknown" });
    expect(await claimChild(store, "g1", { ...alex, code: "not a code" }, NOW)).toMatchObject({ outcome: "invalid", reason: "unknown" });
    expect(await claimChild(store, "g1", alex, NOW)).toMatchObject({ outcome: "invalid", reason: "void" });
    expect(children).toHaveLength(0);
  });

  it("stops after 5 failed codes in 15 minutes, even for a good code, then allows again", async () => {
    const { store, codes } = memory();
    for (let i = 0; i < CG_CLAIM_ATTEMPT_LIMIT; i += 1) {
      const result = await claimChild(store, "g1", { ...alex, code: "ZZZZ9999" }, NOW + i * 1000);
      expect(result).toMatchObject({ outcome: "invalid", attemptsLeft: CG_CLAIM_ATTEMPT_LIMIT - 1 - i });
    }
    expect(await claimChild(store, "g1", alex, NOW + 60_000)).toEqual({ outcome: "limited" });
    expect(codes[0]?.status).toBe("unused");
    // Another account is not affected.
    expect((await claimChild(store, "g2", { ...alex, code: "WXYZ6789", grade: "3" }, NOW + 60_000)).outcome).toBe("verified");
    // 15 minutes after the first failure the account may try again.
    expect((await claimChild(store, "g1", alex, NOW + CG_CLAIM_ATTEMPT_WINDOW_MS + 5000)).outcome).toBe("verified");
  });

  it("counts only failures inside the 15 minutes", () => {
    const five = [1, 2, 3, 4, 5].map((n) => NOW - n * 60_000);
    expect(claimAttemptAllowed(five, NOW)).toBe(false);
    expect(claimAttemptAllowed(five.slice(1), NOW)).toBe(true);
    expect(claimAttemptAllowed(five.map((t) => t - CG_CLAIM_ATTEMPT_WINDOW_MS), NOW)).toBe(true);
  });

  it("a grade the code's school doesn't teach uses nothing up", async () => {
    const { store, codes, failures } = memory();
    expect(await claimChild(store, "g1", { ...alex, grade: "3" }, NOW)).toEqual({ outcome: "grade" });
    expect(codes[0]?.status).toBe("unused");
    expect(failures).toHaveLength(0);
  });

  it("keeps the code usable when the child could not be saved", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, codes } = memory();
    const broken: CGClaimStore = { ...store, saveVerifiedChild: () => Promise.reject(new Error("db down")) };
    expect((await claimChild(broken, "g1", alex, NOW)).outcome).toBe("error");
    expect(codes[0]).toMatchObject({ status: "unused", claimedBy: null });
    expect((await claimChild(store, "g1", alex, NOW)).outcome).toBe("verified");
    quiet.mockRestore();
  });

  it("does not use a code for a child already verified on the account", async () => {
    const { store, codes } = memory({ codes: [{ code: "ABCD2345" }, { code: "EFGH2345" }] });
    await claimChild(store, "g1", alex, NOW);
    expect((await claimChild(store, "g1", { ...alex, code: "EFGH2345" }, NOW)).outcome).toBe("exists");
    expect(codes[1]?.status).toBe("unused");
  });

  it("needs a confirmed email", async () => {
    const { store } = memory({ emails: { g1: null } });
    expect(await claimChild(store, "g1", alex, NOW)).toEqual({ outcome: "unconfirmed" });
  });

  it("demo codes work for demo accounts only", async () => {
    const { store, codes } = memory({ codes: [{ code: "ABCD2345", isDemo: true }] });
    expect(await claimChild(store, "g1", alex, NOW)).toMatchObject({ outcome: "invalid", reason: "unknown" });
    expect(codes[0]?.status).toBe("unused");
    expect((await claimChild(store, "demo", alex, NOW)).outcome).toBe("verified");
  });
});

describe("Center Grove family codes: the claim link survives sign-in", () => {
  it("keeps the code from the link, this browser or the new account", () => {
    expect(pendingClaimCode({ link: "abcd2345" })).toBe("ABCD2345");
    // Signed in on the same browser: the remembered code.
    expect(pendingClaimCode({ stored: "ABCD2345" })).toBe("ABCD2345");
    // Confirmation email opened in another browser: the code saved at registration.
    expect(pendingClaimCode({ stored: null, metadata: "ABCD-2345" })).toBe("ABCD2345");
    expect(pendingClaimCode({ link: "EFGH2345", stored: "ABCD2345", metadata: "WXYZ6789" })).toBe("EFGH2345");
  });

  it("ignores anything that is not a code", () => {
    expect(pendingClaimCode({ link: "<script>", stored: "", metadata: { code: "ABCD2345" } })).toBeNull();
    expect(pendingClaimCode({})).toBeNull();
  });
});

describe("Center Grove family codes: void and replacement", () => {
  it("a void code stops working", async () => {
    const { store, adminStore, codes } = memory();
    expect(await voidClaimCode(adminStore, codes[0]!)).toEqual({ ok: true });
    expect(await claimChild(store, "g1", alex, NOW)).toMatchObject({ outcome: "invalid", reason: "void" });
  });

  it("a replacement works for the same school, and the old code stops working", async () => {
    const { store, adminStore, codes } = memory();
    const replaced = await replaceClaimCode(adminStore, codes[0]!);
    if (!replaced.ok) throw new Error("expected a replacement");
    expect(codes[0]).toMatchObject({ status: "void", replacedBy: replaced.code });
    expect(await claimChild(store, "g1", alex, NOW)).toMatchObject({ outcome: "invalid", reason: "void" });
    expect(await claimChild(store, "g1", { ...alex, code: replaced.code }, NOW)).toMatchObject({
      outcome: "verified",
      child: { schoolSlug: "cghs" },
    });
  });

  it("a claimed code can be neither voided nor replaced", async () => {
    const { store, adminStore, codes } = memory();
    await claimChild(store, "g1", alex, NOW);
    expect(await voidClaimCode(adminStore, codes[0]!)).toEqual({ ok: false, reason: "not_unused" });
    expect(await replaceClaimCode(adminStore, codes[0]!)).toEqual({ ok: false, reason: "not_unused" });
    expect(codes).toHaveLength(2);
    expect(codes[0]?.status).toBe("claimed");
  });

  it("counts a batch as unused, claimed and void", () => {
    expect(batchCounts(["unused", "claimed", "unused", "void", "unused"])).toEqual({ unused: 3, claimed: 1, void: 1 });
  });
});

describe("Center Grove family codes: who manages which school", () => {
  const rows = [
    { id: "a", schoolSlug: "cghs" },
    { id: "b", schoolSlug: "cge" },
    { id: "c", schoolSlug: null },
  ];

  it("a school admin sees only their own school", () => {
    const scope = adminScope({ isAdmin: false, schools: ["cghs"] });
    expect(withinScope(scope, rows).map((r) => r.id)).toEqual(["a"]);
    expect(canManageSchool(scope, "cghs")).toBe(true);
    expect(canManageSchool(scope, "cge")).toBe(false);
    // A pending child with no school yet is for FanPact admins.
    expect(canManageSchool(scope, null)).toBe(false);
  });

  it("a FanPact admin sees every school", () => {
    const scope = adminScope({ isAdmin: true, schools: [] });
    expect(withinScope(scope, rows).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("anyone else sees nothing", () => {
    const scope = adminScope({ isAdmin: false, schools: [] });
    expect(scope).toBeNull();
    expect(withinScope(scope, rows)).toEqual([]);
    expect(canManageSchool(scope, "cghs")).toBe(false);
  });
});

describe("Center Grove: 'I don't have a code' still uses the private roster", () => {
  const ROSTER: RosterRow[] = [{ guardian_email: REAL, child_first_name: "Alex", child_last_name: "Testerson" }];
  const saved: Array<{ userId: string; status: string }> = [];
  const store: CGAddChildStore = {
    confirmedEmail: async (userId) => (userId === "g1" ? REAL : "other@example.com"),
    findOwnChild: async () => null,
    rosterOutcome: async (email, first, last) => matchRoster(ROSTER, email, first, last),
    insertChild: async (userId, _email, firstName, lastName, status) => {
      saved.push({ userId, status });
      return {
        id: `c${saved.length}`,
        firstName,
        lastName,
        status,
        schoolSlug: null,
        grade: null,
        activities: [],
        shareActivitySlug: "general",
        schoolConfirmedAt: null,
        searchConsent: false,
        supportCode: "SUP",
        payoutGuardian: true,
        codeSchoolSlug: null,
        ...CG_NO_SUMMER,
        verifiedVia: status === "verified" ? "roster" : null,
      };
    },
  };
  const name = { firstName: "Alex", lastName: "Testerson" };

  it("email and name match: verified, recorded as roster", async () => {
    expect((await checkChild(store, "g1", name)).outcome).toBe("match");
    expect(await confirmChild(store, "g1", name)).toMatchObject({
      outcome: "saved",
      child: { status: "verified", verifiedVia: "roster" },
    });
  });

  it("name only: pending; no match: nothing saved", async () => {
    expect(await checkChild(store, "g2", name)).toMatchObject({ outcome: "pending", child: { status: "pending" } });
    expect((await checkChild(store, "g2", { firstName: "Casey", lastName: "Nobody" })).outcome).toBe("none");
  });
});
