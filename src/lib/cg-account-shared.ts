/**
 * Center Grove accounts — client-safe types and the roster matching rules.
 * The roster itself is private and only ever read on the server.
 */

export type CGChildStatus = "verified" | "pending" | "rejected";

/** How a verified child was verified, kept for audit. */
export type CGVerifiedVia = "claim_code" | "roster" | "approval";

export type CGChildDTO = {
  id: string;
  firstName: string;
  lastName: string;
  status: CGChildStatus;
  /** One of the 9 schools; null until the guardian chooses it. */
  schoolSlug: string | null;
  /** "K" or "1" to "12". */
  grade: string | null;
  /** Activities at that school the child takes part in. Display only. */
  activities: string[];
  /** The school activity that receives the school share (default General). */
  shareActivitySlug: string;
  schoolConfirmedAt: string | null;
  /** The guardian lets family and friends find this child by full name. Off by default. */
  searchConsent: boolean;
  /** The child's personal support code, used in /center-grove/s/[CODE]. */
  supportCode: string;
  /** True when this account is the child's payout guardian; false for an additional guardian. */
  payoutGuardian: boolean;
  /** How the child was verified; null while pending or rejected. */
  verifiedVia: CGVerifiedVia | null;
  /** The school the child's family code was for; null when the child was not linked with a code. */
  codeSchoolSlug: string | null;
  /** True while the school has asked for this link to be rechecked (the family code was unlinked). */
  recheck?: boolean;
  /** A summer switch (rules in cg-summer.ts): the league, the team if known, and its last day. */
  summerLeagueSlug: string | null;
  summerTeamSlug: string | null;
  summerUntil: string | null;
  /** "Do this automatically every summer". */
  summerAuto: boolean;
  /** The year the family last answered the summer reminder. */
  summerAnsweredYear: number | null;
};

/**
 * May this child be designated and earn? Not when the link was rejected, and
 * not while the school has asked for a recheck. A child simply waiting for an
 * admin (pending) still can: those contributions are saved in the meantime.
 */
export function cgChildCanEarn(child: { status: string; recheck?: boolean }): boolean {
  return child.status !== "rejected" && child.recheck !== true;
}

/** Where contributions go when a shopper designates nothing, and a choice of its own. */
export const CGEF_NAME = "Center Grove Education Foundation";
export const CGEF_SHORT_NAME = "CGEF";
export const CGEF_TAGLINE = "supports all Center Grove students";
/** The foundation's own payee row in cg_programs (kind "foundation"). */
export const CGEF_SLUG = "cgef";
export const CGEF_DESIGNATION_CODE = "CGCA-CGEF";

/** "Alex T.": all anyone outside the family ever sees of a student's name. */
export function studentLabel(firstName: string, lastName: string): string {
  const first = firstName.trim().replace(/\s+/g, " ");
  const initial = lastName.trim().charAt(0).toUpperCase();
  return initial ? `${first} ${initial}.` : first;
}

/**
 * "alliance" is the stored word for "no designation": those contributions go to
 * the Center Grove Education Foundation. Choosing the foundation on purpose is
 * saved as the program "cgef".
 */
export type CGDesignationType = "alliance" | "program" | "team" | "child";
export type CGDesignationDTO = { type: CGDesignationType; targetId: string | null };

export type RosterRow = {
  guardian_email: string;
  child_first_name: string;
  child_last_name: string;
};

/** verified = email and name match; pending = name matches under another email; none = no match. */
export type RosterOutcome = "verified" | "pending" | "none";

/** Names match ignoring case and extra spaces. */
export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Keeps the name as typed, minus stray spaces. */
export function tidyName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Emails match case-insensitively; the +tag stays part of the address. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function matchRoster(
  roster: RosterRow[],
  guardianEmail: string,
  firstName: string,
  lastName: string,
): RosterOutcome {
  const first = normalizeName(firstName);
  const last = normalizeName(lastName);
  if (!first || !last) return "none";
  const sameName = roster.filter(
    (r) => normalizeName(r.child_first_name) === first && normalizeName(r.child_last_name) === last,
  );
  if (sameName.length === 0) return "none";
  const email = normalizeEmail(guardianEmail);
  return sameName.some((r) => normalizeEmail(r.guardian_email) === email) ? "verified" : "pending";
}

/** A team designation target is stored as "program-slug/team-slug". */
export function teamKey(programSlug: string, teamSlug: string): string {
  return `${programSlug}/${teamSlug}`;
}

export function splitTeamKey(key: string): { programSlug: string; teamSlug: string } | null {
  const i = key.indexOf("/");
  if (i <= 0 || i === key.length - 1) return null;
  return { programSlug: key.slice(0, i), teamSlug: key.slice(i + 1) };
}
