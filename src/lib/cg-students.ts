/**
 * Center Grove: family and friends supporting a student. Client-safe rules
 * shared by the browser, the server and the tests: what a supporter may see
 * ("Alex T." and, with the guardian's consent, school and grade), who may be
 * found by name, how family codes work, and the lookup limit.
 * No database or browser APIs in here.
 */
import { normalizeName, studentLabel } from "./cg-account-shared";
import { gradeLabel } from "./cg-schools";

export { studentLabel };

/** A child as the server knows it. Never sent to a supporter's browser as is. */
export type CGStudentRecord = {
  id: string;
  firstName: string;
  lastName: string;
  status: string;
  searchConsent: boolean;
  supportCode: string;
  schoolSlug: string | null;
  grade: string | null;
};

/** How a supporter came to a student: by searching the full name, or through the family's link or code. */
export type CGStudentVia = "search" | "code";

/** Everything a supporter's browser ever receives about a student. */
export type CGStudentResult = { id: string; label: string; firstName: string; line: string };
export type CGStudentDTO = CGStudentResult & {
  via: CGStudentVia;
  /** "Let [first name]'s family see my name". */
  showName: boolean;
  /** Where the 20% goes, in words a supporter may see. */
  shareName: string;
};

/** The consent wording shown to the guardian. */
export function consentText(firstName: string): string {
  // The child's first name stands in wherever a pronoun would be needed.
  return `Let family and friends find ${firstName} on the Center Grove storefront so they can direct their contributions to ${firstName}. Only ${firstName}'s first name, last initial, school and grade will be shown, and only to people who search ${firstName}'s full name. You can turn this off at any time.`;
}

/** "Alex T. - Center Grove High School - Grade 10"; the name alone when school and grade may not be shown. */
export function studentLine(
  child: Pick<CGStudentRecord, "firstName" | "lastName" | "grade">,
  schoolName: string | null,
  withSchool: boolean,
): string {
  const parts = [studentLabel(child.firstName, child.lastName)];
  if (withSchool) {
    if (schoolName) parts.push(schoolName);
    if (child.grade) parts.push(gradeLabel(child.grade));
  }
  return parts.join(" - ");
}

/**
 * "Find a student": only verified children whose guardian turned sharing on,
 * and only on an exact full first + last name (case and extra spaces ignored).
 * A partial name, a first name alone or a nickname finds nobody.
 */
export function findStudents<T extends Pick<CGStudentRecord, "firstName" | "lastName" | "status" | "searchConsent">>(
  children: T[],
  firstName: string,
  lastName: string,
): T[] {
  const first = normalizeName(firstName);
  const last = normalizeName(lastName);
  if (!first || !last) return [];
  return children.filter(
    (c) =>
      c.status === "verified" &&
      c.searchConsent === true &&
      normalizeName(c.firstName) === first &&
      normalizeName(c.lastName) === last,
  );
}

// ---------------------------------------------------------------------------
// Family codes: /center-grove/s/[CODE]
// ---------------------------------------------------------------------------

/** No look-alikes: I, O, 0 and 1 are left out. Exactly 32 characters. */
export const CG_SUPPORT_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CG_SUPPORT_CODE_LENGTH = 6;
export const CG_SUPPORT_LINK_BASE = "https://centergrove-fanpact-hub.lovable.app/center-grove/s/";

export function newSupportCode(randomBytes: ArrayLike<number>): string {
  let code = "";
  for (let i = 0; i < CG_SUPPORT_CODE_LENGTH; i += 1) {
    code += CG_SUPPORT_CODE_ALPHABET.charAt((randomBytes[i] ?? 0) % CG_SUPPORT_CODE_ALPHABET.length);
  }
  return code;
}

/** Codes are typed and texted: case, spaces and dashes do not matter. */
export function normalizeSupportCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isSupportCode(value: string): boolean {
  const code = normalizeSupportCode(value);
  return code.length >= 4 && code.length <= 12;
}

export function supportLink(code: string): string {
  return `${CG_SUPPORT_LINK_BASE}${code}`;
}

/** Opens the phone's text-message app with the link ready to send. */
export function supportSmsHref(firstName: string, code: string): string {
  const body = `Support ${firstName} when you shop Center Grove: ${supportLink(code)}`;
  return `sms:?&body=${encodeURIComponent(body)}`;
}

/** The verified child a code currently belongs to. Works whether or not search sharing is on. */
export function studentByCode<T extends Pick<CGStudentRecord, "status" | "supportCode">>(children: T[], code: string): T | null {
  const wanted = normalizeSupportCode(code);
  if (!isSupportCode(wanted)) return null;
  return children.find((c) => c.status === "verified" && c.supportCode === wanted) ?? null;
}

/** A guardian asks for a new code: only that child's code changes, and the old one stops working. */
export function withRegeneratedCode<T extends Pick<CGStudentRecord, "id" | "supportCode">>(
  children: T[],
  childId: string,
  newCode: string,
): T[] {
  return children.map((c) => (c.id === childId ? { ...c, supportCode: newCode } : c));
}

// ---------------------------------------------------------------------------
// Who may support whom
// ---------------------------------------------------------------------------

export type CGStudentAccess = { allowed: false } | { allowed: true; via: CGStudentVia; changed: boolean };

/**
 * May this account support this student, and how is that remembered?
 * - Only verified children; a rejected or removed child is gone for everyone.
 * - The family's current code always works, and is remembered as "code".
 * - Joined by code before: stays, even if search sharing is off or the code was regenerated.
 * - Otherwise the guardian's search consent is required, now and every time the list loads.
 */
export function studentAccess(input: {
  child: Pick<CGStudentRecord, "status" | "searchConsent" | "supportCode"> | null;
  /** How this account saved the student earlier; null when it has not. */
  saved: CGStudentVia | null;
  /** A family code presented with this request. */
  code: string | null;
}): CGStudentAccess {
  const { child, saved, code } = input;
  if (!child || child.status !== "verified") return { allowed: false };
  if (code && normalizeSupportCode(code) === child.supportCode) {
    return { allowed: true, via: "code", changed: saved !== "code" };
  }
  if (saved === "code") return { allowed: true, via: "code", changed: false };
  if (child.searchConsent) return { allowed: true, via: "search", changed: saved !== "search" };
  return { allowed: false };
}

/** Re-checked every time "My students" loads. */
export function visibleStudents<S extends { childId: string; via: CGStudentVia }, C extends Pick<CGStudentRecord, "id" | "status" | "searchConsent" | "supportCode">>(
  saved: S[],
  children: C[],
): Array<{ saved: S; child: C }> {
  const out: Array<{ saved: S; child: C }> = [];
  for (const row of saved) {
    const child = children.find((c) => c.id === row.childId) ?? null;
    if (child && studentAccess({ child, saved: row.via, code: null }).allowed) out.push({ saved: row, child });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lookup limit
// ---------------------------------------------------------------------------

export const CG_LOOKUP_WINDOW_MS = 10 * 60_000;
/** Searches per signed-in account, and family-code lookups per visitor, in any 10 minutes. */
export const CG_LOOKUP_LIMITS: Record<CGStudentVia, number> = { search: 10, code: 30 };

/** True while this visitor is still under the limit; `times` are their earlier lookups. */
export function lookupAllowed(times: number[], now: number, kind: CGStudentVia): boolean {
  const recent = times.filter((t) => t > now - CG_LOOKUP_WINDOW_MS && t <= now);
  return recent.length < CG_LOOKUP_LIMITS[kind];
}

// ---------------------------------------------------------------------------
// What a guardian sees about supporters
// ---------------------------------------------------------------------------

export const CG_ANONYMOUS_SUPPORTER = "A supporter";

export type CGSupportersSummary = {
  count: number;
  total: number;
  supporters: Array<{ name: string; total: number }>;
};

/** A supporter's name reaches the guardian only when the supporter ticked the box. */
export function supportersSummary(
  supporters: Array<{ userId: string; showName: boolean; name: string }>,
  orders: Array<{ userId: string; contribution: number }>,
): CGSupportersSummary {
  const cents = (amount: number) => Math.round(amount * 100);
  const byUser = new Map<string, number>();
  for (const o of orders) byUser.set(o.userId, (byUser.get(o.userId) ?? 0) + cents(o.contribution));
  const known = new Set(supporters.map((s) => s.userId));
  const list = supporters.map((s) => ({
    name: s.showName && s.name.trim() ? s.name.trim() : CG_ANONYMOUS_SUPPORTER,
    total: (byUser.get(s.userId) ?? 0) / 100,
  }));
  // Someone who ordered and later removed the student still counts, without a name.
  for (const [userId, amount] of byUser) {
    if (!known.has(userId)) list.push({ name: CG_ANONYMOUS_SUPPORTER, total: amount / 100 });
  }
  list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return {
    count: list.length,
    total: [...byUser.values()].reduce((sum, amount) => sum + amount, 0) / 100,
    supporters: list,
  };
}
