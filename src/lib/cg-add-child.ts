/**
 * Center Grove — the steps for adding a child to a guardian's account.
 * Client-safe: the database work is passed in as a store, so the same steps
 * run on the server (real store) and in tests (in-memory store).
 * The matching rules themselves live in matchRoster (cg-account-shared.ts).
 */
import type { CGChildDTO, RosterOutcome } from "./cg-account-shared";

export type CGAddChildStep = "account check" | "findOwnChild" | "roster lookup" | "insertChild";

const STEP_MESSAGE: Record<CGAddChildStep, string> = {
  "account check": "We couldn't check your account right now. Please try again.",
  findOwnChild: "We couldn't load your children right now. Please try again.",
  "roster lookup": "We couldn't check the roster right now. Please try again.",
  insertChild: "We couldn't save your child right now. Please try again.",
};

export type CGAddChildStore = {
  /** The guardian's confirmed email, or null when it is not confirmed yet. Throws if it can't be read. */
  confirmedEmail(userId: string): Promise<string | null>;
  findOwnChild(userId: string, firstName: string, lastName: string): Promise<CGChildDTO | null>;
  rosterOutcome(guardianEmail: string, firstName: string, lastName: string): Promise<RosterOutcome>;
  insertChild(
    userId: string,
    guardianEmail: string,
    firstName: string,
    lastName: string,
    status: "verified" | "pending",
  ): Promise<CGChildDTO>;
};

export type CGStepFailure = { outcome: "error"; step: CGAddChildStep; message: string };

export type CGCheckChildResult =
  | { outcome: "match" }
  | { outcome: "pending"; child: CGChildDTO }
  | { outcome: "exists"; child: CGChildDTO }
  | { outcome: "none" }
  | { outcome: "unconfirmed" }
  | CGStepFailure;

export type CGConfirmChildResult =
  | { outcome: "saved"; child: CGChildDTO }
  | { outcome: "none" }
  | { outcome: "unconfirmed" }
  | CGStepFailure;

type ChildName = { firstName: string; lastName: string };

class StepError extends Error {
  readonly step: CGAddChildStep;
  constructor(step: CGAddChildStep) {
    super(STEP_MESSAGE[step]);
    this.step = step;
  }
}

/** Runs one step; a failure is logged with the step's name (never with a child's name). */
async function runStep<T>(step: CGAddChildStep, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (cause) {
    console.error(
      `[cg] add child failed at step: ${step}`,
      cause instanceof Error ? cause.message : cause,
    );
    throw new StepError(step);
  }
}

function toFailure(error: unknown): CGStepFailure {
  if (error instanceof StepError) return { outcome: "error", step: error.step, message: error.message };
  throw error;
}

/**
 * Step 1: checks the private roster for the name the guardian typed.
 * - email + name match -> "match" (nothing saved until the guardian confirms)
 * - name only          -> saved as pending
 * - no match           -> nothing saved
 */
export async function checkChild(
  store: CGAddChildStore,
  userId: string,
  name: ChildName,
): Promise<CGCheckChildResult> {
  try {
    const email = await runStep("account check", () => store.confirmedEmail(userId));
    if (!email) return { outcome: "unconfirmed" };
    const existing = await runStep("findOwnChild", () =>
      store.findOwnChild(userId, name.firstName, name.lastName),
    );
    if (existing) return { outcome: "exists", child: existing };
    const outcome = await runStep("roster lookup", () =>
      store.rosterOutcome(email, name.firstName, name.lastName),
    );
    if (outcome === "verified") return { outcome: "match" };
    if (outcome === "pending") {
      const child = await runStep("insertChild", () =>
        store.insertChild(userId, email, name.firstName, name.lastName, "pending"),
      );
      return { outcome: "pending", child };
    }
    return { outcome: "none" };
  } catch (error) {
    return toFailure(error);
  }
}

/** Step 2: the guardian said "Yes, this is my child". The roster is checked again here. */
export async function confirmChild(
  store: CGAddChildStore,
  userId: string,
  name: ChildName,
): Promise<CGConfirmChildResult> {
  try {
    const email = await runStep("account check", () => store.confirmedEmail(userId));
    if (!email) return { outcome: "unconfirmed" };
    const existing = await runStep("findOwnChild", () =>
      store.findOwnChild(userId, name.firstName, name.lastName),
    );
    if (existing) return { outcome: "saved", child: existing };
    const outcome = await runStep("roster lookup", () =>
      store.rosterOutcome(email, name.firstName, name.lastName),
    );
    if (outcome === "none") return { outcome: "none" };
    const child = await runStep("insertChild", () =>
      store.insertChild(userId, email, name.firstName, name.lastName, outcome),
    );
    return { outcome: "saved", child };
  } catch (error) {
    return toFailure(error);
  }
}
