import { CG_NO_SUMMER } from "../lib/cg-summer";
import { describe, expect, it, vi } from "vitest";
import {
  matchRoster,
  normalizeName,
  tidyName,
  type CGChildDTO,
  type RosterRow,
} from "../lib/cg-account-shared";
import { checkChild, confirmChild, type CGAddChildStore } from "../lib/cg-add-child";

const G1 = "mikemcmillan2182+guardian1@gmail.com";
const G2 = "mikemcmillan2182+guardian2@gmail.com";
const ROSTER: RosterRow[] = [
  { guardian_email: G1, child_first_name: "Alex", child_last_name: "Testerson" },
  { guardian_email: G1, child_first_name: "Jordan", child_last_name: "Testerson" },
  { guardian_email: G2, child_first_name: "Riley", child_last_name: "Sample" },
];

type SavedChild = CGChildDTO & { guardianUserId: string };

/** An in-memory stand-in for the database, with the same one-row-per-guardian-and-name rule. */
function memoryStore(emails: Record<string, string | null>) {
  const saved: SavedChild[] = [];
  const find = (userId: string, firstName: string, lastName: string) =>
    saved.find(
      (c) =>
        c.guardianUserId === userId &&
        normalizeName(c.firstName) === normalizeName(firstName) &&
        normalizeName(c.lastName) === normalizeName(lastName),
    ) ?? null;
  const store: CGAddChildStore = {
    confirmedEmail: async (userId) => emails[userId] ?? null,
    findOwnChild: async (userId, firstName, lastName) => find(userId, firstName, lastName),
    rosterOutcome: async (email, firstName, lastName) => matchRoster(ROSTER, email, firstName, lastName),
    insertChild: async (userId, _email, firstName, lastName, status) => {
      if (find(userId, firstName, lastName)) throw new Error("duplicate child");
      const child: SavedChild = {
        id: `child-${saved.length + 1}`,
        guardianUserId: userId,
        firstName: tidyName(firstName),
        lastName: tidyName(lastName),
        status,
        schoolSlug: null,
        grade: null,
        activities: [],
        shareActivitySlug: "general",
        schoolConfirmedAt: null,
        searchConsent: false,
        supportCode: `CODE${saved.length + 1}`,
        payoutGuardian: true,
        codeSchoolSlug: null,
        ...CG_NO_SUMMER,
        verifiedVia: status === "verified" ? "roster" : null,
      };
      saved.push(child);
      return child;
    },
  };
  return { store, saved };
}

/** What the page does: look the child up, then say "Yes" when a match is found. */
async function addChild(store: CGAddChildStore, userId: string, firstName: string, lastName: string) {
  const name = { firstName, lastName };
  const checked = await checkChild(store, userId, name);
  return checked.outcome === "match" ? confirmChild(store, userId, name) : checked;
}

describe("Center Grove: adding children to an account", () => {
  it("adds two siblings one after another, both verified", async () => {
    const { store, saved } = memoryStore({ g1: G1 });

    const alex = await addChild(store, "g1", "Alex", "Testerson");
    const jordan = await addChild(store, "g1", "Jordan", "Testerson");

    expect(alex).toMatchObject({ outcome: "saved", child: { firstName: "Alex", status: "verified" } });
    expect(jordan).toMatchObject({ outcome: "saved", child: { firstName: "Jordan", status: "verified" } });
    expect(saved.map((c) => [c.firstName, c.lastName, c.status, c.guardianUserId])).toEqual([
      ["Alex", "Testerson", "verified", "g1"],
      ["Jordan", "Testerson", "verified", "g1"],
    ]);
  });

  it("does not save the same child twice", async () => {
    const { store, saved } = memoryStore({ g1: G1 });
    await addChild(store, "g1", "Alex", "Testerson");
    const again = await addChild(store, "g1", "  alex ", "TESTERSON");
    expect(again.outcome).toBe("exists");
    expect(saved).toHaveLength(1);
  });

  it("applies the same match rules to each child added after the first", async () => {
    const { store, saved } = memoryStore({ g1: G1 });
    await addChild(store, "g1", "Alex", "Testerson");
    expect(await addChild(store, "g1", "Riley", "Sample")).toMatchObject({
      outcome: "pending",
      child: { status: "pending" },
    });
    expect((await addChild(store, "g1", "Casey", "Nobody")).outcome).toBe("none");
    expect(saved.map((c) => c.status)).toEqual(["verified", "pending"]);
  });

  it("names the step that failed, and lets the guardian try again", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, saved } = memoryStore({ g1: G1 });
    await addChild(store, "g1", "Alex", "Testerson");

    const noSave: CGAddChildStore = { ...store, insertChild: () => Promise.reject(new Error("db down")) };
    expect(await addChild(noSave, "g1", "Jordan", "Testerson")).toMatchObject({
      outcome: "error",
      step: "insertChild",
    });
    // A failed account lookup must not be reported as an unconfirmed email.
    const noAccount: CGAddChildStore = {
      ...store,
      confirmedEmail: () => Promise.reject(new Error("auth down")),
    };
    expect(await addChild(noAccount, "g1", "Jordan", "Testerson")).toMatchObject({
      outcome: "error",
      step: "account check",
    });
    expect(await addChild(store, "g1", "Jordan", "Testerson")).toMatchObject({
      outcome: "saved",
      child: { status: "verified" },
    });
    expect(saved).toHaveLength(2);
    quiet.mockRestore();
  });
});
