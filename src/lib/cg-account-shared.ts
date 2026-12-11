/**
 * Center Grove accounts — client-safe types and the roster matching rules.
 * The roster itself is private and only ever read on the server.
 */

export type CGChildStatus = "verified" | "pending" | "rejected";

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
};

export const ALLIANCE_FUND_NAME = "Center Grove Community Alliance Fund";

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
