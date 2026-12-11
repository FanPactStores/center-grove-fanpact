// Browser side of the Center Grove thank-you: the one pending panel or notice,
// the "this browser has chosen" flag and the last shopping page of this tab.
import { useSyncExternalStore } from "react";
import { isShoppingPath, type CGThanksEvent } from "./cg-thanks";

export type CGThanksPending = CGThanksEvent & { id: number };

let pending: CGThanksPending | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};

/** Only one at a time: a newer choice replaces whatever was waiting, so two pop-ups never follow each other. */
export function announceCGThanks(event: CGThanksEvent) {
  pending = { ...event, id: nextId++ };
  emit();
}

export function clearCGThanks(id?: number) {
  if (!pending || (id !== undefined && pending.id !== id)) return;
  pending = null;
  emit();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useCGThanksPending(): CGThanksPending | null {
  return useSyncExternalStore(subscribe, () => pending, () => null);
}

const CHOSEN_KEY = "cg-designation-chosen";
const LAST_SHOPPING_KEY = "cg-last-shopping-page";

export function browserHasChosen(): boolean {
  try {
    return window.localStorage.getItem(CHOSEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markBrowserChosen() {
  try {
    window.localStorage.setItem(CHOSEN_KEY, "1");
  } catch {
    // Storage unavailable: the panel may simply show again.
  }
}

export function rememberShoppingPage(href: string) {
  if (!isShoppingPath(href)) return;
  try {
    window.sessionStorage.setItem(LAST_SHOPPING_KEY, href);
  } catch {
    // Storage unavailable: "Start shopping" falls back to the shop.
  }
}

export function lastShoppingPage(): string | null {
  try {
    return window.sessionStorage.getItem(LAST_SHOPPING_KEY);
  } catch {
    return null;
  }
}
