/**
 * Center Grove: what this browser remembers while someone signs in or
 * registers on the way to a family code or a guardian invite.
 * Browser only: call from effects and event handlers.
 */
import { parseClaimCode } from "./cg-claim";
import { parseInviteToken } from "./cg-guardians";
import { parseCheckoutCart, type CGCheckoutCart } from "./cg-checkout";

const CLAIM_KEY = "cg-claim-code";
const INVITE_KEY = "cg-guardian-invite";
const CART_KEY = "cg-checkout-cart";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage is unavailable: the link itself still carries the value.
  }
}

export const rememberClaimCode = (code: string) => write(CLAIM_KEY, code);
export const readClaimCode = (): string | null => parseClaimCode(read(CLAIM_KEY));
export const clearClaimCode = () => write(CLAIM_KEY, null);

export const rememberGuardianInvite = (token: string) => write(INVITE_KEY, token);
export const readGuardianInvite = (): string | null => parseInviteToken(read(INVITE_KEY));
export const clearGuardianInvite = () => write(INVITE_KEY, null);

/** The cart someone was checking out when they went off to create an account. */
export const rememberCheckoutCart = (cart: CGCheckoutCart) => write(CART_KEY, cart);
export const readCheckoutCart = (): CGCheckoutCart | null => parseCheckoutCart(read(CART_KEY));
export const clearCheckoutCart = () => write(CART_KEY, null);
