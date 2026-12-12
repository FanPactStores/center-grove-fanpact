import { describe, expect, it } from "vitest";
import {
  CG_INVITE_TTL_MS,
  CG_MAX_OTHER_GUARDIANS,
  acceptGuardianInvite,
  createGuardianInvite,
  guardianCan,
  guardianRole,
  handOverPayout,
  inviteLink,
  newInviteToken,
  parseInviteToken,
  previewInvite,
  type CGGuardianChild,
  type CGGuardianStore,
  type CGInvite,
} from "../lib/cg-guardians";

const NOW = Date.UTC(2027, 7, 20, 15);
const TOKEN = newInviteToken(Uint8Array.from({ length: 24 }, (_, i) => i * 11 + 3));

function memory(status = "verified") {
  const emails: Record<string, string | null> = { mom: "mom@example.com", dad: "dad@example.com", gran: "gran@example.com", new: null };
  const children: CGGuardianChild[] = [{ id: "alex", firstName: "Alex", lastName: "Testerson", status, payoutGuardianId: "mom" }];
  const links: Array<{ childId: string; userId: string }> = [];
  const invites: Array<CGInvite & { email: string }> = [];
  /** Accounts that have chosen who they support, and the child they chose (or another choice). */
  const designations: Record<string, string> = {};
  const store: CGGuardianStore = {
    confirmedEmail: async (userId) => emails[userId] ?? null,
    child: async (id) => children.find((c) => c.id === id) ?? null,
    otherGuardians: async (id) => links.filter((l) => l.childId === id).map((l) => l.userId),
    createInvite: async (invite) => void invites.push(invite),
    findInvite: async (token) => invites.find((i) => i.token === token) ?? null,
    addGuardian: async (childId, userId) => void links.push({ childId, userId }),
    markAccepted: async (token, userId) => {
      const invite = invites.find((i) => i.token === token);
      if (invite) invite.acceptedBy = userId;
    },
    designationChosen: async (userId) => userId in designations,
    designateChild: async (userId, childId) => void (designations[userId] = childId),
    swapPayout: async (childId, fromUserId, toUserId) => {
      const child = children.find((c) => c.id === childId);
      if (!child) throw new Error("no child");
      child.payoutGuardianId = toUserId;
      links.splice(links.findIndex((l) => l.childId === childId && l.userId === toUserId), 1);
      links.push({ childId, userId: fromUserId });
    },
  };
  const role = async (userId: string) => guardianRole(children[0] ?? null, await store.otherGuardians("alex"), userId);
  return { store, children, links, invites, role, designations };
}

async function invited() {
  const m = memory();
  await createGuardianInvite(m.store, "mom", { childId: "alex", email: "dad@example.com", token: TOKEN }, NOW);
  await acceptGuardianInvite(m.store, "dad", TOKEN, NOW + 1000);
  return m;
}

describe("Center Grove: second guardian invite", () => {
  it("the payout guardian makes a one-time link that lasts 14 days", async () => {
    const { store, invites } = memory();
    const result = await createGuardianInvite(store, "mom", { childId: "alex", email: " dad@example.com ", token: TOKEN }, NOW);
    expect(result).toEqual({ ok: true, token: TOKEN });
    expect(invites[0]).toMatchObject({ childId: "alex", invitedBy: "mom", email: "dad@example.com", expiresAt: NOW + CG_INVITE_TTL_MS });
    expect(inviteLink(TOKEN)).toBe(`https://centergrove-fanpact-hub.lovable.app/center-grove/guardian-invite/${TOKEN}`);
    expect(parseInviteToken(TOKEN.toLowerCase())).toBe(TOKEN);
    expect(parseInviteToken("nope")).toBeNull();
  });

  it("before accepting, the invited person sees only the first name and last initial", async () => {
    const { store } = memory();
    await createGuardianInvite(store, "mom", { childId: "alex", email: "", token: TOKEN }, NOW);
    expect(await previewInvite(store, "dad", TOKEN, NOW)).toEqual({ ok: true, childLabel: "Alex T.", firstName: "Alex", already: false });
  });

  it("the invited guardian, once signed in, joins the child and can see, designate and share", async () => {
    const { store, role } = memory();
    await createGuardianInvite(store, "mom", { childId: "alex", email: "", token: TOKEN }, NOW);
    expect(await acceptGuardianInvite(store, "dad", TOKEN, NOW + 1000)).toEqual({ ok: true, childId: "alex", already: false, designated: true });
    const dad = await role("dad");
    expect(dad).toBe("guardian");
    for (const action of ["view", "designate", "share"] as const) expect(guardianCan(dad, action)).toBe(true);
  });

  it("only the payout guardian can change consent and the school share", async () => {
    const { role } = await invited();
    const [mom, dad] = [await role("mom"), await role("dad")];
    for (const action of ["consent", "schoolShare", "invite", "handOverPayout"] as const) {
      expect(guardianCan(mom, action)).toBe(true);
      expect(guardianCan(dad, action)).toBe(false);
    }
    expect(guardianCan(await role("gran"), "view")).toBe(false);
  });

  it("an invite works once, and not after it expires", async () => {
    const m = await invited();
    expect(await acceptGuardianInvite(m.store, "gran", TOKEN, NOW + 2000)).toEqual({ ok: false, reason: "used" });
    // Opening it again as the guardian who joined is harmless.
    expect(await acceptGuardianInvite(m.store, "dad", TOKEN, NOW + 2000)).toEqual({ ok: true, childId: "alex", already: true, designated: false });

    const late = memory();
    await createGuardianInvite(late.store, "mom", { childId: "alex", email: "", token: TOKEN }, NOW);
    expect(await acceptGuardianInvite(late.store, "dad", TOKEN, NOW + CG_INVITE_TTL_MS)).toEqual({ ok: false, reason: "expired" });
    expect(late.links).toHaveLength(0);
  });

  it("needs a confirmed email, and an unknown link leads nowhere", async () => {
    const { store, links } = memory();
    await createGuardianInvite(store, "mom", { childId: "alex", email: "", token: TOKEN }, NOW);
    expect(await acceptGuardianInvite(store, "new", TOKEN, NOW)).toEqual({ ok: false, reason: "unconfirmed" });
    expect(await acceptGuardianInvite(store, "dad", "X".repeat(24), NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(links).toHaveLength(0);
  });

  it("only the payout guardian of a verified child can invite, up to the limit", async () => {
    const m = await invited();
    expect(await createGuardianInvite(m.store, "dad", { childId: "alex", email: "", token: TOKEN }, NOW)).toEqual({ ok: false, reason: "not_allowed" });
    expect(await createGuardianInvite(m.store, "gran", { childId: "alex", email: "", token: TOKEN }, NOW)).toEqual({ ok: false, reason: "not_allowed" });
    const pending = memory("pending");
    expect(await createGuardianInvite(pending.store, "mom", { childId: "alex", email: "", token: TOKEN }, NOW)).toEqual({ ok: false, reason: "not_verified" });
    while (m.links.length < CG_MAX_OTHER_GUARDIANS) m.links.push({ childId: "alex", userId: `extra-${m.links.length}` });
    expect(await createGuardianInvite(m.store, "mom", { childId: "alex", email: "", token: TOKEN }, NOW)).toEqual({ ok: false, reason: "full" });
  });
});

describe("Center Grove: payout guardian handover", () => {
  it("payouts go to one guardian: the one who linked the child", async () => {
    const { children, role } = await invited();
    expect(children[0]?.payoutGuardianId).toBe("mom");
    expect(await role("mom")).toBe("payout");
    expect(await role("dad")).toBe("guardian");
  });

  it("the payout guardian hands the role to the other guardian, and there is still exactly one", async () => {
    const { store, children, role } = await invited();
    expect(await handOverPayout(store, "mom", "alex", "dad")).toEqual({ ok: true });
    expect(children[0]?.payoutGuardianId).toBe("dad");
    expect(await role("dad")).toBe("payout");
    expect(await role("mom")).toBe("guardian");
    expect(guardianCan(await role("mom"), "consent")).toBe(false);
    expect(guardianCan(await role("mom"), "share")).toBe(true);
  });

  it("nobody else can move the payout role, and only to a guardian of that child", async () => {
    const { store, children } = await invited();
    expect(await handOverPayout(store, "dad", "alex", "dad")).toEqual({ ok: false, reason: "not_payout" });
    expect(await handOverPayout(store, "gran", "alex", "gran")).toEqual({ ok: false, reason: "not_payout" });
    expect(await handOverPayout(store, "mom", "alex", "gran")).toEqual({ ok: false, reason: "not_guardian" });
    expect(await handOverPayout(store, "mom", "alex", "mom")).toEqual({ ok: false, reason: "not_guardian" });
    expect(children[0]?.payoutGuardianId).toBe("mom");
  });
});

describe("Center Grove: an invited guardian's designation", () => {
  it("a guardian who has not chosen yet gets the invited child, marked as chosen", async () => {
    const m = memory();
    await createGuardianInvite(m.store, "mom", { childId: "alex", email: "dad@example.com", token: TOKEN }, NOW);
    const result = await acceptGuardianInvite(m.store, "dad", TOKEN, NOW + 1000);
    expect(result).toEqual({ ok: true, childId: "alex", already: false, designated: true });
    expect(m.designations["dad"]).toBe("alex");
    expect(await m.store.designationChosen("dad")).toBe(true);
  });

  it("an earlier choice is never replaced by an invite", async () => {
    const m = memory();
    m.designations["dad"] = "cghs-band";
    await createGuardianInvite(m.store, "mom", { childId: "alex", email: "dad@example.com", token: TOKEN }, NOW);
    const result = await acceptGuardianInvite(m.store, "dad", TOKEN, NOW + 1000);
    expect(result).toEqual({ ok: true, childId: "alex", already: false, designated: false });
    expect(m.designations["dad"]).toBe("cghs-band");
  });

  it("opening the link again, or a refused invite, designates nothing", async () => {
    const m = await invited();
    delete m.designations["dad"];
    expect(await acceptGuardianInvite(m.store, "dad", TOKEN, NOW + 2000)).toEqual({ ok: true, childId: "alex", already: true, designated: false });
    expect(await acceptGuardianInvite(m.store, "gran", TOKEN, NOW + 2000)).toEqual({ ok: false, reason: "used" });
    expect(m.designations).toEqual({});
  });
});
