// Server-only: a child's guardians (one payout guardian, plus invited ones).
// Uses the admin client, so every caller must have verified who is asking
// first. The rules themselves are in cg-guardians.ts.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getConfirmedEmail } from "./cg-account.server";
import type { CGGuardianChild, CGGuardianRole, CGGuardianStore, CGInvite } from "./cg-guardians";

const FAILED = "We couldn't do that right now. Please try again.";

async function child(childId: string): Promise<CGGuardianChild | null> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .select("id, first_name, last_name, status, guardian_user_id")
    .eq("id", childId)
    .maybeSingle();
  if (error) throw new Error(FAILED);
  return data
    ? { id: data.id, firstName: data.first_name, lastName: data.last_name, status: data.status, payoutGuardianId: data.guardian_user_id }
    : null;
}

async function otherGuardians(childId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin.from("cg_child_guardians").select("user_id").eq("child_id", childId).order("created_at");
  if (error) throw new Error(FAILED);
  return data.map((r) => r.user_id);
}

/** True when this account is the child's payout guardian or one of its additional guardians. */
export async function isGuardianOf(userId: string, childId: string): Promise<boolean> {
  const found = await child(childId);
  if (!found) return false;
  if (found.payoutGuardianId === userId) return true;
  return (await otherGuardians(childId)).includes(userId);
}

export const cgGuardianStore: CGGuardianStore = {
  confirmedEmail: getConfirmedEmail,
  child,
  otherGuardians,
  createInvite: async (invite) => {
    const { error } = await supabaseAdmin.from("cg_guardian_invites").insert({
      token: invite.token,
      child_id: invite.childId,
      invited_by: invite.invitedBy,
      email: invite.email,
      expires_at: new Date(invite.expiresAt).toISOString(),
    });
    if (error) throw new Error(FAILED);
  },
  findInvite: async (token): Promise<CGInvite | null> => {
    const { data, error } = await supabaseAdmin
      .from("cg_guardian_invites")
      .select("token, child_id, invited_by, expires_at, accepted_by")
      .eq("token", token)
      .maybeSingle();
    if (error) throw new Error(FAILED);
    return data
      ? {
          token: data.token,
          childId: data.child_id,
          invitedBy: data.invited_by,
          expiresAt: Date.parse(data.expires_at),
          acceptedBy: data.accepted_by,
        }
      : null;
  },
  addGuardian: async (childId, userId) => {
    const { error } = await supabaseAdmin
      .from("cg_child_guardians")
      .upsert({ child_id: childId, user_id: userId }, { onConflict: "child_id,user_id", ignoreDuplicates: true });
    if (error) throw new Error(FAILED);
  },
  markAccepted: async (token, userId, at) => {
    const { error } = await supabaseAdmin
      .from("cg_guardian_invites")
      .update({ accepted_by: userId, accepted_at: new Date(at).toISOString() })
      .eq("token", token);
    if (error) throw new Error(FAILED);
  },
  swapPayout: async (childId, fromUserId, toUserId, toEmail) => {
    // The child first: if this fails (for example the other guardian already has a child of that name), nothing changed.
    const moved = await supabaseAdmin
      .from("cg_children")
      .update({ guardian_user_id: toUserId, guardian_email: toEmail })
      .eq("id", childId)
      .eq("guardian_user_id", fromUserId)
      .select("id");
    if (moved.error || moved.data.length === 0) throw new Error(FAILED);
    const added = await supabaseAdmin
      .from("cg_child_guardians")
      .upsert({ child_id: childId, user_id: fromUserId }, { onConflict: "child_id,user_id", ignoreDuplicates: true });
    const removed = await supabaseAdmin.from("cg_child_guardians").delete().eq("child_id", childId).eq("user_id", toUserId);
    if (added.error || removed.error) throw new Error(FAILED);
  },
  designationChosen: async (userId) => {
    const { data, error } = await supabaseAdmin.from("cg_account_flags").select("user_id").eq("user_id", userId).maybeSingle();
    if (error) throw new Error(FAILED);
    return data !== null;
  },
  designateChild: async (userId, childId) => {
    // The trigger on cg_designations marks the account as chosen.
    const { error } = await supabaseAdmin
      .from("cg_designations")
      .upsert({ user_id: userId, type: "child", target_id: childId, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw new Error(FAILED);
  },
};

async function emailOf(userId: string): Promise<string> {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  return error ? "" : (data.user?.email ?? "");
}

export type CGChildGuardiansDTO = {
  role: CGGuardianRole;
  /** The other guardians of this child, as this guardian may see them. */
  others: Array<{ userId: string; email: string; payout: boolean }>;
};

/** For each child this account is a guardian of: its own role and the other guardians. */
export async function myChildGuardians(userId: string): Promise<Record<string, CGChildGuardiansDTO>> {
  const [own, joined] = await Promise.all([
    supabaseAdmin.from("cg_children").select("id, guardian_user_id").eq("guardian_user_id", userId),
    supabaseAdmin.from("cg_child_guardians").select("child_id").eq("user_id", userId),
  ]);
  if (own.error || joined.error) throw new Error(FAILED);
  const out: Record<string, CGChildGuardiansDTO> = {};
  const ids = [...new Set([...own.data.map((r) => r.id), ...joined.data.map((r) => r.child_id)])];
  if (ids.length === 0) return out;
  const [children, links] = await Promise.all([
    supabaseAdmin.from("cg_children").select("id, guardian_user_id").in("id", ids),
    supabaseAdmin.from("cg_child_guardians").select("child_id, user_id").in("child_id", ids).order("created_at"),
  ]);
  if (children.error || links.error) throw new Error(FAILED);
  const emails = new Map<string, string>();
  const email = async (id: string) => {
    if (!emails.has(id)) emails.set(id, await emailOf(id));
    return emails.get(id) ?? "";
  };
  for (const row of children.data) {
    const others: CGChildGuardiansDTO["others"] = [];
    if (row.guardian_user_id !== userId) {
      others.push({ userId: row.guardian_user_id, email: await email(row.guardian_user_id), payout: true });
    }
    for (const link of links.data.filter((l) => l.child_id === row.id && l.user_id !== userId)) {
      others.push({ userId: link.user_id, email: await email(link.user_id), payout: false });
    }
    out[row.id] = { role: row.guardian_user_id === userId ? "payout" : "guardian", others };
  }
  return out;
}
