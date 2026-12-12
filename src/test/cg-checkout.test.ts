import { describe, expect, it } from "vitest";
import {
  CG_CART_PATH,
  CG_CHECKOUT_SIGN_IN_MESSAGE,
  CG_SIGNED_OUT_BAR_LABEL,
  afterSignIn,
  checkoutGate,
  childLinkedChoice,
  parseCheckoutCart,
  supportInsteadQuestion,
} from "../lib/cg-checkout";

describe("Center Grove: sign in to buy", () => {
  it("a signed-out visitor who presses checkout is sent to sign in, for both carts", () => {
    expect(checkoutGate({ signedIn: false, chosen: undefined, cart: "cart" })).toEqual({ step: "sign-in", next: "cart" });
    expect(checkoutGate({ signedIn: false, chosen: true, cart: "drive-cart" })).toEqual({ step: "sign-in", next: "drive-cart" });
  });

  it("signing in afterwards returns to the same cart", () => {
    const gate = checkoutGate({ signedIn: false, chosen: undefined, cart: "cart" });
    if (gate.step !== "sign-in") throw new Error("expected sign-in");
    expect(afterSignIn({ chosen: true, browserPick: false, next: gate.next })).toEqual({ to: "cart" });
    expect(CG_CART_PATH.cart).toBe("/center-grove/cart");
    expect(afterSignIn({ chosen: true, browserPick: false, next: "drive-cart" })).toEqual({ to: "drive-cart" });
    expect(CG_CART_PATH["drive-cart"]).toBe("/center-grove/pantry-drive/cart");
  });

  it("only a cart name can be carried through sign-in and registration", () => {
    expect(parseCheckoutCart("cart")).toBe("cart");
    expect(parseCheckoutCart("drive-cart")).toBe("drive-cart");
    expect(parseCheckoutCart("https://example.com")).toBeNull();
    expect(parseCheckoutCart(undefined)).toBeNull();
  });

  it("a signed-in account that has chosen checks out; nothing starts while the account is unknown", () => {
    expect(checkoutGate({ signedIn: true, chosen: true, cart: "cart" })).toEqual({ step: "checkout" });
    expect(checkoutGate({ signedIn: true, chosen: undefined, cart: "cart" })).toEqual({ step: "wait" });
  });

  it("uses the owner's wording", () => {
    expect(CG_CHECKOUT_SIGN_IN_MESSAGE).toBe(
      "Sign in or create a free account to check out - it's how your purchase supports the student or program you choose.",
    );
    expect(CG_SIGNED_OUT_BAR_LABEL).toBe("Sign in to choose who you support");
  });
});

describe("Center Grove: choose once", () => {
  it("an account that has not chosen is sent to 'Who are you supporting?' on sign-in and before checkout", () => {
    expect(afterSignIn({ chosen: false, browserPick: false })).toEqual({ to: "choose", next: null });
    expect(afterSignIn({ chosen: false, browserPick: false, next: "cart" })).toEqual({ to: "choose", next: "cart" });
    expect(checkoutGate({ signedIn: true, chosen: false, cart: "drive-cart" })).toEqual({ step: "choose", next: "drive-cart" });
  });

  it("after choosing, the account is never prompted again", () => {
    expect(afterSignIn({ chosen: true, browserPick: false })).toEqual({ to: "account" });
    expect(afterSignIn({ chosen: true, browserPick: false, next: "pantry-drive" })).toEqual({ to: "pantry-drive" });
    expect(checkoutGate({ signedIn: true, chosen: true, cart: "drive-cart" })).toEqual({ step: "checkout" });
  });

  it("a pick made while signed out is saved to the account instead of asking", () => {
    expect(afterSignIn({ chosen: false, browserPick: true, next: "cart" })).toEqual({ to: "cart" });
  });

  it("a guardian invite or a family code comes first; each settles the choice itself", () => {
    expect(afterSignIn({ chosen: false, browserPick: false, invite: "TOKEN", next: "cart" })).toEqual({ to: "invite", token: "TOKEN" });
    expect(afterSignIn({ chosen: false, browserPick: false, claim: "ABCD2345" })).toEqual({ to: "claim", code: "ABCD2345" });
  });
});

describe("Center Grove: a family code and an earlier choice", () => {
  const alex = { childId: "alex", canEarn: true };

  it("the child becomes the designation only when the account has not chosen yet", () => {
    expect(childLinkedChoice({ ...alex, chosen: false, current: null })).toBe("set");
  });

  it("an account that chose someone else is asked once, and nothing changes by itself", () => {
    expect(childLinkedChoice({ ...alex, chosen: true, current: { type: "team", targetId: "cghs:band" } })).toBe("ask");
    expect(childLinkedChoice({ ...alex, chosen: true, current: { type: "child", targetId: "jordan" } })).toBe("ask");
    // The foundation chosen on purpose, or by default after an earlier choice, is still an earlier choice.
    expect(childLinkedChoice({ ...alex, chosen: true, current: { type: "alliance", targetId: null } })).toBe("ask");
    expect(supportInsteadQuestion("Alex", "CGHS · Band")).toBe("Support Alex instead of CGHS · Band?");
  });

  it("already supporting this child, or a child that can't earn yet: no change and no question", () => {
    expect(childLinkedChoice({ ...alex, chosen: true, current: { type: "child", targetId: "alex" } })).toBe("none");
    expect(childLinkedChoice({ childId: "alex", canEarn: false, chosen: false, current: null })).toBe("none");
  });
});
