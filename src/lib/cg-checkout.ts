/**
 * Center Grove: sign in to buy, and choose once.
 *
 * Browsing and carts are open to everyone; checking out (everyday and Pantry
 * Drive) needs a signed-in account that has chosen who it supports. Pure
 * rules, shared by the screens, the server and the tests.
 */
import type { CGDesignationDTO } from "./cg-account-shared";
import { sameCGChoice } from "./cg-designation";

export const CG_CHECKOUT_SIGN_IN_MESSAGE =
  "Sign in or create a free account to check out - it's how your purchase supports the student or program you choose.";
export const CG_SIGNED_OUT_BAR_LABEL = "Sign in to choose who you support";
export const CG_CHOOSE_FIRST_MESSAGE = "Choose who you're supporting before you check out.";

/** The cart a shopper comes back to after signing in or choosing. */
export type CGCheckoutCart = "cart" | "drive-cart";
export const CG_CART_PATH: Record<CGCheckoutCart, "/center-grove/cart" | "/center-grove/pantry-drive/cart"> = {
  cart: "/center-grove/cart",
  "drive-cart": "/center-grove/pantry-drive/cart",
};

/** A cart name from a link, this browser or the account, or null when it is not one. */
export function parseCheckoutCart(value: unknown): CGCheckoutCart | null {
  return value === "cart" || value === "drive-cart" ? value : null;
}

export type CGCheckoutStep =
  /** Sign in or create an account, then come back to this cart. */
  | { step: "sign-in"; next: CGCheckoutCart }
  /** Signed in but never chose: "Who are you supporting?", then back to this cart. */
  | { step: "choose"; next: CGCheckoutCart }
  /** The account is still being read: nothing may start yet. */
  | { step: "wait" }
  | { step: "checkout" };

/** What pressing a checkout button does. `chosen` is undefined while the account is unknown. */
export function checkoutGate(input: { signedIn: boolean; chosen: boolean | undefined; cart: CGCheckoutCart }): CGCheckoutStep {
  if (!input.signedIn) return { step: "sign-in", next: input.cart };
  if (input.chosen === undefined) return { step: "wait" };
  return input.chosen ? { step: "checkout" } : { step: "choose", next: input.cart };
}

export type CGAfterSignIn =
  | { to: "invite"; token: string }
  | { to: "claim"; code: string }
  | { to: "choose"; next: CGCheckoutCart | "pantry-drive" | null }
  | { to: CGCheckoutCart }
  | { to: "pantry-drive" }
  | { to: "account" };

/**
 * Where a family lands after signing in. A guardian invite or family code
 * comes first (each sets the choice itself). An account that has not chosen is
 * sent to "Who are you supporting?" - unless this browser holds a pick, which
 * is saved to the account instead. Once chosen, never prompted again.
 */
export function afterSignIn(input: {
  chosen: boolean;
  /** This browser holds a pick made while signed out. */
  browserPick: boolean;
  invite?: string | null;
  claim?: string | null;
  next?: CGCheckoutCart | "pantry-drive" | null;
}): CGAfterSignIn {
  if (input.invite) return { to: "invite", token: input.invite };
  if (input.claim) return { to: "claim", code: input.claim };
  const next = input.next ?? null;
  if (!input.chosen && !input.browserPick) return { to: "choose", next };
  return next ? { to: next } : { to: "account" };
}

/**
 * A child was just linked to the account (family code or roster match).
 * - The account never chose: the child becomes the designation.
 * - It already chose someone else: ask once, "Support [first name] instead of [current choice]?".
 * - It already supports this child, or the child can't earn yet: nothing.
 */
export function childLinkedChoice(input: {
  chosen: boolean;
  current: CGDesignationDTO | null;
  childId: string;
  canEarn: boolean;
}): "set" | "ask" | "none" {
  if (!input.canEarn) return "none";
  if (!input.chosen) return "set";
  return sameCGChoice(input.current, { type: "child", targetId: input.childId }) ? "none" : "ask";
}

export function supportInsteadQuestion(firstName: string, currentChoice: string): string {
  return `Support ${firstName} instead of ${currentChoice}?`;
}
