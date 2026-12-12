/**
 * Center Grove: what a shopper sees after choosing who to support.
 *
 * The first choice, and every Designate button on a school, activity or league
 * page, gets the thank-you panel; any other later change gets a small "Now
 * supporting ... - Start shopping - Undo" notice. Pure rules, shared by the
 * screens and tests.
 */
import { getCGSchool } from "../data/center-grove-schools";
import { CGEF_NAME, type CGDesignationDTO } from "./cg-account-shared";
import {
  designateCG,
  isCGChildDesignation,
  isCGStudentDesignation,
  cgChoiceFromDesignation,
  sameCGChoice,
  type CGDesignateResult,
} from "./cg-designation";
import { CG_STUDENT_ONLY_SLUG, schoolShareLabel } from "./cg-schools";
import type { Designation } from "./designation";

/** How long the "Now supporting ..." notice stays up when nobody points at or focuses it. */
export const CG_THANKS_NOTICE_MS = 10000;
export const START_SHOPPING_LABEL = "Start shopping";
/** How long the green bar stays highlighted afterwards. */
export const CG_THANKS_FLASH_MS = 2500;
export const CG_SHOP_PATH = "/center-grove/shop";
export const CG_DRIVE_PATH = "/center-grove/pantry-drive";

export type CGThanksEvent =
  | { kind: "panel"; designation: Designation; returnTo?: string }
  | { kind: "notice"; designation: Designation; previous: Designation }
  /** A plain message with nothing to undo (for example a league choice replaced while leagues are off). */
  | { kind: "info"; text: string };

/** Someone the shopper may be supporting, with only what this shopper is allowed to see. */
export type CGThanksPerson = {
  id: string;
  firstName: string;
  /** Where the 20% goes, in words this shopper may see. */
  shareName: string;
  /** The family's own verified child: "Share with family" is offered. */
  canShare: boolean;
};

export type CGThanksDesignee =
  | { kind: "group"; name: string }
  | { kind: "student"; name: string; firstName: string; shareName: string; shareChildId: string | null };

/** Where an own child's 20% goes: "CGHS · Band", "CGHS General Fund" or the foundation. */
export function cgChildShareName(child: { schoolSlug: string | null; shareActivitySlug: string }): string {
  const school = child.schoolSlug ? getCGSchool(child.schoolSlug) : undefined;
  if (!school || child.shareActivitySlug === CG_STUDENT_ONLY_SLUG) return CGEF_NAME;
  const activity = school.activities.find((a) => a.slug === child.shareActivitySlug) ?? null;
  return schoolShareLabel({ slug: school.slug, shortName: school.shortName }, activity);
}

/** Who the panel thanks the shopper for supporting. A student never gets a pronoun, only the first name. */
export function cgThanksDesignee(designation: Designation, people: CGThanksPerson[] = []): CGThanksDesignee {
  if (!isCGChildDesignation(designation) && !isCGStudentDesignation(designation)) {
    return { kind: "group", name: designation.name };
  }
  const id = cgChoiceFromDesignation(designation)?.targetId ?? null;
  const person = people.find((p) => p.id === id);
  const firstName = person?.firstName ?? designation.name.split(" ")[0] ?? designation.name;
  return {
    kind: "student",
    name: designation.name,
    firstName,
    shareName: person?.shareName ?? `${firstName}'s school`,
    shareChildId: person?.canShare && isCGChildDesignation(designation) ? person.id : null,
  };
}

export function thanksHeadline(designee: CGThanksDesignee): string {
  // "Alex T." already ends the sentence.
  return `Thank you! You're now supporting ${designee.name}${designee.name.endsWith(".") ? "" : "."}`;
}

export function thanksMeaning(designee: CGThanksDesignee): string {
  if (designee.kind === "student") {
    const { firstName, shareName } = designee;
    return `60% of FanPact's net earnings on everything you buy supports ${firstName}: 80% to ${firstName}, 20% to ${shareName}.`;
  }
  return `60% of FanPact's net earnings on everything you buy goes to ${designee.name}.`;
}

export function startShoppingLabel(designee: CGThanksDesignee): string {
  return `Start shopping for ${designee.name}`;
}

export function changeNoticeText(designation: Designation): string {
  return `Now supporting ${designation.name}`;
}

/** The bar at the bottom of a school, activity or league page. */
export function supportingBarText(designation: Designation): string {
  return `Supporting ${designation.name}`;
}

/** Is `designation` the one the shopper supports now? Matched by what it points at, never by its name. */
export function isCGDesignee(current: Designation, designation: Designation): boolean {
  const mine = cgChoiceFromDesignation(designation);
  return mine ? sameCGChoice(cgChoiceFromDesignation(current), mine) : current.code === designation.code;
}

/**
 * The bottom bar shows once the shopper has made a choice and that choice is
 * one of the designees offered on this page.
 */
export function supportingOnPage(input: { current: Designation; chosen: boolean; page: Designation[] }): boolean {
  return input.chosen && input.page.some((d) => isCGDesignee(input.current, d));
}

export type CGThanksAction = "shop" | "drive" | "list" | "share";
export const CG_THANKS_ACTION_LABEL: Record<Exclude<CGThanksAction, "shop">, string> = {
  drive: "Build my Pantry Drive list",
  list: "Build my shopping list",
  share: "Share with family",
};

/**
 * The panel's buttons, in order. Building a list is always offered here (it
 * replaces the old pop-up): the Pantry Drive list while the drive is open,
 * the everyday shopping list otherwise.
 */
export function thanksActions(input: { driveOpen: boolean; designee: CGThanksDesignee }): CGThanksAction[] {
  const actions: CGThanksAction[] = ["shop", input.driveOpen ? "drive" : "list"];
  if (input.designee.kind === "student" && input.designee.shareChildId) actions.push("share");
  return actions;
}

const SHOPPING_PATHS = [
  /^\/center-grove\/product\/[^/]+$/,
  /^\/center-grove\/shop(\/[^/]+)?$/,
  /^\/center-grove\/cart$/,
  /^\/center-grove\/my-list$/,
  /^\/center-grove\/pantry-drive(\/(review|cart))?$/,
];

const pathOf = (href: string) => (href.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";

/** A product, shop, cart or checklist page of the Center Grove storefront. */
export function isShoppingPath(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  const path = pathOf(href);
  return SHOPPING_PATHS.some((p) => p.test(path));
}

/**
 * Where "Start shopping" goes: the shopping page the visitor is on stays put,
 * otherwise the shopping page they came from, otherwise the shop.
 */
export function startShoppingTarget(input: {
  current: string;
  /** The last shopping page visited in this browser tab, if any. */
  lastShopping: string | null;
  /** Set by a flow that knows where the visitor was headed (the end of registration). */
  returnTo?: string | null;
}): { stay: true } | { stay: false; href: string } {
  if (isShoppingPath(input.current)) return { stay: true };
  if (input.returnTo && isShoppingPath(input.returnTo)) return { stay: false, href: input.returnTo };
  if (input.lastShopping && isShoppingPath(input.lastShopping)) return { stay: false, href: input.lastShopping };
  return { stay: false, href: CG_SHOP_PATH };
}

/**
 * Is this the first time a designation is saved? Signed in: the account has
 * never chosen (unknown account data never counts as first). Signed out: this
 * browser has never chosen.
 */
export function isFirstChoice(input: {
  signedIn: boolean;
  /** The account's saved choice; null when it never chose, undefined while unknown. */
  account: CGDesignationDTO | null | undefined;
  /** The browser holds a choice of its own, or made one before. */
  browserChose: boolean;
}): boolean {
  return input.signedIn ? input.account === null : !input.browserChose;
}

export type CGThanksKind = "panel" | "notice" | "none";

export function thanksKind(input: { first: boolean; changed: boolean; celebrate?: boolean; quiet?: boolean }): CGThanksKind {
  if (input.quiet) return "none";
  if (input.first || input.celebrate) return "panel";
  return input.changed ? "notice" : "none";
}

export type CGThanksOptions = {
  /** The end of registration, and Designate on a school, activity or league page: always the panel. */
  celebrate?: boolean;
  /** Undo: restore without another notice. */
  quiet?: boolean;
  returnTo?: string;
};

export type CGThanksDeps = Parameters<typeof designateCG>[1] & {
  /** What the shopper supported until now. */
  previous: Designation;
  first: boolean;
  announce: (event: CGThanksEvent) => void;
  /** Remembers that this browser has made its first choice. */
  markChosen: () => void;
};

/** One Designate click, followed by the panel (first choice) or the notice (later change). */
export async function designateWithThanks(
  next: Designation,
  options: CGThanksOptions,
  deps: CGThanksDeps,
): Promise<CGDesignateResult> {
  const result = await designateCG(next, deps);
  if (!result.ok) return result;
  deps.markChosen();
  const kind = thanksKind({
    first: deps.first,
    changed: deps.previous.code !== next.code,
    ...(options.celebrate ? { celebrate: true } : {}),
    ...(options.quiet ? { quiet: true } : {}),
  });
  if (kind === "panel") {
    deps.announce({ kind: "panel", designation: next, ...(options.returnTo ? { returnTo: options.returnTo } : {}) });
  } else if (kind === "notice") {
    deps.announce({ kind: "notice", designation: next, previous: deps.previous });
  }
  return result;
}

/** Undo on the notice: the previous choice comes back, with no further notice. */
export function undoDesignation(
  event: Extract<CGThanksEvent, { kind: "notice" }>,
  deps: Omit<CGThanksDeps, "previous" | "first">,
): Promise<CGDesignateResult> {
  return designateWithThanks(event.previous, { quiet: true }, { ...deps, previous: event.designation, first: false });
}
