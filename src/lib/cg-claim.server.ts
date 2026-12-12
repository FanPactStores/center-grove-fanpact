// Server-only: school-issued family codes. Uses the admin client, so every
// caller must have verified who is asking first (loadAdminScope for the admin
// screens). No code table is readable from a browser. Rules: cg-claim.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { applyChildChange, shareRowToState } from "./cg-child-change.server";
import { childChangeEntries, endSummerSwitch } from "./cg-summer";
import { CHILD_COLS, findOwnChild, getConfirmedEmail, loadProgramRows, toChild } from "./cg-account.server";
import { tidyName } from "./cg-account-shared";
import {
  adminScope,
  batchCounts,
  newClaimCode,
  type CGAdminCodeStore,
  type CGAdminScope,
  type CGBatchCounts,
  type CGClaimCodeRow,
  type CGClaimStatus,
  type CGClaimStore,
  type CGDisputeLogEntry,
  type CGDisputeStore,
} from "./cg-claim";
import { CG_GENERAL_SLUG, validateSchoolChoice } from "./cg-schools";

const FAILED = "We couldn't do that right now. Please try again.";

/** Who is asking, checked with the caller's own session (never with the admin client). */
export async function loadAdminScope(supabase: SupabaseClient<Database>, userId: string): Promise<CGAdminScope | null> {
  const [role, schools] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("cg_my_admin_schools"),
  ]);
  // A failed check is an error, never a "not admin" answer.
  if (role.error || schools.error) throw new Error("We couldn't check your access just now. Please try again.");
  return adminScope({ isAdmin: role.data === true, schools: schools.data ?? [] });
}

const toRow = (r: { code: string; school_slug: string; status: string; is_demo: boolean }): CGClaimCodeRow => ({
  code: r.code,
  schoolSlug: r.school_slug,
  status: r.status as CGClaimStatus,
  isDemo: r.is_demo,
});

export const cgClaimStore: CGClaimStore = {
  confirmedEmail: getConfirmedEmail,
  findOwnChild,
  failedAttempts: async (userId, since) => {
    const { data, error } = await supabaseAdmin
      .from("cg_claim_attempts")
      .select("created_at")
      .eq("user_id", userId)
      .gte("created_at", new Date(since).toISOString())
      .limit(50);
    // If the limit cannot be checked, no code is tried.
    if (error) throw new Error(error.message);
    return data.map((r) => Date.parse(r.created_at));
  },
  recordFailure: async (userId, at) => {
    const { error } = await supabaseAdmin.from("cg_claim_attempts").insert({ user_id: userId, created_at: new Date(at).toISOString() });
    if (error) throw new Error(error.message);
    // Old entries are of no use to anyone.
    await supabaseAdmin
      .from("cg_claim_attempts")
      .delete()
      .eq("user_id", userId)
      .lt("created_at", new Date(at - 24 * 60 * 60_000).toISOString());
  },
  findCode: async (code) => {
    const { data, error } = await supabaseAdmin
      .from("cg_claim_codes")
      .select("code, school_slug, status, is_demo")
      .eq("code", code)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? toRow(data) : null;
  },
  gradeAllowed: async (schoolSlug, grade) => {
    const rows = await loadProgramRows();
    return validateSchoolChoice(
      { schoolSlug, grade, activities: [], shareActivitySlug: CG_GENERAL_SLUG },
      rows.programs,
      rows.teams,
    ).ok;
  },
  claimCode: async (code, userId, at) => {
    const { data, error } = await supabaseAdmin
      .from("cg_claim_codes")
      .update({ status: "claimed", claimed_at: new Date(at).toISOString(), claimed_by_user: userId })
      .eq("code", code)
      .eq("status", "unused")
      .select("code");
    if (error) throw new Error(error.message);
    return data.length > 0;
  },
  releaseCode: async (code) => {
    const { error } = await supabaseAdmin
      .from("cg_claim_codes")
      .update({ status: "unused", claimed_at: null, claimed_by_user: null })
      .eq("code", code)
      .eq("status", "claimed")
      .is("child_id", null);
    if (error) throw new Error(error.message);
  },
  saveVerifiedChild: async (input) => {
    const now = new Date().toISOString();
    const verified = {
      status: "verified",
      verified_via: "claim_code",
      verified_at: now,
      guardian_attested_at: now,
      school_slug: input.schoolSlug,
      code_school_slug: input.schoolSlug,
      grade: input.grade,
      school_confirmed_at: now,
    };
    if (input.existingChildId) {
      // A pending child of this guardian: the code's school and grade replace what was there, and that is logged.
      const current = await supabaseAdmin
        .from("cg_children")
        .select(CHILD_COLS)
        .eq("id", input.existingChildId)
        .eq("guardian_user_id", input.userId)
        .single();
      if (current.error || !current.data) throw new Error(`saving child failed: ${current.error?.message ?? "no row"}`);
      const before = shareRowToState(current.data);
      const patch = {
        schoolSlug: input.schoolSlug,
        grade: input.grade,
        shareActivitySlug: CG_GENERAL_SLUG,
        ...endSummerSwitch(before),
      };
      await applyChildChange(
        input.existingChildId,
        patch,
        childChangeEntries(before, { ...before, ...patch }, "guardian", input.userId),
        {
          status: "verified",
          verified_via: "claim_code",
          verified_at: now,
          guardian_attested_at: now,
          school_confirmed_at: now,
          code_school_slug: input.schoolSlug,
          activities: [],
        },
      );
    }
    const saved = input.existingChildId
      ? await supabaseAdmin.from("cg_children").select(CHILD_COLS).eq("id", input.existingChildId).single()
      : await supabaseAdmin
          .from("cg_children")
          .insert({
            guardian_user_id: input.userId,
            guardian_email: input.guardianEmail,
            first_name: tidyName(input.firstName),
            last_name: tidyName(input.lastName),
            ...verified,
          })
          .select(CHILD_COLS)
          .single();
    if (saved.error || !saved.data) throw new Error(`saving child failed: ${saved.error?.message ?? "no row"}`);
    return toChild(saved.data, input.userId);
  },
  attachChild: async (code, childId) => {
    const { error } = await supabaseAdmin.from("cg_claim_codes").update({ child_id: childId }).eq("code", code);
    if (error) throw new Error(error.message);
  },
};

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

async function insertCodes(batchId: string, schoolSlug: string, isDemo: boolean, count: number): Promise<string[]> {
  const made: string[] = [];
  for (let round = 0; round < 20 && made.length < count; round += 1) {
    const size = Math.min(500, count - made.length);
    const rows = Array.from({ length: size }, () => ({
      code: newClaimCode(crypto.getRandomValues(new Uint8Array(8))),
      school_slug: schoolSlug,
      batch_id: batchId,
      is_demo: isDemo,
    }));
    // A code that already exists is skipped, and the next round tops the batch up.
    const { data, error } = await supabaseAdmin
      .from("cg_claim_codes")
      .upsert(rows, { onConflict: "code", ignoreDuplicates: true })
      .select("code");
    if (error) throw new Error(FAILED);
    made.push(...data.map((r) => r.code));
  }
  if (made.length < count) throw new Error("We couldn't finish making the codes. Please try again.");
  return made;
}

export type CGClaimBatchDTO = {
  id: string;
  schoolSlug: string;
  label: string;
  isDemo: boolean;
  createdAt: string;
  counts: CGBatchCounts;
};

/** Every batch with its counts. The caller filters to the schools this admin manages. */
export async function listClaimBatches(): Promise<CGClaimBatchDTO[]> {
  const [batches, counts] = await Promise.all([
    supabaseAdmin.from("cg_claim_batches").select("id, school_slug, label, is_demo, created_at").order("created_at", { ascending: false }).limit(500),
    supabaseAdmin.rpc("cg_claim_batch_counts"),
  ]);
  if (batches.error || counts.error) throw new Error("We couldn't load the batches right now. Please try again.");
  return batches.data.map((b) => {
    const own: CGBatchCounts = batchCounts([]);
    for (const row of counts.data.filter((c) => c.batch_id === b.id)) own[row.status as CGClaimStatus] = Number(row.n);
    return { id: b.id, schoolSlug: b.school_slug, label: b.label, isDemo: b.is_demo, createdAt: b.created_at, counts: own };
  });
}

export async function createClaimBatch(input: {
  schoolSlug: string;
  label: string;
  count: number;
  isDemo: boolean;
  createdBy: string;
}): Promise<{ ok: true; batchId: string } | { ok: false; reason: "school" }> {
  const rows = await loadProgramRows();
  if (!rows.programs.some((p) => p.slug === input.schoolSlug && p.kind === "school")) return { ok: false, reason: "school" };
  const batch = await supabaseAdmin
    .from("cg_claim_batches")
    .insert({ school_slug: input.schoolSlug, label: input.label, is_demo: input.isDemo, created_by: input.createdBy })
    .select("id")
    .single();
  if (batch.error || !batch.data) throw new Error(FAILED);
  try {
    await insertCodes(batch.data.id, input.schoolSlug, input.isDemo, input.count);
  } catch (cause) {
    // A half-made batch is of no use: take it away again.
    await supabaseAdmin.from("cg_claim_batches").delete().eq("id", batch.data.id);
    throw cause;
  }
  return { ok: true, batchId: batch.data.id };
}

export async function claimBatch(batchId: string): Promise<{ id: string; schoolSlug: string; label: string } | null> {
  const { data, error } = await supabaseAdmin.from("cg_claim_batches").select("id, school_slug, label").eq("id", batchId).maybeSingle();
  if (error) throw new Error(FAILED);
  return data ? { id: data.id, schoolSlug: data.school_slug, label: data.label } : null;
}

/** A batch's codes in a stable order (void ones left out), for the CSV and the printed cards. */
export async function claimBatchCodes(batchId: string, only: "all" | "unused"): Promise<string[]> {
  const codes: string[] = [];
  const page = 1000;
  for (let from = 0; from < 20_000; from += page) {
    const query = supabaseAdmin.from("cg_claim_codes").select("code").eq("batch_id", batchId).order("code").range(from, from + page - 1);
    const { data, error } = await (only === "unused" ? query.eq("status", "unused") : query.neq("status", "void"));
    if (error) throw new Error("We couldn't load the codes right now. Please try again.");
    codes.push(...data.map((r) => r.code));
    if (data.length < page) break;
  }
  return codes;
}

export type CGClaimCodeDetail = CGClaimCodeRow & {
  batchId: string;
  batchLabel: string;
  claimedAt: string | null;
  voidedAt: string | null;
  replacedBy: string | null;
  /** True when the claim was unlinked in a dispute. */
  unlinked: boolean;
  unlinkedAt: string | null;
  /** The student this code linked (or linked before it was unlinked). Only for admins of that school. */
  student: { firstName: string; lastName: string; guardianEmail: string } | null;
  /** Who unlinked or replaced this code, and why. Oldest first. */
  log: CGDisputeLogEntry[];
};

export async function claimCodeDetail(code: string): Promise<CGClaimCodeDetail | null> {
  const { data, error } = await supabaseAdmin
    .from("cg_claim_codes")
    .select("code, school_slug, status, is_demo, batch_id, claimed_at, voided_at, replaced_by, unlinked_at, child_id, cg_claim_batches(label)")
    .eq("code", code)
    .maybeSingle();
  if (error) throw new Error("We couldn't look that code up right now. Please try again.");
  if (!data) return null;
  let student: CGClaimCodeDetail["student"] = null;
  if (data.child_id) {
    const child = await supabaseAdmin
      .from("cg_children")
      .select("first_name, last_name, guardian_email")
      .eq("id", data.child_id)
      .maybeSingle();
    if (child.error) throw new Error("We couldn't look that code up right now. Please try again.");
    if (child.data) {
      student = { firstName: child.data.first_name, lastName: child.data.last_name, guardianEmail: child.data.guardian_email };
    }
  }
  const log = await supabaseAdmin
    .from("cg_claim_disputes")
    .select("created_at, action, actor_email, actor_role, reason, replacement_code")
    .eq("code", code)
    .order("created_at", { ascending: true })
    .limit(50);
  if (log.error) throw new Error("We couldn't look that code up right now. Please try again.");
  return {
    ...toRow(data),
    batchId: data.batch_id,
    batchLabel: data.cg_claim_batches?.label ?? "",
    claimedAt: data.claimed_at,
    voidedAt: data.voided_at,
    replacedBy: data.replaced_by,
    unlinked: data.unlinked_at !== null,
    unlinkedAt: data.unlinked_at,
    student,
    log: log.data.map((r) => ({
      at: r.created_at,
      action: r.action as CGDisputeLogEntry["action"],
      by: r.actor_email,
      role: r.actor_role as CGDisputeLogEntry["role"],
      reason: r.reason,
      replacementCode: r.replacement_code,
    })),
  };
}

export function adminCodeStore(batchId: string): CGAdminCodeStore {
  return {
    voidCode: async (code, replacedBy) => {
      const { data, error } = await supabaseAdmin
        .from("cg_claim_codes")
        .update({ status: "void", voided_at: new Date().toISOString(), replaced_by: replacedBy })
        .eq("code", code)
        .eq("status", "unused")
        .select("code");
      if (error) throw new Error(FAILED);
      return data.length > 0;
    },
    addCode: async (like) => {
      const [code] = await insertCodes(batchId, like.schoolSlug, like.isDemo, 1);
      if (!code) throw new Error(FAILED);
      return code;
    },
  };
}

/**
 * Disputes: unlink a claim and issue the replacement. Each write and its log
 * entry happen together in one database function. The caller must have checked
 * the admin's scope (unlinkClaim / issueDisputeReplacement do).
 */
export function disputeStore(batchId: string): CGDisputeStore {
  const codes = adminCodeStore(batchId);
  return {
    addCode: codes.addCode,
    voidCode: codes.voidCode,
    unlink: async ({ code, reason, actor }) => {
      const { data, error } = await supabaseAdmin.rpc("cg_unlink_claim", {
        _code: code,
        _reason: reason,
        _actor: actor.userId,
        _actor_email: actor.email,
        _actor_role: actor.role,
      });
      if (error) throw new Error(FAILED);
      return data === true;
    },
    recordReplacement: async ({ code, replacement, actor }) => {
      const { data, error } = await supabaseAdmin.rpc("cg_replace_unlinked_claim", {
        _code: code,
        _replacement: replacement,
        _actor: actor.userId,
        _actor_email: actor.email,
        _actor_role: actor.role,
      });
      if (error) throw new Error(FAILED);
      return data === true;
    },
  };
}

// ---------------------------------------------------------------------------
// School admins (FanPact admins assign them by email)
// ---------------------------------------------------------------------------

export type CGSchoolAdminDTO = { id: string; schoolSlug: string; email: string };

export async function listSchoolAdmins(): Promise<CGSchoolAdminDTO[]> {
  const { data, error } = await supabaseAdmin.from("cg_school_admins").select("id, school_slug, email").order("email").limit(500);
  if (error) throw new Error("We couldn't load the school admins right now. Please try again.");
  return data.map((r) => ({ id: r.id, schoolSlug: r.school_slug, email: r.email }));
}

export async function addSchoolAdmin(input: { schoolSlug: string; email: string; createdBy: string }): Promise<{ ok: boolean }> {
  const rows = await loadProgramRows();
  if (!rows.programs.some((p) => p.slug === input.schoolSlug && p.kind === "school")) return { ok: false };
  const { error } = await supabaseAdmin
    .from("cg_school_admins")
    .upsert(
      { school_slug: input.schoolSlug, email: input.email.trim().toLowerCase(), created_by: input.createdBy },
      { onConflict: "school_slug,email_norm", ignoreDuplicates: true },
    );
  if (error) throw new Error(FAILED);
  return { ok: true };
}

export async function removeSchoolAdmin(id: string): Promise<void> {
  const { error } = await supabaseAdmin.from("cg_school_admins").delete().eq("id", id);
  if (error) throw new Error(FAILED);
}

// ---------------------------------------------------------------------------
// Demo codes (Demo tools page)
// ---------------------------------------------------------------------------

export const CG_DEMO_CODES_PER_SCHOOL = 10;

export type CGDemoSchoolCodes = { schoolSlug: string; schoolName: string; codes: Array<{ code: string; status: CGClaimStatus }> };

export async function listDemoClaimCodes(): Promise<CGDemoSchoolCodes[]> {
  const [rows, codes] = await Promise.all([
    loadProgramRows(),
    supabaseAdmin.from("cg_claim_codes").select("code, school_slug, status").eq("is_demo", true).order("code").limit(2000),
  ]);
  if (codes.error) throw new Error("We couldn't load the demo codes right now. Please try again.");
  return rows.programs
    .filter((p) => p.kind === "school")
    .map((school) => ({
      schoolSlug: school.slug,
      schoolName: school.name,
      codes: codes.data
        .filter((c) => c.school_slug === school.slug && c.status !== "void")
        .map((c) => ({ code: c.code, status: c.status as CGClaimStatus })),
    }));
}

/** Makes a demo batch of 10 codes for every school that has none yet; returns how many batches were made. */
export async function createMissingDemoBatches(createdBy: string): Promise<number> {
  const [rows, existing] = await Promise.all([
    loadProgramRows(),
    supabaseAdmin.from("cg_claim_batches").select("school_slug").eq("is_demo", true),
  ]);
  if (existing.error) throw new Error(FAILED);
  const have = new Set(existing.data.map((b) => b.school_slug));
  let made = 0;
  for (const school of rows.programs.filter((p) => p.kind === "school" && !have.has(p.slug))) {
    await createClaimBatch({
      schoolSlug: school.slug,
      label: `${school.short_name} - demo`,
      count: CG_DEMO_CODES_PER_SCHOOL,
      isDemo: true,
      createdBy,
    });
    made += 1;
  }
  return made;
}
