import { describe, expect, it } from "vitest";
import { CGEF_NAME, type CGDesignationDTO } from "../lib/cg-account-shared";
import { getCGSchool } from "../data/center-grove-schools";
import {
  CG_CGEF_DESIGNATION,
  CG_GENERAL_DESIGNATION,
  cgActivityDesignation,
  cgChildDesignation,
  cgSchoolDesignation,
  cgStudentDesignation,
} from "../lib/cg-designation";
import {
  CG_SHOP_PATH,
  CG_THANKS_NOTICE_MS,
  supportingBarText,
  supportingOnPage,
  cgChildShareName,
  cgThanksDesignee,
  changeNoticeText,
  designateWithThanks,
  isFirstChoice,
  isShoppingPath,
  startShoppingLabel,
  startShoppingTarget,
  thanksActions,
  thanksHeadline,
  thanksMeaning,
  undoDesignation,
  type CGThanksEvent,
} from "../lib/cg-thanks";
import type { Designation } from "../lib/designation";

const cghs = getCGSchool("cghs")!;
const band = cghs.activities.find((a) => a.slug !== "general")!;
const school = cgSchoolDesignation(cghs);
const activity = cgActivityDesignation(cghs, band);
const ALEX_ID = "11111111-1111-4111-8111-111111111111";
const alex = cgChildDesignation({ id: ALEX_ID, firstName: "Alex" });

/** Stand-ins for the account row, the browser and whatever the screen is told to show. */
function world(start: { signedIn: boolean; account?: CGDesignationDTO | null; browser?: Designation | null; chosen?: boolean }) {
  const state = {
    account: start.account ?? null,
    browser: start.browser ?? null,
    chosen: start.chosen ?? false,
    shown: [] as CGThanksEvent[],
  };
  const deps = () => ({
    signedIn: start.signedIn,
    saveAccount: async (choice: CGDesignationDTO) => {
      state.account = choice;
      return { ok: true };
    },
    setBrowser: (d: Designation) => {
      state.browser = d.kind === "general" ? null : d;
    },
    announce: (event: CGThanksEvent) => {
      state.shown.push(event);
    },
    markChosen: () => {
      state.chosen = true;
    },
  });
  const designate = (next: Designation, options = {}) =>
    designateWithThanks(next, options, {
      ...deps(),
      previous: state.browser ?? CG_GENERAL_DESIGNATION,
      first: isFirstChoice({ signedIn: start.signedIn, account: state.account, browserChose: state.browser !== null || state.chosen }),
    });
  return { state, deps, designate };
}

describe("thank-you after choosing who to support", () => {
  it("shows the panel for a signed-out visitor's first choice in this browser", async () => {
    const { state, designate } = world({ signedIn: false });
    await designate(school);
    expect(state.shown).toEqual([{ kind: "panel", designation: school }]);
    expect(state.browser).toEqual(school);
    expect(state.chosen).toBe(true);
  });

  it("shows the panel for the first save to an account", async () => {
    const { state, designate } = world({ signedIn: true, account: null });
    await designate(school);
    expect(state.shown.map((e) => e.kind)).toEqual(["panel"]);
    expect(state.account).toEqual({ type: "program", targetId: "cghs" });
  });

  it("shows only the notice for every later change, signed in or out", async () => {
    for (const signedIn of [true, false]) {
      const { state, designate } = world({ signedIn });
      await designate(school);
      await designate(activity);
      await designate(CG_CGEF_DESIGNATION);
      expect(state.shown.map((e) => e.kind)).toEqual(["panel", "notice", "notice"]);
      expect(state.shown[1]).toEqual({ kind: "notice", designation: activity, previous: school });
    }
  });

  it("stays a later change after going back to no designation in the same browser", async () => {
    const { state, designate } = world({ signedIn: false });
    await designate(school);
    await designate(CG_GENERAL_DESIGNATION);
    await designate(activity);
    expect(state.shown.map((e) => e.kind)).toEqual(["panel", "notice", "notice"]);
  });

  it("shows nothing when the same choice is saved again", async () => {
    const { state, designate } = world({ signedIn: true, account: { type: "program", targetId: "cghs" }, browser: school });
    await designate(school);
    expect(state.shown).toEqual([]);
  });

  it("never counts an account whose data is unknown as a first choice", () => {
    expect(isFirstChoice({ signedIn: true, account: undefined, browserChose: false })).toBe(false);
    expect(isFirstChoice({ signedIn: true, account: null, browserChose: true })).toBe(true);
    expect(isFirstChoice({ signedIn: false, account: null, browserChose: true })).toBe(false);
  });

  it("shows nothing when the save fails", async () => {
    const { state, deps } = world({ signedIn: true });
    const result = await designateWithThanks(school, {}, {
      ...deps(),
      saveAccount: async () => ({ ok: false }),
      previous: CG_GENERAL_DESIGNATION,
      first: true,
    });
    expect(result.ok).toBe(false);
    expect(state.shown).toEqual([]);
    expect(state.browser).toBeNull();
  });

  it("ends registration with the panel, even when the account already held a choice", async () => {
    const { state, designate } = world({ signedIn: true, account: { type: "program", targetId: "cghs" }, browser: school });
    await designate(school, { celebrate: true, returnTo: "/center-grove/pantry-drive?adults=2&children=1" });
    expect(state.shown).toEqual([
      { kind: "panel", designation: school, returnTo: "/center-grove/pantry-drive?adults=2&children=1" },
    ]);
  });

  it("ends registration with the panel when the first child added becomes the designation", async () => {
    const { state, designate } = world({ signedIn: true, account: null });
    await designate(alex, { celebrate: true });
    expect(state.shown.map((e) => e.kind)).toEqual(["panel"]);
    expect(state.account).toEqual({ type: "child", targetId: ALEX_ID });
  });
});

describe("Designate on a school, activity or league page", () => {
  it("shows the full panel the first time and again on a change", async () => {
    const { state, designate } = world({ signedIn: false });
    await designate(activity, { celebrate: true });
    await designate(school, { celebrate: true });
    await designate(activity, { celebrate: true });
    expect(state.shown.map((e) => e.kind)).toEqual(["panel", "panel", "panel"]);
    expect(state.shown.map((e) => (e.kind === "info" ? null : e.designation.code))).toEqual([activity.code, school.code, activity.code]);
  });

  it("shows the panel again when the page's designee is already the choice", async () => {
    const { state, designate } = world({ signedIn: true, account: { type: "program", targetId: "cghs" }, browser: school });
    await designate(school, { celebrate: true });
    expect(state.shown.map((e) => e.kind)).toEqual(["panel"]);
  });

  it("keeps the small notice for changes made elsewhere", async () => {
    const { state, designate } = world({ signedIn: true, account: { type: "program", targetId: "cghs" }, browser: school });
    await designate(activity);
    expect(state.shown.map((e) => e.kind)).toEqual(["notice"]);
    expect(CG_THANKS_NOTICE_MS).toBe(10000);
  });
});

describe("the bottom bar on school, activity and league pages", () => {
  it("shows once the current designee is one offered on the page", () => {
    expect(supportingOnPage({ current: activity, chosen: true, page: [school, activity] })).toBe(true);
    expect(supportingBarText(activity)).toBe(`Supporting ${activity.name}`);
  });

  it("matches the designee by what it points at, not by a saved name", () => {
    expect(supportingOnPage({ current: { ...activity, name: "Old name" }, chosen: true, page: [activity] })).toBe(true);
  });

  it("stays away when the designee is elsewhere or nothing was chosen", () => {
    expect(supportingOnPage({ current: activity, chosen: true, page: [school] })).toBe(false);
    expect(supportingOnPage({ current: CG_GENERAL_DESIGNATION, chosen: false, page: [CG_GENERAL_DESIGNATION] })).toBe(false);
  });
});

describe("Start shopping", () => {
  it("goes to the shop when this tab has no earlier shopping page", () => {
    expect(startShoppingTarget({ current: "/center-grove/schools/cghs", lastShopping: null })).toEqual({
      stay: false,
      href: "/center-grove/shop",
    });
  });
});

describe("Undo on the notice", () => {
  it("restores the previous choice in the account and the browser, without another notice", async () => {
    const { state, deps, designate } = world({ signedIn: true, account: { type: "program", targetId: "cghs" }, browser: school });
    await designate(activity);
    const notice = state.shown[0];
    if (notice?.kind !== "notice") throw new Error("expected the notice");
    expect(state.account?.type).toBe("team");
    await undoDesignation(notice, deps());
    expect(state.account).toEqual({ type: "program", targetId: "cghs" });
    expect(state.browser).toEqual(school);
    expect(state.shown).toHaveLength(1);
  });

  it("restores 'no designation' for a signed-out visitor", async () => {
    const { state, deps, designate } = world({ signedIn: false, chosen: true });
    await designate(school);
    const notice = state.shown[0];
    if (notice?.kind !== "notice") throw new Error("expected the notice");
    await undoDesignation(notice, deps());
    expect(state.browser).toBeNull();
    expect(state.shown).toHaveLength(1);
  });

  it("undoes the sign-in answer back to the other choice", async () => {
    const { state, deps } = world({ signedIn: true, account: { type: "program", targetId: "cghs" }, browser: school });
    // "Keep [account choice]" was answered; the browser's earlier pick was the activity.
    await undoDesignation({ kind: "notice", designation: school, previous: activity }, deps());
    expect(state.account?.type).toBe("team");
    expect(state.browser).toEqual(activity);
  });
});

describe("thank-you wording", () => {
  it("thanks for a school, activity, league or the foundation", () => {
    const designee = cgThanksDesignee(school);
    expect(thanksHeadline(designee)).toBe("Thank you! You're now supporting CGHS General Fund.");
    expect(thanksMeaning(designee)).toBe("60% of FanPact's net earnings on everything you buy goes to CGHS General Fund.");
    expect(startShoppingLabel(designee)).toBe("Start shopping for CGHS General Fund");
    expect(thanksMeaning(cgThanksDesignee(CG_CGEF_DESIGNATION))).toBe(
      `60% of FanPact's net earnings on everything you buy goes to ${CGEF_NAME}.`,
    );
    expect(changeNoticeText(activity)).toBe(`Now supporting ${activity.name}`);
  });

  it("names a family's own child by first name with the child's school share, never a pronoun", () => {
    const shareName = cgChildShareName({ schoolSlug: "cghs", shareActivitySlug: band.slug });
    expect(shareName).toBe(`CGHS · ${band.name}`);
    const designee = cgThanksDesignee(alex, [{ id: ALEX_ID, firstName: "Alex", shareName, canShare: true }]);
    expect(thanksHeadline(designee)).toBe("Thank you! You're now supporting Alex.");
    expect(thanksMeaning(designee)).toBe(
      `60% of FanPact's net earnings on everything you buy supports Alex: 80% to Alex, 20% to CGHS · ${band.name}.`,
    );
    expect(thanksMeaning(designee)).not.toMatch(/\b(him|her|them|his|their|he|she|they)\b/i);
  });

  it("uses the General Fund or the foundation for a child's school share", () => {
    expect(cgChildShareName({ schoolSlug: "cghs", shareActivitySlug: "general" })).toBe("CGHS General Fund");
    expect(cgChildShareName({ schoolSlug: "cghs", shareActivitySlug: "cgef" })).toBe(CGEF_NAME);
    expect(cgChildShareName({ schoolSlug: null, shareActivitySlug: "general" })).toBe(CGEF_NAME);
  });

  it("tells a supporter only 'Alex T.' and 'Alex's school'", () => {
    const student = cgStudentDesignation({ id: ALEX_ID, label: "Alex T.", firstName: "Alex" }, "AX7K2P");
    const designee = cgThanksDesignee(student);
    expect(thanksHeadline(designee)).toBe("Thank you! You're now supporting Alex T.");
    expect(thanksMeaning(designee)).toBe(
      "60% of FanPact's net earnings on everything you buy supports Alex: 80% to Alex, 20% to Alex's school.",
    );
    expect(thanksActions({ driveOpen: false, designee })).not.toContain("share");
  });
});

describe("panel buttons", () => {
  const group = cgThanksDesignee(school);
  const own = cgThanksDesignee(alex, [{ id: ALEX_ID, firstName: "Alex", shareName: "CGHS General Fund", canShare: true }]);
  const pendingChild = cgThanksDesignee(alex, [{ id: ALEX_ID, firstName: "Alex", shareName: "CGHS General Fund", canShare: false }]);

  it("offers the Pantry Drive list only while the drive is open, the shopping list otherwise", () => {
    expect(thanksActions({ driveOpen: true, designee: group })).toEqual(["shop", "drive"]);
    expect(thanksActions({ driveOpen: false, designee: group })).toEqual(["shop", "list"]);
  });

  it("offers Share with family only for the family's own verified child", () => {
    expect(thanksActions({ driveOpen: true, designee: own })).toEqual(["shop", "drive", "share"]);
    expect(thanksActions({ driveOpen: false, designee: pendingChild })).toEqual(["shop", "list"]);
  });
});

describe("Start shopping returns to the page the visitor came from", () => {
  it("stays on a product, cart or checklist page", () => {
    for (const current of [
      "/center-grove/product/tide-pods-original-81ct",
      "/center-grove/cart",
      "/center-grove/pantry-drive?step=2",
      "/center-grove/pantry-drive/review",
      "/center-grove/shop/home-living",
    ]) {
      expect(startShoppingTarget({ current, lastShopping: "/center-grove/cart" })).toEqual({ stay: true });
    }
  });

  it("goes back to the last shopping page from a school page", () => {
    expect(
      startShoppingTarget({ current: "/center-grove/schools/cghs", lastShopping: "/center-grove/product/tide-pods-original-81ct" }),
    ).toEqual({ stay: false, href: "/center-grove/product/tide-pods-original-81ct" });
  });

  it("goes to the shop when there was no page to return to", () => {
    expect(startShoppingTarget({ current: "/center-grove/schools/cghs", lastShopping: null })).toEqual({ stay: false, href: CG_SHOP_PATH });
    expect(startShoppingTarget({ current: "/center-grove/welcome", lastShopping: "/center-grove/account" })).toEqual({
      stay: false,
      href: CG_SHOP_PATH,
    });
  });

  it("prefers where registration was headed", () => {
    expect(
      startShoppingTarget({
        current: "/center-grove/welcome",
        lastShopping: "/center-grove/cart",
        returnTo: "/center-grove/pantry-drive?adults=2&children=1",
      }),
    ).toEqual({ stay: false, href: "/center-grove/pantry-drive?adults=2&children=1" });
  });

  it("never leaves the Center Grove shopping pages", () => {
    expect(isShoppingPath("https://example.com/center-grove/cart")).toBe(false);
    expect(isShoppingPath("//example.com/center-grove/cart")).toBe(false);
    expect(isShoppingPath("/butler/cart")).toBe(false);
    expect(isShoppingPath("/center-grove/account")).toBe(false);
    expect(startShoppingTarget({ current: "/center-grove", lastShopping: "//evil.example/center-grove/cart" })).toEqual({
      stay: false,
      href: CG_SHOP_PATH,
    });
  });
});
