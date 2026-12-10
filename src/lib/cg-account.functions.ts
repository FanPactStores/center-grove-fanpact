import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  decidePendingChild,
  findOwnChild,
  getConfirmedEmail,
  insertChild,
  rosterOutcome,
  setChildTeam,
} from "./cg-account.server";
import { splitTeamKey, type CGChildDTO } from "./cg-account-shared";

const nameInput = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
});

export type CGCheckChildResult =
  | { outcome: "match" }
  | { outcome: "pending"; child: CGChildDTO }
  | { outcome: "exists"; child: CGChildDTO }
  | { outcome: "none" }
  | { outcome: "unconfirmed" };

/**
 * Step 1 of adding a child: checks the private roster for the name the guardian typed.
 * - email + name match  -> "match" (nothing saved until the guardian confirms)
 * - name only           -> saved as pending
 * - no match            -> nothing saved
 */
export const cgCheckChild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nameInput.parse(d))
  .handler(async ({ data, context }): Promise<CGCheckChildResult> => {
    const email = await getConfirmedEmail(context.userId);
    if (!email) return { outcome: "unconfirmed" };
    const existing = await findOwnChild(context.userId, data.firstName, data.lastName);
    if (existing) return { outcome: "exists", child: existing };
    const outcome = await rosterOutcome(email, data.firstName, data.lastName);
    if (outcome === "verified") return { outcome: "match" };
    if (outcome === "pending") {
      const child = await insertChild(context.userId, email, data.firstName, data.lastName, "pending");
      return { outcome: "pending", child };
    }
    return { outcome: "none" };
  });

export type CGConfirmChildResult =
  | { outcome: "saved"; child: CGChildDTO }
  | { outcome: "none" }
  | { outcome: "unconfirmed" };

/** Step 2: the guardian said "Yes, this is my child". The roster is checked again here. */
export const cgConfirmChild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nameInput.parse(d))
  .handler(async ({ data, context }): Promise<CGConfirmChildResult> => {
    const email = await getConfirmedEmail(context.userId);
    if (!email) return { outcome: "unconfirmed" };
    const existing = await findOwnChild(context.userId, data.firstName, data.lastName);
    if (existing) return { outcome: "saved", child: existing };
    const outcome = await rosterOutcome(email, data.firstName, data.lastName);
    if (outcome === "none") return { outcome: "none" };
    const child = await insertChild(context.userId, email, data.firstName, data.lastName, outcome);
    return { outcome: "saved", child };
  });

const teamInput = z.object({
  childId: z.string().uuid(),
  /** "program-slug/team-slug", or null for Student only. */
  team: z.string().max(200).nullable(),
});

export type CGSetTeamResult =
  | { ok: true; child: CGChildDTO; changed: boolean; emailed: boolean }
  | { ok: false; reason: "not_found" | "invalid_team" };

export const cgSetChildTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => teamInput.parse(d))
  .handler(async ({ data, context }): Promise<CGSetTeamResult> => {
    if (data.team === null) return setChildTeam(context.userId, data.childId, null, null);
    const parts = splitTeamKey(data.team);
    if (!parts) return { ok: false, reason: "invalid_team" };
    return setChildTeam(context.userId, data.childId, parts.programSlug, parts.teamSlug);
  });

const designationInput = z.object({
  type: z.enum(["alliance", "program", "team", "child"]),
  targetId: z.string().max(200).nullable(),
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
      const { data: child } = await supabase
        .from("cg_children")
        .select("id, status")
        .eq("id", data.targetId)
        .eq("guardian_user_id", userId)
        .maybeSingle();
      if (!child || child.status === "rejected") return { ok: false, reason: "invalid_target" };
      targetId = child.id;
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
  programSlug: string | null;
  teamSlug: string | null;
  createdAt: string;
};

export type CGPendingListResult = { ok: true; children: CGPendingChild[] } | { ok: false };

/** Admin only: children waiting for a program admin to confirm the link. */
export const cgListPendingChildren = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CGPendingListResult> => {
    const { supabase, userId } = context;
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (isAdmin !== true) return { ok: false };
    const { data, error } = await supabase
      .from("cg_children")
      .select("id, first_name, last_name, guardian_email, program_slug, team_slug, created_at")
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
        programSlug: r.program_slug,
        teamSlug: r.team_slug,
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
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (isAdmin !== true) return { ok: false };
    const updated = await decidePendingChild(
      data.childId,
      data.decision === "approve" ? "verified" : "rejected",
    );
    return { ok: true, updated };
  });
