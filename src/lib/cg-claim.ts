/**
 * Center Grove: school-issued family codes ("claim codes"). Client-safe rules
 * shared by the browser, the server and the tests: what a code looks like, how
 * a guardian claims one, the failed-attempt limit, void and replacement, disputes
 * (unlinking a claim), batch counts, the CSV and printed cards, and who may manage which school.
 * Codes are blank: they carry only the school, never a student's name.
 * No database or browser APIs in here; the database is passed in as a store.
 */
import type { CGChildDTO } from "./cg-account-shared";
import { isDemoEmail } from "./cg-demo";

// ---------------------------------------------------------------------------
// The code itself
// ---------------------------------------------------------------------------

/** No look-alikes: I, O, 0 and 1 are left out. Exactly 32 characters. */
export const CG_CLAIM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CG_CLAIM_CODE_LENGTH = 8;
export const CG_CLAIM_LINK_BASE = "https://centergrove-fanpact-hub.lovable.app/center-grove/claim/";

export function newClaimCode(randomBytes: ArrayLike<number>): string {
  let code = "";
  for (let i = 0; i < CG_CLAIM_CODE_LENGTH; i += 1) {
    code += CG_CLAIM_CODE_ALPHABET.charAt((randomBytes[i] ?? 0) % CG_CLAIM_CODE_ALPHABET.length);
  }
  return code;
}

/** Codes are typed from a letter: case, spaces and the dash do not matter. */
export function normalizeClaimCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isClaimCode(value: string): boolean {
  const code = normalizeClaimCode(value);
  return code.length === CG_CLAIM_CODE_LENGTH && [...code].every((ch) => CG_CLAIM_CODE_ALPHABET.includes(ch));
}

/** A code typed, linked or remembered, as a clean 8-character code; null when it is not one. */
export function parseClaimCode(value: unknown): string | null {
  return typeof value === "string" && isClaimCode(value) ? normalizeClaimCode(value) : null;
}

/** "XXXX-XXXX", as printed on the school's letter. */
export function formatClaimCode(code: string): string {
  const clean = normalizeClaimCode(code);
  return clean.length === CG_CLAIM_CODE_LENGTH ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

export function claimLink(code: string): string {
  return `${CG_CLAIM_LINK_BASE}${normalizeClaimCode(code)}`;
}

/**
 * The code waiting to be used once the guardian is signed in. The link wins,
 * then what this browser remembered, then what registration saved with the
 * account (a different browser may open the confirmation email).
 */
export function pendingClaimCode(sources: { link?: unknown; stored?: unknown; metadata?: unknown }): string | null {
  return parseClaimCode(sources.link) ?? parseClaimCode(sources.stored) ?? parseClaimCode(sources.metadata);
}

// ---------------------------------------------------------------------------
// Claiming a code
// ---------------------------------------------------------------------------

export type CGClaimStatus = "unused" | "claimed" | "void";
export type CGClaimCodeRow = { code: string; schoolSlug: string; status: CGClaimStatus; isDemo: boolean };

export const CG_CLAIM_ATTEMPT_LIMIT = 5;
export const CG_CLAIM_ATTEMPT_WINDOW_MS = 15 * 60_000;

/** True while this account is still under 5 failed codes in 15 minutes; `times` are its earlier failures. */
export function claimAttemptAllowed(times: number[], now: number): boolean {
  const recent = times.filter((t) => t > now - CG_CLAIM_ATTEMPT_WINDOW_MS && t <= now);
  return recent.length < CG_CLAIM_ATTEMPT_LIMIT;
}

export const CG_NO_CODE_HINT = "No code? Ask your school office, or tap 'I don't have a code'.";

export type CGClaimProblem = "unknown" | "used" | "void";
export const CG_CLAIM_PROBLEM_MESSAGE: Record<CGClaimProblem, string> = {
  unknown: "We don't recognize that code. Check it against your school's letter and try again.",
  used: "That code has already been used. Each code links one student.",
  void: "That code is no longer active.",
};
export const CG_CLAIM_LIMITED_MESSAGE =
  "That's 5 codes that didn't work. Please wait 15 minutes before trying another code.";

export type CGClaimInput = { code: string; firstName: string; lastName: string; grade: string };

export type CGClaimStore = {
  /** The guardian's confirmed email, or null when it is not confirmed yet. */
  confirmedEmail(userId: string): Promise<string | null>;
  /** When this account's recent failed codes were entered (milliseconds). */
  failedAttempts(userId: string, since: number): Promise<number[]>;
  recordFailure(userId: string, at: number): Promise<void>;
  findOwnChild(userId: string, firstName: string, lastName: string): Promise<CGChildDTO | null>;
  findCode(code: string): Promise<CGClaimCodeRow | null>;
  /** Does this school teach this grade? */
  gradeAllowed(schoolSlug: string, grade: string): Promise<boolean>;
  /** Marks an unused code claimed by this account. False when someone else got there first. */
  claimCode(code: string, userId: string, at: number): Promise<boolean>;
  /** Puts a code back to unused when the child could not be saved. */
  releaseCode(code: string): Promise<void>;
  /** Saves the child as verified by claim code (or verifies the guardian's pending child of that name). */
  saveVerifiedChild(input: {
    userId: string;
    guardianEmail: string;
    firstName: string;
    lastName: string;
    schoolSlug: string;
    grade: string;
    existingChildId: string | null;
  }): Promise<CGChildDTO>;
  attachChild(code: string, childId: string): Promise<void>;
};

export type CGClaimResult =
  | { outcome: "verified"; child: CGChildDTO }
  /** Already verified on this account: the code was not used up. */
  | { outcome: "exists"; child: CGChildDTO }
  | { outcome: "invalid"; reason: CGClaimProblem; attemptsLeft: number }
  | { outcome: "limited" }
  | { outcome: "grade" }
  | { outcome: "unconfirmed" }
  | { outcome: "error"; message: string };

/**
 * A guardian enters a family code with the child's name and grade.
 * A valid, unused code verifies the child at once and is used up; the code
 * sets the school. A used, void or unknown code counts as a failed attempt.
 */
export async function claimChild(
  store: CGClaimStore,
  userId: string,
  input: CGClaimInput,
  now: number,
): Promise<CGClaimResult> {
  let claimed: string | null = null;
  try {
    const email = await store.confirmedEmail(userId);
    if (!email) return { outcome: "unconfirmed" };

    const failures = await store.failedAttempts(userId, now - CG_CLAIM_ATTEMPT_WINDOW_MS);
    if (!claimAttemptAllowed(failures, now)) return { outcome: "limited" };
    const fail = async (reason: CGClaimProblem): Promise<CGClaimResult> => {
      await store.recordFailure(userId, now);
      const recent = failures.filter((t) => t > now - CG_CLAIM_ATTEMPT_WINDOW_MS && t <= now).length + 1;
      return { outcome: "invalid", reason, attemptsLeft: Math.max(0, CG_CLAIM_ATTEMPT_LIMIT - recent) };
    };

    const existing = await store.findOwnChild(userId, input.firstName, input.lastName);
    if (existing?.status === "verified") return { outcome: "exists", child: existing };

    const code = parseClaimCode(input.code);
    const row = code ? await store.findCode(code) : null;
    // Demo codes are for the demo accounts only; to anyone else they do not exist.
    if (!row || (row.isDemo && !isDemoEmail(email))) return fail("unknown");
    if (row.status === "claimed") return fail("used");
    if (row.status === "void") return fail("void");

    if (!(await store.gradeAllowed(row.schoolSlug, input.grade))) return { outcome: "grade" };

    if (!(await store.claimCode(row.code, userId, now))) return fail("used");
    claimed = row.code;
    const child = await store.saveVerifiedChild({
      userId,
      guardianEmail: email,
      firstName: input.firstName,
      lastName: input.lastName,
      schoolSlug: row.schoolSlug,
      grade: input.grade,
      existingChildId: existing?.id ?? null,
    });
    await store.attachChild(row.code, child.id);
    return { outcome: "verified", child };
  } catch (cause) {
    console.error("[cg] claim code failed", cause instanceof Error ? cause.message : cause);
    // The child was not saved: the code must stay usable.
    if (claimed) await store.releaseCode(claimed).catch(() => undefined);
    return { outcome: "error", message: "We couldn't link your child right now. Nothing was used up. Please try again." };
  }
}

// ---------------------------------------------------------------------------
// Admin: void, replacement, counts
// ---------------------------------------------------------------------------

/** Only a code nobody has used can be voided or replaced here; a claimed code is handled as a dispute (below). */
export function claimCodeActions(status: CGClaimStatus): { canVoid: boolean; canReplace: boolean } {
  return { canVoid: status === "unused", canReplace: status === "unused" };
}

export type CGAdminCodeStore = {
  /** Sets an unused code to void (noting its replacement). False when it was not unused. */
  voidCode(code: string, replacedBy: string | null): Promise<boolean>;
  /** Adds one new unused code to the same batch and school; returns it. */
  addCode(like: CGClaimCodeRow): Promise<string>;
};

export type CGVoidResult = { ok: true } | { ok: false; reason: "not_unused" };
export type CGReplaceResult = { ok: true; code: string } | { ok: false; reason: "not_unused" };

export async function voidClaimCode(store: CGAdminCodeStore, row: CGClaimCodeRow): Promise<CGVoidResult> {
  if (!claimCodeActions(row.status).canVoid) return { ok: false, reason: "not_unused" };
  return (await store.voidCode(row.code, null)) ? { ok: true } : { ok: false, reason: "not_unused" };
}

/** Issues a replacement: a new code for the same school and batch; the old one stops working. */
export async function replaceClaimCode(store: CGAdminCodeStore, row: CGClaimCodeRow): Promise<CGReplaceResult> {
  if (!claimCodeActions(row.status).canReplace) return { ok: false, reason: "not_unused" };
  const code = await store.addCode(row);
  if (!(await store.voidCode(row.code, code))) {
    // Someone used or voided the old code in the meantime: the new one must not stay live.
    await store.voidCode(code, null);
    return { ok: false, reason: "not_unused" };
  }
  return { ok: true, code };
}

export type CGBatchCounts = Record<CGClaimStatus, number>;

export function batchCounts(statuses: CGClaimStatus[]): CGBatchCounts {
  const counts: CGBatchCounts = { unused: 0, claimed: 0, void: 0 };
  for (const status of statuses) counts[status] += 1;
  return counts;
}

export const CG_BATCH_MAX = 5000;

// ---------------------------------------------------------------------------
// Admin: who may manage which school
// ---------------------------------------------------------------------------

/** FanPact admins manage every school; a school admin only the schools assigned to their email. */
export type CGAdminScope = { all: true } | { all: false; schools: string[] };

export function adminScope(input: { isAdmin: boolean; schools: string[] }): CGAdminScope | null {
  if (input.isAdmin) return { all: true };
  const schools = [...new Set(input.schools)];
  return schools.length > 0 ? { all: false, schools } : null;
}

export function canManageSchool(scope: CGAdminScope | null, schoolSlug: string | null): boolean {
  if (!scope) return false;
  if (scope.all) return true;
  return schoolSlug !== null && scope.schools.includes(schoolSlug);
}

/** What this admin may see: every row for a FanPact admin, only their own school's rows for a school admin. */
export function withinScope<T extends { schoolSlug: string | null }>(scope: CGAdminScope | null, rows: T[]): T[] {
  return rows.filter((row) => canManageSchool(scope, row.schoolSlug));
}

// ---------------------------------------------------------------------------
// Admin: disputes. A claimed code is unlinked, then a replacement is issued
// for the rightful family. Every step is logged with who did it and why.
// ---------------------------------------------------------------------------

/** What the guardian of an unlinked child reads on the dashboard. */
export const CG_RECHECK_MESSAGE = "Your school asked us to recheck this link - contact your school office.";

export const CG_UNLINK_REASON_MIN = 3;
export const CG_UNLINK_REASON_MAX = 500;

/** The reason as it is logged, or null when none was really given. */
export function unlinkReason(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const reason = value.trim().replace(/\s+/g, " ");
  return reason.length >= CG_UNLINK_REASON_MIN && reason.length <= CG_UNLINK_REASON_MAX ? reason : null;
}

export type CGDisputeCodeRow = CGClaimCodeRow & { unlinked: boolean; replacedBy: string | null };

/** A claimed code can be unlinked; an unlinked code gets one replacement. */
export function claimDisputeActions(row: Pick<CGDisputeCodeRow, "status" | "unlinked" | "replacedBy">): {
  canUnlink: boolean;
  canIssueReplacement: boolean;
} {
  return {
    canUnlink: row.status === "claimed",
    canIssueReplacement: row.status === "void" && row.unlinked && !row.replacedBy,
  };
}

export type CGDisputeActorRole = "fanpact_admin" | "school_admin";
export type CGDisputeActor = { userId: string; email: string; role: CGDisputeActorRole };
export type CGDisputeLogEntry = {
  at: string;
  action: "unlink" | "replacement";
  by: string;
  role: CGDisputeActorRole;
  reason: string;
  replacementCode: string | null;
};

export type CGDisputeStore = {
  /**
   * All or nothing: the claimed code stops working, its child moves to pending
   * for a recheck, and the log entry is written. False when the code is not claimed.
   * Orders already placed are never touched: what is held for the child stays held.
   */
  unlink(input: { code: string; reason: string; actor: CGDisputeActor }): Promise<boolean>;
  /** Adds one new unused code to the same batch and school; returns it. */
  addCode(like: CGClaimCodeRow): Promise<string>;
  /** Notes the replacement on the unlinked code and logs it, once. False when it was not unlinked or already replaced. */
  recordReplacement(input: { code: string; replacement: string; actor: CGDisputeActor }): Promise<boolean>;
  /** Sets an unused code to void. */
  voidCode(code: string, replacedBy: string | null): Promise<boolean>;
};

/** Who is acting, if they may: a FanPact admin, or a school admin of that code's school, with a confirmed email. */
function disputeActor(
  scope: CGAdminScope | null,
  who: { userId: string; email: string | null },
  schoolSlug: string,
): CGDisputeActor | null {
  if (!scope || !who.email || !canManageSchool(scope, schoolSlug)) return null;
  return { userId: who.userId, email: who.email, role: scope.all ? "fanpact_admin" : "school_admin" };
}

export type CGUnlinkResult = { ok: true } | { ok: false; reason: "forbidden" | "reason" | "not_claimed" };

/** "Unlink this claim": needs a reason; the child moves to pending and earns nothing new until resolved. */
export async function unlinkClaim(
  store: CGDisputeStore,
  scope: CGAdminScope | null,
  who: { userId: string; email: string | null },
  row: CGDisputeCodeRow,
  reason: unknown,
): Promise<CGUnlinkResult> {
  const actor = disputeActor(scope, who, row.schoolSlug);
  if (!actor) return { ok: false, reason: "forbidden" };
  const why = unlinkReason(reason);
  if (!why) return { ok: false, reason: "reason" };
  if (!claimDisputeActions(row).canUnlink) return { ok: false, reason: "not_claimed" };
  return (await store.unlink({ code: row.code, reason: why, actor })) ? { ok: true } : { ok: false, reason: "not_claimed" };
}

export type CGDisputeReplaceResult = { ok: true; code: string } | { ok: false; reason: "forbidden" | "not_unlinked" };

/** "Issue a replacement code" for the rightful family: one new code, same school and batch, after an unlink. */
export async function issueDisputeReplacement(
  store: CGDisputeStore,
  scope: CGAdminScope | null,
  who: { userId: string; email: string | null },
  row: CGDisputeCodeRow,
): Promise<CGDisputeReplaceResult> {
  const actor = disputeActor(scope, who, row.schoolSlug);
  if (!actor) return { ok: false, reason: "forbidden" };
  if (!claimDisputeActions(row).canIssueReplacement) return { ok: false, reason: "not_unlinked" };
  const code = await store.addCode(row);
  if (!(await store.recordReplacement({ code: row.code, replacement: code, actor }))) {
    // Someone else issued one in the meantime: the extra code must not stay live.
    await store.voidCode(code, null);
    return { ok: false, reason: "not_unlinked" };
  }
  return { ok: true, code };
}

// ---------------------------------------------------------------------------
// Downloads: CSV and printed cards
// ---------------------------------------------------------------------------

const csvCell = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** One row per code; "school use" is left empty for the school's own student reference. */
export function claimCodesCsv(codes: string[], schoolName: string): string {
  const lines = [["code", "school", "claim link", "school use"].join(",")];
  for (const code of codes) lines.push([formatClaimCode(code), csvCell(schoolName), claimLink(code), ""].join(","));
  return `${lines.join("\r\n")}\r\n`;
}

export function claimFileName(label: string, extension: string): string {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `family-codes-${slug || "batch"}.${extension}`;
}

export function claimCardText(code: string): string {
  return `Your FanPact family code: ${formatClaimCode(code)}. Go to ${claimLink(code)} or scan the QR code to link your student.`;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A printable page of cards (8 per sheet) or letters (one per sheet).
 * `qr` is the QR code for each claim link, already drawn as SVG.
 */
export function claimCardsHtml(input: {
  layout: "cards" | "letters";
  schoolName: string;
  label: string;
  cards: Array<{ code: string; qrSvg: string }>;
}): string {
  const letters = input.layout === "letters";
  const items = input.cards
    .map(
      (c) => `<section class="card">
  <div class="text">
    <div class="school">${escapeHtml(input.schoolName)}</div>
    <p class="lead">Your FanPact family code:</p>
    <p class="code">${formatClaimCode(c.code)}</p>
    <p class="how">Go to <strong>${escapeHtml(claimLink(c.code))}</strong> or scan the QR code to link your student.</p>
  </div>
  <div class="qr">${c.qrSvg}</div>
</section>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(input.label)} - family codes</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; }
  .bar { padding: 12px 16px; background: #f3f3f3; border-bottom: 1px solid #ccc; display: flex; gap: 12px; align-items: center; }
  .bar button { font-size: 16px; padding: 8px 16px; cursor: pointer; }
  .sheet { display: grid; grid-template-columns: ${letters ? "1fr" : "1fr 1fr"}; }
  .card { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: center; border: 1px dashed #999; padding: ${letters ? "0.9in" : "0.25in"}; break-inside: avoid; ${letters ? "min-height: 10in; align-content: start; break-after: page; border: 0;" : "height: 2.6in;"} }
  .school { font-size: ${letters ? "16pt" : "9pt"}; text-transform: uppercase; letter-spacing: 0.08em; color: #555; }
  .lead { margin: ${letters ? "24pt 0 6pt" : "6pt 0 2pt"}; font-size: ${letters ? "16pt" : "10pt"}; }
  .code { margin: 0; font-family: "Courier New", monospace; font-weight: bold; font-size: ${letters ? "40pt" : "20pt"}; letter-spacing: 0.06em; }
  .how { margin: ${letters ? "18pt 0 0" : "6pt 0 0"}; font-size: ${letters ? "13pt" : "8pt"}; line-height: 1.35; overflow-wrap: anywhere; }
  .qr svg { width: ${letters ? "2.4in" : "1.3in"}; height: ${letters ? "2.4in" : "1.3in"}; display: block; }
  @page { margin: 0.4in; }
  @media print { .bar { display: none; } }
</style></head>
<body>
<div class="bar"><button onclick="window.print()">Print</button><span>${escapeHtml(input.label)} · ${input.cards.length} ${letters ? "letters" : "cards"}</span></div>
<div class="sheet">
${items}
</div>
</body></html>`;
}
