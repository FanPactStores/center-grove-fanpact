// Server-only: family and friends supporting a student. Uses the admin client,
// so every caller must have verified who is asking first. The rules themselves
// (who may be found, who may support whom, the limit) are in cg-students.ts.
import { loadStoreSettings } from "./cg-child-change.server";
import { CG_SETTINGS_UNKNOWN, activeSummerLeague, centralDate } from "./cg-summer";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getCGSchool } from "@/data/center-grove-schools";
import { CGEF_NAME, normalizeName, cgChildCanEarn } from "./cg-account-shared";
import { CHILD_COLS, toChild } from "./cg-account.server";
import { isGuardianOf } from "./cg-guardians.server";
import type { CGChildDTO } from "./cg-account-shared";
import { CG_PAID_ORDER_STATUSES, CG_STUDENT_ONLY_SLUG, type CGSnapshotChild } from "./cg-schools";
import {
  CG_LOOKUP_WINDOW_MS,
  findStudents,
  lookupAllowed,
  newSupportCode,
  normalizeSupportCode,
  studentAccess,
  studentByCode,
  studentLabel,
  studentLine,
  supportersSummary,
  visibleStudents,
  isSupportCode,
  type CGStudentDTO,
  type CGStudentRecord,
  type CGStudentResult,
  type CGStudentVia,
  type CGSupportersSummary,
} from "./cg-students";

const STUDENT_COLS =
  "id, guardian_user_id, first_name, last_name, status, search_consent, support_code, school_slug, grade, share_activity_slug, is_demo, recheck_requested_at, summer_league_slug, summer_team_slug, summer_until";

type StudentRow = {
  id: string;
  guardian_user_id: string;
  first_name: string;
  last_name: string;
  status: string;
  search_consent: boolean;
  support_code: string;
  school_slug: string | null;
  grade: string | null;
  share_activity_slug: string;
  is_demo: boolean | null;
  recheck_requested_at: string | null;
  summer_league_slug: string | null;
  summer_team_slug: string | null;
  summer_until: string | null;
};

type SummerFields = { summerLeagueSlug: string | null; summerTeamSlug: string | null; summerUntil: string | null };

const toRecord = (
  row: StudentRow,
): CGStudentRecord & { guardianUserId: string; shareActivitySlug: string; recheck: boolean } & SummerFields => ({
  summerLeagueSlug: row.summer_league_slug,
  summerTeamSlug: row.summer_team_slug,
  summerUntil: row.summer_until,
  id: row.id,
  guardianUserId: row.guardian_user_id,
  firstName: row.first_name,
  lastName: row.last_name,
  status: row.status,
  searchConsent: row.search_consent,
  supportCode: row.support_code,
  schoolSlug: row.school_slug,
  grade: row.grade,
  shareActivitySlug: row.share_activity_slug,
  recheck: row.recheck_requested_at !== null,
});

/** What a supporter's browser may receive. School and grade only with the guardian's consent. */
function toResult(child: CGStudentRecord): CGStudentResult {
  const school = child.schoolSlug ? (getCGSchool(child.schoolSlug)?.name ?? null) : null;
  return {
    id: child.id,
    label: studentLabel(child.firstName, child.lastName),
    firstName: child.firstName,
    line: studentLine(child, school, child.searchConsent),
  };
}

/** Counts this lookup against the visitor's limit; false when they are over it. */
export async function allowLookup(visitor: string, kind: CGStudentVia): Promise<boolean> {
  const now = Date.now();
  const since = new Date(now - CG_LOOKUP_WINDOW_MS).toISOString();
  const { data, error } = await supabaseAdmin
    .from("cg_student_lookups")
    .select("created_at")
    .eq("visitor", visitor)
    .eq("kind", kind)
    .gte("created_at", since)
    .limit(200);
  // If the limit cannot be checked, nobody is looked up.
  if (error) throw new Error("We couldn't run that just now. Please try again.");
  if (!lookupAllowed((data ?? []).map((r) => Date.parse(r.created_at)), now, kind)) return false;
  await supabaseAdmin.from("cg_student_lookups").insert({ visitor, kind });
  // Old entries are of no use to anyone.
  await supabaseAdmin
    .from("cg_student_lookups")
    .delete()
    .eq("visitor", visitor)
    .lt("created_at", new Date(now - 24 * 60 * 60_000).toISOString());
  return true;
}

/** "Find a student": exact full name, verified and shared by the guardian. Never the asker's own children. */
export async function findStudentsByName(userId: string, firstName: string, lastName: string): Promise<CGStudentResult[]> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .select(STUDENT_COLS)
    .eq("first_norm", normalizeName(firstName))
    .eq("last_norm", normalizeName(lastName))
    .eq("status", "verified")
    .eq("search_consent", true)
    .limit(10);
  if (error) throw new Error("We couldn't search just now. Please try again.");
  const records = (data ?? []).filter((r) => r.guardian_user_id !== userId).map(toRecord);
  return findStudents(records, firstName, lastName).map(toResult);
}

/** The verified child a family code currently belongs to. */
export async function resolveSupportCode(code: string): Promise<(CGStudentResult & { code: string }) | null> {
  const wanted = normalizeSupportCode(code);
  if (!isSupportCode(wanted)) return null;
  const { data, error } = await supabaseAdmin.from("cg_children").select(STUDENT_COLS).eq("support_code", wanted).limit(1);
  if (error) throw new Error("We couldn't open that link just now. Please try again.");
  const child = studentByCode((data ?? []).map(toRecord), wanted);
  return child ? { ...toResult(child), code: wanted } : null;
}

async function loadChild(childId: string): Promise<ReturnType<typeof toRecord> | null> {
  const { data, error } = await supabaseAdmin.from("cg_children").select(STUDENT_COLS).eq("id", childId).maybeSingle();
  if (error) throw new Error("We couldn't check that student just now. Please try again.");
  return data ? toRecord(data) : null;
}

async function savedVia(userId: string, childId: string): Promise<CGStudentVia | null> {
  const { data, error } = await supabaseAdmin
    .from("cg_supported_students")
    .select("added_via")
    .eq("user_id", userId)
    .eq("child_id", childId)
    .maybeSingle();
  if (error) throw new Error("We couldn't check that student just now. Please try again.");
  return data ? (data.added_via as CGStudentVia) : null;
}

/**
 * May this account designate this child? Its own child (unless rejected or under recheck), or a
 * student it may support; a newly found or joined student is remembered here.
 */
export async function resolveChildTarget(userId: string, childId: string, code: string | null): Promise<boolean> {
  const child = await loadChild(childId);
  if (!child) return false;
  // The family's own child: the payout guardian or an additional guardian.
  if (child.guardianUserId === userId || (await isGuardianOf(userId, childId))) return cgChildCanEarn(child);
  const access = studentAccess({ child, saved: await savedVia(userId, childId), code });
  if (!access.allowed) return false;
  if (access.changed) {
    const { error } = await supabaseAdmin
      .from("cg_supported_students")
      .upsert({ user_id: userId, child_id: childId, added_via: access.via }, { onConflict: "user_id,child_id" });
    if (error) throw new Error("We couldn't save that student just now. Please try again.");
  }
  return true;
}

/** The student a supporter designated, for the order snapshot; null when they may no longer support them. */
export async function supportedSnapshotChild(userId: string, childId: string): Promise<CGSnapshotChild | null> {
  const child = await loadChild(childId);
  if (!child || child.guardianUserId === userId) return null;
  if (!studentAccess({ child, saved: await savedVia(userId, childId), code: null }).allowed) return null;
  return {
    id: child.id,
    first_name: child.firstName,
    last_name: child.lastName,
    status: child.status,
    school_slug: child.schoolSlug,
    share_activity_slug: child.shareActivitySlug,
    summer_league_slug: child.summerLeagueSlug,
    summer_team_slug: child.summerTeamSlug,
    summer_until: child.summerUntil,
    supporter: true,
  };
}

/** "My students": every saved student this account may still see. */
export async function listMyStudents(userId: string): Promise<CGStudentDTO[]> {
  const saved = await supabaseAdmin
    .from("cg_supported_students")
    .select("child_id, added_via, show_name, created_at")
    .eq("user_id", userId)
    .order("created_at");
  if (saved.error) throw new Error("We couldn't load your students just now. Please try again.");
  if (saved.data.length === 0) return [];
  const children = await supabaseAdmin
    .from("cg_children")
    .select(STUDENT_COLS)
    .in("id", saved.data.map((r) => r.child_id));
  if (children.error) throw new Error("We couldn't load your students just now. Please try again.");
  const rows = saved.data.map((r) => ({ childId: r.child_id, via: r.added_via as CGStudentVia, showName: r.show_name }));
  // Optional: without the settings a summer switch is simply not mentioned here (the order still follows it).
  const settings = await loadStoreSettings().catch(() => CG_SETTINGS_UNKNOWN);
  const today = centralDate(Date.now());
  return visibleStudents(rows, children.data.map(toRecord)).map(({ saved: row, child }) => ({
    ...toResult(child),
    via: row.via,
    showName: row.showName,
    shareName: activeSummerLeague(child, today, settings)
      ? `${child.firstName}'s summer league`
      : !child.schoolSlug || child.shareActivitySlug === CG_STUDENT_ONLY_SLUG
        ? CGEF_NAME
        : `${child.firstName}'s school`,
  }));
}

/** Removes a saved student; if they were the account's designation, it goes back to none. */
export async function removeStudent(userId: string, childId: string): Promise<void> {
  const { error } = await supabaseAdmin.from("cg_supported_students").delete().eq("user_id", userId).eq("child_id", childId);
  if (error) throw new Error("We couldn't remove that student just now. Please try again.");
  const cleared = await supabaseAdmin
    .from("cg_designations")
    .update({ type: "alliance", target_id: null, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("type", "child")
    .eq("target_id", childId);
  if (cleared.error) throw new Error("We couldn't update your designation just now. Please try again.");
}

export async function setStudentShowName(userId: string, childId: string, show: boolean): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("cg_supported_students")
    .update({ show_name: show })
    .eq("user_id", userId)
    .eq("child_id", childId)
    .select("id");
  if (error) throw new Error("We couldn't save that just now. Please try again.");
  return (data ?? []).length > 0;
}

/** The guardian's consent switch. Turning it off hides the child from search at once. */
export async function setChildConsent(userId: string, childId: string, consent: boolean): Promise<CGChildDTO | null> {
  const { data, error } = await supabaseAdmin
    .from("cg_children")
    .update({ search_consent: consent, search_consent_at: new Date().toISOString() })
    .eq("id", childId)
    .eq("guardian_user_id", userId)
    .select(CHILD_COLS);
  if (error) throw new Error("We couldn't save that just now. Please try again.");
  const row = (data ?? [])[0];
  return row ? toChild(row, userId) : null;
}

/** A new personal link for one child; only that child's old code stops working. */
export async function regenerateSupportCode(userId: string, childId: string): Promise<CGChildDTO | null> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = newSupportCode(crypto.getRandomValues(new Uint8Array(8)));
    const { data, error } = await supabaseAdmin
      .from("cg_children")
      .update({ support_code: code })
      .eq("id", childId)
      .eq("guardian_user_id", userId)
      .select(CHILD_COLS);
    // Another child already has this code: try a different one.
    if (error?.code === "23505") continue;
    if (error) throw new Error("We couldn't make a new link just now. Please try again.");
    const row = (data ?? [])[0];
    return row ? toChild(row, userId) : null;
  }
  throw new Error("We couldn't make a new link just now. Please try again.");
}

async function accountName(userId: string): Promise<string> {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error || !data?.user) return "";
  const meta: Record<string, unknown> = data.user.user_metadata ?? {};
  const first = meta["first_name"];
  const last = meta["last_name"];
  return [typeof first === "string" ? first : "", typeof last === "string" ? last : ""].join(" ").trim();
}

/** Per child of this guardian: how many supporters, what they contributed, and the names of those who allow it. */
export async function childSupporters(userId: string): Promise<Record<string, CGSupportersSummary>> {
  const children = await supabaseAdmin
    .from("cg_children")
    .select(STUDENT_COLS)
    .eq("guardian_user_id", userId)
    .eq("status", "verified");
  if (children.error) throw new Error("We couldn't load your supporters just now. Please try again.");
  const out: Record<string, CGSupportersSummary> = {};
  if (children.data.length === 0) return out;
  const ids = children.data.map((c) => c.id);
  const [saved, orders] = await Promise.all([
    supabaseAdmin.from("cg_supported_students").select("user_id, child_id, added_via, show_name").in("child_id", ids).limit(1000),
    supabaseAdmin
      .from("cg_drive_orders")
      .select("user_id, child_id, contribution_total, is_demo")
      .in("child_id", ids)
      .in("status", [...CG_PAID_ORDER_STATUSES])
      .neq("user_id", userId)
      .limit(1000),
  ]);
  if (saved.error || orders.error) throw new Error("We couldn't load your supporters just now. Please try again.");
  const names = new Map<string, string>();
  for (const row of saved.data) {
    if (row.show_name && !names.has(row.user_id)) names.set(row.user_id, await accountName(row.user_id));
  }
  for (const row of children.data) {
    const child = toRecord(row);
    const supporters = saved.data
      .filter((s) => s.child_id === child.id)
      .filter((s) => studentAccess({ child, saved: s.added_via as CGStudentVia, code: null }).allowed)
      .map((s) => ({ userId: s.user_id, showName: s.show_name, name: names.get(s.user_id) ?? "" }));
    const counted = orders.data
      // Demo activity never counts as real money; a demo family sees its own demo supporters.
      .filter((o) => o.child_id === child.id && (o.is_demo === false || row.is_demo === true))
      .map((o) => ({ userId: o.user_id, contribution: o.contribution_total }));
    out[child.id] = supportersSummary(supporters, counted);
  }
  return out;
}
