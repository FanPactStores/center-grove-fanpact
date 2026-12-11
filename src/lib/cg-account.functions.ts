import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  decidePendingChild,
  findOwnChild,
  getConfirmedEmail,
  insertChild,
  confirmChildSchool,
  rosterOutcome,
  setChildSchool,
  type SetSchoolResult,
} from "./cg-account.server";
import { splitTeamKey, type CGChildDTO } from "./cg-account-shared";
import { resolveChildTarget } from "./cg-students.server";
import {
  checkChild,
  confirmChild,
  type CGAddChildStore,
  type CGCheckChildResult,
  type CGConfirmChildResult,
} from "./cg-add-child";

const nameInput = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
});

const addChildStore: CGAddChildStore = {
  confirmedEmail: getConfirmedEmail,
  findOwnChild,
  rosterOutcome,
  insertChild,
};

/** Step 1 of adding a child; the steps and their rules are in cg-add-child.ts. */
export const cgCheckChild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nameInput.parse(d))
  .handler(
    ({ data, context }): Promise<CGCheckChildResult> => checkChild(addChildStore, context.userId, data),
  );

/** Step 2: the guardian said "Yes, this is my child". The roster is checked again here. */
export const cgConfirmChild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nameInput.parse(d))
  .handler(
    ({ data, context }): Promise<CGConfirmChildResult> =>
      confirmChild(addChildStore, context.userId, data),
  );

const schoolInput = z.object({
  childId: z.string().uuid(),
  schoolSlug: z.string().min(1).max(40),
  grade: z.string().min(1).max(2),
  activities: z.array(z.string().min(1).max(80)).max(40),
  shareActivitySlug: z.string().max(80),
});

export type CGSetSchoolResult = SetSchoolResult;

/** A child's school (one of the 9), grade, activities and where the school share goes. */
export const cgSetChildSchool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schoolInput.parse(d))
  .handler(({ data, context }): Promise<CGSetSchoolResult> => {
    const { childId, ...choice } = data;
    return setChildSchool(context.userId, childId, choice);
  });

export type CGConfirmSchoolResult = { ok: true; child: CGChildDTO } | { ok: false };

/** The August reminder's "Yes, still correct". */
export const cgConfirmChildSchool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ childId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<CGConfirmSchoolResult> => {
    const child = await confirmChildSchool(context.userId, data.childId);
    return child ? { ok: true, child } : { ok: false };
  });

const designationInput = z.object({
  type: z.enum(["alliance", "program", "team", "child"]),
  targetId: z.string().max(200).nullable(),
  /** A family code, when the choice is a student joined through the family's link or code. */
  supportCode: z.string().max(20).optional(),
});

export type CGSaveDesignationResult = { ok: true } | { ok: false; reason: "invalid_target" };

export const cgSaveDesignation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => designationInput.parse(d))
  .handler(async ({ data, context }): Promise<CGSaveDesignationResult> => {
    const { supabase, userId } = context;
    let targetId: string | null = null;

    if (data.type === "program") {
      if (!data.targetId) return { ok: false, reason: "invalid_target" };
      const { data: program } = await supabase
        .from("cg_programs")
        .select("slug")
        .eq("slug", data.targetId)
        .eq("active", true)
        .maybeSingle();
      if (!program) return { ok: false, reason: "invalid_target" };
      targetId = program.slug;
    } else if (data.type === "team") {
      const parts = data.targetId ? splitTeamKey(data.targetId) : null;
      if (!parts) return { ok: false, reason: "invalid_target" };
      const { data: team } = await supabase
        .from("cg_teams")
        .select("slug")
        .eq("program_slug", parts.programSlug)
        .eq("slug", parts.teamSlug)
        .eq("active", true)
        .maybeSingle();
      if (!team) return { ok: false, reason: "invalid_target" };
      targetId = data.targetId;
    } else if (data.type === "child") {
      if (!data.targetId || !z.string().uuid().safeParse(data.targetId).success) {
        return { ok: false, reason: "invalid_target" };
      }
      // The family's own child, or a student this account may support (cg-students.ts decides).
      const allowed = await resolveChildTarget(userId, data.targetId, data.supportCode ?? null);
      if (!allowed) return { ok: false, reason: "invalid_target" };
      targetId = data.targetId;
    }

    const { error } = await supabase
      .from("cg_designations")
      .upsert(
        { user_id: userId, type: data.type, target_id: targetId, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
    if (error) {
      console.error("[cg] save designation failed", error.message);
      throw new Error("We couldn't save your choice right now. Please try again.");
    }
    return { ok: true };
  });

export type CGPendingChild = {
  id: string;
  firstName: string;
  lastName: string;
  guardianEmail: string;
  schoolSlug: string | null;
  grade: string | null;
  createdAt: string;
};

export type CGPendingListResult = { ok: true; children: CGPendingChild[] } | { ok: false };

/** Admin only: children waiting for a program admin to confirm the link. */
export const cgListPendingChildren = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CGPendingListResult> => {
    const { supabase, userId } = context;
    const { data: isAdmin, error: roleError } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    // A failed check is an error, never a "not admin" answer.
    if (roleError) throw new Error("We couldn't check your access just now. Please try again.");
    if (isAdmin !== true) return { ok: false };
    const { data, error } = await supabase
      .from("cg_children")
      .select("id, first_name, last_name, guardian_email, school_slug, grade, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    if (error) throw new Error("We couldn't load pending children right now. Please try again.");
    return {
      ok: true,
      children: (data ?? []).map((r) => ({
        id: r.id,
        firstName: r.first_name,
        lastName: r.last_name,
        guardianEmail: r.guardian_email,
        schoolSlug: r.school_slug,
        grade: r.grade,
        createdAt: r.created_at,
      })),
    };
  });

const decisionInput = z.object({
  childId: z.string().uuid(),
  decision: z.enum(["approve", "reject"]),
});

export type CGDecisionResult = { ok: true; updated: boolean } | { ok: false };

export const cgDecideChild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => decisionInput.parse(d))
  .handler(async ({ data, context }): Promise<CGDecisionResult> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error("We couldn't check your access just now. Please try again.");
    if (isAdmin !== true) return { ok: false };
    const updated = await decidePendingChild(
      data.childId,
      data.decision === "approve" ? "verified" : "rejected",
    );
    return { ok: true, updated };
  });
