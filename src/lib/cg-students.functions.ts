import { createServerFn } from "@tanstack/react-start";
import { getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CGChildDTO } from "./cg-account-shared";
import type { CGStudentDTO, CGStudentResult, CGSupportersSummary } from "./cg-students";
import {
  allowLookup,
  childSupporters,
  findStudentsByName,
  listMyStudents,
  regenerateSupportCode,
  removeStudent,
  resolveSupportCode,
  setChildConsent,
  setStudentShowName,
} from "./cg-students.server";

const nameInput = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
});

export type CGFindStudentResult = { ok: true; results: CGStudentResult[] } | { ok: false; reason: "limited" };

/** "Find a student": signed-in accounts only, exact full name, limited per account. */
export const cgFindStudent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nameInput.parse(d))
  .handler(async ({ data, context }): Promise<CGFindStudentResult> => {
    if (!(await allowLookup(`user:${context.userId}`, "search"))) return { ok: false, reason: "limited" };
    return { ok: true, results: await findStudentsByName(context.userId, data.firstName, data.lastName) };
  });

export type CGSupportCodeResult =
  | { ok: true; student: CGStudentResult; code: string }
  | { ok: false; reason: "not_found" | "limited" };

async function visitorKey(): Promise<string> {
  const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
  // Stored as a fingerprint, never as the address itself.
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cg-lookup:${ip}`));
  return `ip:${[...new Uint8Array(bytes)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Opens a family's personal link or code. Anyone may use it, signed in or not; limited per visitor. */
export const cgResolveSupportCode = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ code: z.string().trim().min(1).max(20) }).parse(d))
  .handler(async ({ data }): Promise<CGSupportCodeResult> => {
    if (!(await allowLookup(await visitorKey(), "code"))) return { ok: false, reason: "limited" };
    const found = await resolveSupportCode(data.code);
    if (!found) return { ok: false, reason: "not_found" };
    const { code, ...student } = found;
    return { ok: true, student, code };
  });

/** "My students", re-checked on every load. */
export const cgMyStudents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }): Promise<CGStudentDTO[]> => listMyStudents(context.userId));

const childInput = z.object({ childId: z.string().uuid() });

export const cgRemoveStudent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => childInput.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await removeStudent(context.userId, data.childId);
    return { ok: true };
  });

export const cgSetStudentShowName = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => childInput.extend({ show: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => ({
    ok: await setStudentShowName(context.userId, data.childId, data.show),
  }));

export type CGChildSharingResult = { ok: true; child: CGChildDTO } | { ok: false };

/** The guardian's consent switch for one of their own children. */
export const cgSetChildConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => childInput.extend({ consent: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<CGChildSharingResult> => {
    const child = await setChildConsent(context.userId, data.childId, data.consent);
    return child ? { ok: true, child } : { ok: false };
  });

/** A new personal link for one of the guardian's own children. */
export const cgRegenerateSupportCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => childInput.parse(d))
  .handler(async ({ data, context }): Promise<CGChildSharingResult> => {
    const child = await regenerateSupportCode(context.userId, data.childId);
    return child ? { ok: true, child } : { ok: false };
  });

/** Supporters of the guardian's own verified children: count, total, and names only where allowed. */
export const cgChildSupporters = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }): Promise<Record<string, CGSupportersSummary>> => childSupporters(context.userId));
