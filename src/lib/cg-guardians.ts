/**
 * Center Grove: a child's guardians. Client-safe rules shared by the browser,
 * the server and the tests. Every child has ONE payout guardian (the one who
 * linked the child; `cg_children.guardian_user_id`) and may have other
 * guardians, who join through an invite link.
 * No database or browser APIs in here; the database is passed in as a store.
 */
import { studentLabel } from "./cg-account-shared";

export type CGGuardianRole = "payout" | "guardian";

export type CGGuardianAction =
  | "view"
  | "designate"
  | "share"
  | "consent"
  | "schoolShare"
  | "invite"
  | "handOverPayout";

/** Every guardian sees the child, can designate the child and use Share with family; the rest is the payout guardian's. */
const EVERY_GUARDIAN: readonly CGGuardianAction[] = ["view", "designate", "share"];

export function guardianCan(role: CGGuardianRole | null, action: CGGuardianAction): boolean {
  if (role === null) return false;
  return role === "payout" || EVERY_GUARDIAN.includes(action);
}

export const CG_INVITE_LINK_BASE = "https://centergrove-fanpact-hub.lovable.app/center-grove/guardian-invite/";
export const CG_INVITE_TTL_MS = 14 * 24 * 60 * 60_000;
export const CG_INVITE_TOKEN_LENGTH = 24;
/** Guardians besides the payout guardian. */
export const CG_MAX_OTHER_GUARDIANS = 3;

const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newInviteToken(randomBytes: ArrayLike<number>): string {
  let token = "";
  for (let i = 0; i < CG_INVITE_TOKEN_LENGTH; i += 1) {
    token += TOKEN_ALPHABET.charAt((randomBytes[i] ?? 0) % TOKEN_ALPHABET.length);
  }
  return token;
}

/** A token from a link, this browser or the account, or null when it is not one. */
export function parseInviteToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim().toUpperCase();
  return token.length === CG_INVITE_TOKEN_LENGTH && [...token].every((ch) => TOKEN_ALPHABET.includes(ch)) ? token : null;
}

export function inviteLink(token: string): string {
  return `${CG_INVITE_LINK_BASE}${token}`;
}

/** Opens the guardian's own email app with the invite ready to send. */
export function inviteMailHref(email: string, childFirstName: string, token: string): string {
  const subject = `Join me as ${childFirstName}'s guardian on Center Grove × FanPact`;
  const body = `I've added ${childFirstName} to my Center Grove × FanPact account. Open this link to be added as a guardian too:\n\n${inviteLink(token)}\n\nThe link works once and expires in 14 days.`;
  return `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export type CGGuardianChild = {
  id: string;
  firstName: string;
  lastName: string;
  status: string;
  payoutGuardianId: string;
};

export type CGInvite = {
  token: string;
  childId: string;
  invitedBy: string;
  expiresAt: number;
  acceptedBy: string | null;
};

export type CGGuardianStore = {
  confirmedEmail(userId: string): Promise<string | null>;
  child(childId: string): Promise<CGGuardianChild | null>;
  /** The guardians besides the payout guardian. */
  otherGuardians(childId: string): Promise<string[]>;
  createInvite(invite: CGInvite & { email: string }): Promise<void>;
  findInvite(token: string): Promise<CGInvite | null>;
  addGuardian(childId: string, userId: string): Promise<void>;
  markAccepted(token: string, userId: string, at: number): Promise<void>;
  /** Makes `toUserId` the payout guardian and `fromUserId` an ordinary guardian. */
  swapPayout(childId: string, fromUserId: string, toUserId: string, toEmail: string): Promise<void>;
  /** Has this account ever chosen who it supports? */
  designationChosen(userId: string): Promise<boolean>;
  /** Saves the child as this account's designation (which also marks the account as chosen). */
  designateChild(userId: string, childId: string): Promise<void>;
};

export function guardianRole(child: CGGuardianChild | null, others: string[], userId: string): CGGuardianRole | null {
  if (!child) return null;
  if (child.payoutGuardianId === userId) return "payout";
  return others.includes(userId) ? "guardian" : null;
}

export type CGCreateInviteResult =
  | { ok: true; token: string }
  | { ok: false; reason: "not_allowed" | "not_verified" | "full" };

/** "Add another guardian": the payout guardian of a verified child makes a one-time invite link. */
export async function createGuardianInvite(
  store: CGGuardianStore,
  userId: string,
  input: { childId: string; email: string; token: string },
  now: number,
): Promise<CGCreateInviteResult> {
  const child = await store.child(input.childId);
  const others = child ? await store.otherGuardians(child.id) : [];
  if (!child || !guardianCan(guardianRole(child, others, userId), "invite")) return { ok: false, reason: "not_allowed" };
  if (child.status !== "verified") return { ok: false, reason: "not_verified" };
  if (others.length >= CG_MAX_OTHER_GUARDIANS) return { ok: false, reason: "full" };
  await store.createInvite({
    token: input.token,
    childId: child.id,
    invitedBy: userId,
    email: input.email.trim(),
    expiresAt: now + CG_INVITE_TTL_MS,
    acceptedBy: null,
  });
  return { ok: true, token: input.token };
}

export type CGInviteProblem = "invalid" | "expired" | "used" | "full" | "unconfirmed";
export type CGInvitePreview = { ok: true; childLabel: string; firstName: string; already: boolean } | { ok: false; reason: CGInviteProblem };

async function checkInvite(
  store: CGGuardianStore,
  userId: string,
  token: string,
  now: number,
): Promise<{ ok: true; invite: CGInvite; child: CGGuardianChild; already: boolean } | { ok: false; reason: CGInviteProblem }> {
  const clean = parseInviteToken(token);
  const invite = clean ? await store.findInvite(clean) : null;
  const child = invite ? await store.child(invite.childId) : null;
  // A rejected or removed child's invites lead nowhere.
  if (!invite || !child || child.status !== "verified") return { ok: false, reason: "invalid" };
  const others = await store.otherGuardians(child.id);
  if (guardianRole(child, others, userId) !== null) return { ok: true, invite, child, already: true };
  if (invite.acceptedBy) return { ok: false, reason: "used" };
  if (invite.expiresAt <= now) return { ok: false, reason: "expired" };
  if (others.length >= CG_MAX_OTHER_GUARDIANS) return { ok: false, reason: "full" };
  return { ok: true, invite, child, already: false };
}

/** What the invited person sees before accepting: only "Alex T.". */
export async function previewInvite(store: CGGuardianStore, userId: string, token: string, now: number): Promise<CGInvitePreview> {
  const checked = await checkInvite(store, userId, token, now);
  if (!checked.ok) return checked;
  return {
    ok: true,
    childLabel: studentLabel(checked.child.firstName, checked.child.lastName),
    firstName: checked.child.firstName,
    already: checked.already,
  };
}

export type CGAcceptInviteResult =
  | { ok: true; childId: string; already: boolean; /** The child became this account's designation. */ designated: boolean }
  | { ok: false; reason: CGInviteProblem };

/**
 * The invited guardian, signed in with a confirmed email, joins the child. An invite works once.
 * A guardian who has not chosen who to support yet gets the invited child as the designation;
 * an earlier choice is never replaced.
 */
export async function acceptGuardianInvite(
  store: CGGuardianStore,
  userId: string,
  token: string,
  now: number,
): Promise<CGAcceptInviteResult> {
  if (!(await store.confirmedEmail(userId))) return { ok: false, reason: "unconfirmed" };
  const checked = await checkInvite(store, userId, token, now);
  if (!checked.ok) return checked;
  if (!checked.already) {
    await store.addGuardian(checked.child.id, userId);
    await store.markAccepted(checked.invite.token, userId, now);
  }
  let designated = false;
  if (!checked.already && !(await store.designationChosen(userId))) {
    await store.designateChild(userId, checked.child.id);
    designated = true;
  }
  return { ok: true, childId: checked.child.id, already: checked.already, designated };
}

export type CGHandOverResult = { ok: true } | { ok: false; reason: "not_payout" | "not_guardian" | "unconfirmed" };

/** The payout guardian hands the payout role to another guardian of the same child. */
export async function handOverPayout(
  store: CGGuardianStore,
  userId: string,
  childId: string,
  toUserId: string,
): Promise<CGHandOverResult> {
  const child = await store.child(childId);
  const others = child ? await store.otherGuardians(child.id) : [];
  if (!child || !guardianCan(guardianRole(child, others, userId), "handOverPayout")) return { ok: false, reason: "not_payout" };
  if (toUserId === userId || !others.includes(toUserId)) return { ok: false, reason: "not_guardian" };
  const toEmail = await store.confirmedEmail(toUserId);
  if (!toEmail) return { ok: false, reason: "unconfirmed" };
  await store.swapPayout(child.id, userId, toUserId, toEmail);
  return { ok: true };
}
