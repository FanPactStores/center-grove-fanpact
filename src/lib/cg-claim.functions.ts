import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { addRosterEntry, getConfirmedEmail, loadProgramRows, type AddRosterResult } from "./cg-account.server";
import {
  CG_BATCH_MAX,
  canManageSchool,
  claimChild,
  issueDisputeReplacement,
  parseClaimCode,
  replaceClaimCode,
  unlinkClaim,
  voidClaimCode,
  withinScope,
  type CGClaimResult,
  type CGDisputeReplaceResult,
  type CGUnlinkResult,
  type CGReplaceResult,
  type CGVoidResult,
} from "./cg-claim";
import {
  addSchoolAdmin,
  adminCodeStore,
  cgClaimStore,
  claimBatch,
  claimBatchCodes,
  claimCodeDetail,
  createClaimBatch,
  createMissingDemoBatches,
  disputeStore,
  listClaimBatches,
  listDemoClaimCodes,
  listSchoolAdmins,
  loadAdminScope,
  removeSchoolAdmin,
  type CGClaimBatchDTO,
  type CGClaimCodeDetail,
  type CGDemoSchoolCodes,
  type CGSchoolAdminDTO,
} from "./cg-claim.server";

/**
 * "Enter the family code from your school": a valid, unused code verifies the
 * child at once. The parent-or-guardian box must be ticked.
 */
export const cgClaimChild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        code: z.string().trim().min(1).max(40),
        firstName: z.string().trim().min(1).max(60),
        lastName: z.string().trim().min(1).max(60),
        grade: z.string().min(1).max(2),
        guardianConfirmed: z.literal(true),
      })
      .parse(d),
  )
  .handler(({ data, context }): Promise<CGClaimResult> => claimChild(cgClaimStore, context.userId, data, Date.now()));

export type CGClaimAdminOverview =
  | { ok: false }
  | {
      ok: true;
      /** True for FanPact admins; false for a school admin, who sees only their own school(s). */
      all: boolean;
      schools: Array<{ slug: string; name: string; shortName: string }>;
      batches: CGClaimBatchDTO[];
      /** FanPact admins only. */
      schoolAdmins: CGSchoolAdminDTO[];
    };

/** The family codes screen: the schools this admin manages, and their batches with counts. */
export const cgClaimAdminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CGClaimAdminOverview> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!scope) return { ok: false };
    const [rows, batches, admins] = await Promise.all([
      loadProgramRows(),
      listClaimBatches(),
      scope.all ? listSchoolAdmins() : Promise.resolve([]),
    ]);
    return {
      ok: true,
      all: scope.all,
      schools: rows.programs
        .filter((p) => p.kind === "school" && canManageSchool(scope, p.slug))
        .map((p) => ({ slug: p.slug, name: p.name, shortName: p.short_name })),
      // Demo codes live on the Demo tools page.
      batches: withinScope(scope, batches).filter((b) => !b.isDemo),
      schoolAdmins: admins,
    };
  });

export type CGCreateBatchResult = { ok: true; batchId: string } | { ok: false; reason: "forbidden" | "school" };

export const cgCreateClaimBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        schoolSlug: z.string().min(1).max(40),
        label: z.string().trim().min(1).max(80),
        count: z.number().int().min(1).max(CG_BATCH_MAX),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<CGCreateBatchResult> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!canManageSchool(scope, data.schoolSlug)) return { ok: false, reason: "forbidden" };
    return createClaimBatch({ ...data, isDemo: false, createdBy: context.userId });
  });

export type CGBatchCodesResult = { ok: true; label: string; schoolName: string; codes: string[] } | { ok: false };

/** A batch's codes for the CSV (all but void) or the printed cards (unused only). */
export const cgClaimBatchCodes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ batchId: z.string().uuid(), only: z.enum(["all", "unused"]) }).parse(d))
  .handler(async ({ data, context }): Promise<CGBatchCodesResult> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    const batch = scope ? await claimBatch(data.batchId) : null;
    if (!batch || !canManageSchool(scope, batch.schoolSlug)) return { ok: false };
    const [rows, codes] = await Promise.all([loadProgramRows(), claimBatchCodes(batch.id, data.only)]);
    const school = rows.programs.find((p) => p.slug === batch.schoolSlug);
    return { ok: true, label: batch.label, schoolName: school?.name ?? batch.schoolSlug, codes };
  });

const codeInput = z.object({ code: z.string().trim().min(1).max(40) });

export type CGFindCodeResult = { ok: true; found: CGClaimCodeDetail | null } | { ok: false };

/** Looks one code up. A code of another school is "not found" to a school admin. */
export const cgFindClaimCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => codeInput.parse(d))
  .handler(async ({ data, context }): Promise<CGFindCodeResult> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!scope) return { ok: false };
    const code = parseClaimCode(data.code);
    const found = code ? await claimCodeDetail(code) : null;
    return { ok: true, found: found && canManageSchool(scope, found.schoolSlug) ? found : null };
  });

export const cgVoidClaimCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => codeInput.parse(d))
  .handler(async ({ data, context }): Promise<CGVoidResult | { ok: false; reason: "forbidden" }> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    const code = parseClaimCode(data.code);
    const found = scope && code ? await claimCodeDetail(code) : null;
    if (!found || !canManageSchool(scope, found.schoolSlug)) return { ok: false, reason: "forbidden" };
    return voidClaimCode(adminCodeStore(found.batchId), found);
  });

/** Issues a replacement: a new code in the same batch; the old one stops working. */
export const cgReplaceClaimCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => codeInput.parse(d))
  .handler(async ({ data, context }): Promise<CGReplaceResult | { ok: false; reason: "forbidden" }> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    const code = parseClaimCode(data.code);
    const found = scope && code ? await claimCodeDetail(code) : null;
    if (!found || !canManageSchool(scope, found.schoolSlug)) return { ok: false, reason: "forbidden" };
    return replaceClaimCode(adminCodeStore(found.batchId), found);
  });

/**
 * Dispute: "Unlink this claim". FanPact admins and that school's school admins,
 * with a reason. The child moves to pending and earns nothing new until an
 * admin resolves it; orders already placed are not touched.
 */
export const cgUnlinkClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().trim().min(1).max(40), reason: z.string().max(2000) }).parse(d))
  .handler(async ({ data, context }): Promise<CGUnlinkResult> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    const code = parseClaimCode(data.code);
    const found = scope && code ? await claimCodeDetail(code) : null;
    if (!found) return { ok: false, reason: "forbidden" };
    const email = await getConfirmedEmail(context.userId);
    return unlinkClaim(disputeStore(found.batchId), scope, { userId: context.userId, email }, found, data.reason);
  });

/** Dispute: "Issue a replacement code" for the rightful family, once the claim is unlinked. */
export const cgIssueDisputeReplacement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => codeInput.parse(d))
  .handler(async ({ data, context }): Promise<CGDisputeReplaceResult> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    const code = parseClaimCode(data.code);
    const found = scope && code ? await claimCodeDetail(code) : null;
    if (!found) return { ok: false, reason: "forbidden" };
    const email = await getConfirmedEmail(context.userId);
    return issueDisputeReplacement(disputeStore(found.batchId), scope, { userId: context.userId, email }, found);
  });

/** FanPact admins only: assign a school admin by email. */
export const cgAddSchoolAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ schoolSlug: z.string().min(1).max(40), email: z.string().trim().email().max(200) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!scope?.all) return { ok: false };
    return addSchoolAdmin({ ...data, createdBy: context.userId });
  });

export const cgRemoveSchoolAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!scope?.all) return { ok: false };
    await removeSchoolAdmin(data.id);
    return { ok: true };
  });

/** FanPact admins only: "Add to private roster" for a family who emailed in. Returns no roster rows. */
export const cgAddRosterEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        guardianEmail: z.string().trim().email().max(200),
        firstName: z.string().trim().min(1).max(60),
        lastName: z.string().trim().min(1).max(60),
        schoolSlug: z.string().min(1).max(40),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<AddRosterResult | { ok: false; reason: "forbidden" }> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!scope?.all) return { ok: false, reason: "forbidden" };
    return addRosterEntry(data);
  });

export type CGDemoCodesResult = { ok: true; schools: CGDemoSchoolCodes[] } | { ok: false };

/** FanPact admins only: the demo family codes of every school, for the Demo tools page. */
export const cgDemoClaimCodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CGDemoCodesResult> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!scope?.all) return { ok: false };
    return { ok: true, schools: await listDemoClaimCodes() };
  });

/** FanPact admins only: makes 10 demo codes for every school that has none yet. */
export const cgCreateDemoClaimCodes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; made: number } | { ok: false }> => {
    const scope = await loadAdminScope(context.supabase, context.userId);
    if (!scope?.all) return { ok: false };
    return { ok: true, made: await createMissingDemoBatches(context.userId) };
  });
